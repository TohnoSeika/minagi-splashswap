//! 前端能碰到的那些命令。真正干活的都在 psdat 里。
//! 这里只负责读 dat、验图片，然后把替换好图片的副本写到用户选的地方。

use std::path::{Path, PathBuf};

use memchr::memmem;
use serde::{Deserialize, Serialize};

use crate::image_prep;
use crate::psdat::{DatFile, Entry};

/// 跟着成品一起放进导出文件夹的三语使用说明。
const TUTORIAL_FILE_NAME: &str = "使用教程 (Tutorial) (チュートリアル).txt";

/// 导出文件夹里的两个子文件夹：in 存原始 dat 备份，out 存换好图的新 dat。
const ORIGINAL_DIR_NAME: &str = "in";
const OUTPUT_DIR_NAME: &str = "out";

/// PNG 结尾的 IEND 块，修复被替换过的条目时接回尾巴用。
const IEND_CHUNK: &[u8; 12] = b"\x00\x00\x00\x00IEND\xaeB`\x82";

const TUTORIAL_TEXT: &str = "\
【中文】
这个文件夹里有两个子文件夹：
· in —— 替换前的原始 DAT 文件备份，万一想换回原版启动图，把它里面的两个文件放回去就行。
· out —— 已经换好启动图的两个新 DAT 文件，平时用这个。

使用方法：先关闭 Adobe Photoshop，把 out 文件夹里的 PSIconsHighRes.dat 和 PSIconsLowRes.dat 复制到 Adobe Photoshop 安装目录的 Resources 文件夹，覆盖原来的同名文件，重新打开 Adobe Photoshop 就能看到新的启动图了。

【English】
This folder contains two subfolders:
· in — backups of the original DAT files before replacement. If you ever want the default splash screen back, copy these files back into place.
· out — the two new DAT files with your splash image. This is the one you normally use.

How to use: close Adobe Photoshop first, copy PSIconsHighRes.dat and PSIconsLowRes.dat from the out folder into the Resources folder inside the Adobe Photoshop installation directory, overwriting the existing files with the same names. Reopen Adobe Photoshop and the new splash screen will appear.

【日本語】
このフォルダーには 2 つのサブフォルダーがあります：
· in — 差し替え前の元の DAT ファイルのバックアップです。標準のスプラッシュ画面に戻したいときは、この中のファイルを元の場所へ戻してください。
· out — スプラッシュ画面を差し替えた新しい DAT ファイル 2 つです。通常はこちらを使います。

使い方：Adobe Photoshop を終了してから、out フォルダー内の PSIconsHighRes.dat と PSIconsLowRes.dat を Adobe Photoshop のインストールフォルダーにある Resources フォルダーへコピーし、同じ名前のファイルを上書きします。Adobe Photoshop を再度起動すると、新しいスプラッシュ画面が表示されます。
";

#[derive(Debug, Deserialize)]
pub struct ExportSlot {
    pub dat: String,
    pub image: String,
    pub width: u32,
    pub height: u32,
    pub entry: usize,
}

#[derive(Debug, Deserialize)]
pub struct ExportRequest {
    pub high: ExportSlot,
    pub low: ExportSlot,
}

/// 导出原始开屏图时只需要 dat 本身，不需要成品图。
#[derive(Debug, Deserialize)]
pub struct StockSlot {
    pub dat: String,
    pub width: u32,
    pub height: u32,
    pub entry: usize,
}

#[derive(Debug, Deserialize)]
pub struct StockRequest {
    pub high: StockSlot,
    pub low: StockSlot,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StockInfo {
    pub folder_path: String,
    pub high_bytes: usize,
    pub low_bytes: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatInfo {
    pub path: String,
    pub entry_index: usize,
    pub width: u32,
    pub height: u32,
    pub slot_bytes: usize,
    pub limit_bytes: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub bytes: usize,
    pub limit_bytes: usize,
    pub colors: usize,
    pub converted: bool,
    /// 预览卡用的小图（data URL），拿不到就留空，不影响正常校验。
    pub preview: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportInfo {
    pub folder_path: String,
    pub high_bytes: usize,
    pub low_bytes: usize,
}

#[tauri::command]
pub async fn pick_dat() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .add_filter("资源文件", &["dat"])
            .pick_file()
            .map(|path| path.display().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub async fn pick_image() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .add_filter("PNG 图片", &["png"])
            .pick_file()
            .map(|path| path.display().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub async fn pick_output_folder() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("选择保存位置")
            .pick_folder()
            .map(|path| path.display().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub async fn inspect_dat(
    path: String,
    width: u32,
    height: u32,
    entry_index: usize,
) -> Result<DatInfo, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_dat_now(path, width, height, entry_index))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn inspect_image(
    path: String,
    width: u32,
    height: u32,
    max_bytes: usize,
) -> Result<ImageInfo, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_image_now(path, width, height, max_bytes))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn export_dats(
    request: ExportRequest,
    output_dir: String,
    folder_name: String,
) -> Result<ExportInfo, String> {
    tauri::async_runtime::spawn_blocking(move || export_now(request, output_dir, folder_name))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn export_stock_pngs(
    request: StockRequest,
    output_dir: String,
    folder_name: String,
) -> Result<StockInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        export_stock_now(request, output_dir, folder_name)
    })
    .await
    .map_err(|error| format!("后台任务失败：{error}"))?
}

/// 按版本参数里的条目编号取，再核对尺寸。尺寸重复的 dat 也不会拿错。
fn find_entry<'a>(
    dat: &'a DatFile,
    entry_index: usize,
    width: u32,
    height: u32,
) -> Result<&'a Entry, String> {
    let entry = dat
        .entry_at(entry_index)
        .ok_or_else(|| format!("dat 里没有条目 #{entry_index}，可能选错了文件"))?;

    if entry.width != width || entry.height != height {
        return Err(format!(
            "条目 #{entry_index} 是 {}×{}，这个版本需要 {width}×{height}",
            entry.width, entry.height
        ));
    }

    Ok(entry)
}

fn inspect_dat_now(
    path: String,
    width: u32,
    height: u32,
    entry_index: usize,
) -> Result<DatInfo, String> {
    let dat = DatFile::read(Path::new(&path)).map_err(|error| error.to_string())?;
    let entry = find_entry(&dat, entry_index, width, height)?;

    Ok(DatInfo {
        path,
        entry_index: entry.index,
        width: entry.width,
        height: entry.height,
        slot_bytes: entry.length,
        limit_bytes: entry.replacement_limit(),
    })
}

fn inspect_image_now(
    path: String,
    width: u32,
    height: u32,
    max_bytes: usize,
) -> Result<ImageInfo, String> {
    let bytes = std::fs::read(&path).map_err(|error| format!("读取图片失败：{error}"))?;
    let prepared = image_prep::prepare(&bytes, width, height, max_bytes)?;
    let preview = preview_data_url(&prepared.png);

    Ok(ImageInfo {
        path,
        width,
        height,
        bytes: prepared.png.len(),
        limit_bytes: max_bytes,
        colors: prepared.colors,
        converted: prepared.converted,
        preview,
    })
}

/// 缩略成 560 以内的小图再给前端，别把整张成品图塞过 IPC。
fn preview_data_url(png: &[u8]) -> String {
    let Ok(image) = image::load_from_memory_with_format(png, image::ImageFormat::Png) else {
        return String::new();
    };

    let thumbnail = image.thumbnail(560, 560);
    let mut buffer = Vec::new();

    if thumbnail
        .write_to(
            &mut std::io::Cursor::new(&mut buffer),
            image::ImageFormat::Png,
        )
        .is_err()
    {
        return String::new();
    }

    format!("data:image/png;base64,{}", base64_encode(&buffer))
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    let mut output = String::with_capacity(bytes.len().div_ceil(3) * 4);

    for chunk in bytes.chunks(3) {
        let first = chunk[0] as u32;
        let second = *chunk.get(1).unwrap_or(&0) as u32;
        let third = *chunk.get(2).unwrap_or(&0) as u32;
        let combined = (first << 16) | (second << 8) | third;

        output.push(TABLE[((combined >> 18) & 63) as usize] as char);
        output.push(TABLE[((combined >> 12) & 63) as usize] as char);
        output.push(if chunk.len() > 1 {
            TABLE[((combined >> 6) & 63) as usize] as char
        } else {
            '='
        });
        output.push(if chunk.len() > 2 {
            TABLE[(combined & 63) as usize] as char
        } else {
            '='
        });
    }

    output
}

fn export_now(
    request: ExportRequest,
    output_dir: String,
    folder_name: String,
) -> Result<ExportInfo, String> {
    let high_dat = prepare_slot(&request.high)?;
    let low_dat = prepare_slot(&request.low)?;

    validate_folder_name(&folder_name)?;

    let high_name = dat_file_name(&request.high.dat)?;
    let low_name = dat_file_name(&request.low.dat)?;

    if high_name == low_name {
        return Err("两个 dat 的文件名一样，没办法放进同一个文件夹".to_string());
    }

    let folder = unique_folder(Path::new(&output_dir), &folder_name);
    let original_dir = folder.join(ORIGINAL_DIR_NAME);
    let output_folder = folder.join(OUTPUT_DIR_NAME);

    std::fs::create_dir(&folder).map_err(|error| format!("创建保存文件夹失败：{error}"))?;
    std::fs::create_dir(&original_dir)
        .map_err(|error| format!("创建 in 文件夹失败：{error}"))?;
    std::fs::create_dir(&output_folder)
        .map_err(|error| format!("创建 out 文件夹失败：{error}"))?;

    // 原 dat 原样备份一份，想还原的时候直接拿回去。
    backup_dat(&request.high.dat, &original_dir.join(&high_name))?;
    backup_dat(&request.low.dat, &original_dir.join(&low_name))?;

    std::fs::write(output_folder.join(&high_name), &high_dat)
        .map_err(|error| format!("保存 High 副本失败：{error}"))?;
    std::fs::write(output_folder.join(&low_name), &low_dat)
        .map_err(|error| format!("保存 Low 副本失败：{error}"))?;

    let tutorial_dest = folder.join(TUTORIAL_FILE_NAME);
    std::fs::write(&tutorial_dest, TUTORIAL_TEXT)
        .map_err(|error| format!("保存使用教程失败：{error}"))?;

    Ok(ExportInfo {
        folder_path: folder.display().to_string(),
        high_bytes: high_dat.len(),
        low_bytes: low_dat.len(),
    })
}

fn export_stock_now(
    request: StockRequest,
    output_dir: String,
    folder_name: String,
) -> Result<StockInfo, String> {
    validate_folder_name(&folder_name)?;

    let high_name = dat_file_name(&request.high.dat)?.with_extension("png");
    let low_name = dat_file_name(&request.low.dat)?.with_extension("png");

    if high_name == low_name {
        return Err("两个 dat 的文件名一样，导出的 PNG 会撞名".to_string());
    }

    let high_png = extract_stock_png(&request.high)?;
    let low_png = extract_stock_png(&request.low)?;

    let folder = unique_folder(Path::new(&output_dir), &folder_name);
    std::fs::create_dir(&folder).map_err(|error| format!("创建保存文件夹失败：{error}"))?;

    std::fs::write(folder.join(&high_name), &high_png)
        .map_err(|error| format!("保存 High 原始图失败：{error}"))?;
    std::fs::write(folder.join(&low_name), &low_png)
        .map_err(|error| format!("保存 Low 原始图失败：{error}"))?;

    Ok(StockInfo {
        folder_path: folder.display().to_string(),
        high_bytes: high_png.len(),
        low_bytes: low_png.len(),
    })
}

/// 从 dat 条目里取原始开屏图。原版 dat 的条目本身就是完整 PNG；
/// 如果条目被替换过，就切掉 moeen 的标记和补零，再把 IEND 接回去。
fn extract_stock_png(slot: &StockSlot) -> Result<Vec<u8>, String> {
    let dat = DatFile::read(Path::new(&slot.dat)).map_err(|error| error.to_string())?;
    let entry = find_entry(&dat, slot.entry, slot.width, slot.height)?;
    let raw = dat.entry_bytes(entry);

    if image::load_from_memory_with_format(raw, image::ImageFormat::Png).is_ok() {
        return Ok(raw.to_vec());
    }

    let marker = memmem::find(raw, &crate::psdat::ENTRY_END_MARKER)
        .ok_or("条目里找不到完整的 PNG，无法导出")?;
    let keep = marker
        .checked_sub(4)
        .ok_or("条目里找不到完整的 PNG，无法导出")?;

    let mut png = raw[..keep].to_vec();
    png.extend_from_slice(IEND_CHUNK);

    image::load_from_memory_with_format(&png, image::ImageFormat::Png)
        .map_err(|_| "条目里找不到完整的 PNG，无法导出")?;

    Ok(png)
}

fn validate_folder_name(name: &str) -> Result<(), String> {
    let invalid = name.is_empty()
        || name.contains(|c: char| c.is_control() || "\\/:*?\"<>|".contains(c));

    if invalid {
        return Err("保存文件夹名字不合法".to_string());
    }

    Ok(())
}

/// 同一秒内点两次也不会撞名，第二个起会加 _2、_3。
fn unique_folder(parent: &Path, name: &str) -> PathBuf {
    let first = parent.join(name);
    if !first.exists() {
        return first;
    }

    for suffix in 2usize.. {
        let candidate = parent.join(format!("{name}_{suffix}"));
        if !candidate.exists() {
            return candidate;
        }
    }

    unreachable!()
}

fn prepare_slot(slot: &ExportSlot) -> Result<Vec<u8>, String> {
    let dat_path = Path::new(&slot.dat);
    let image_path = Path::new(&slot.image);

    let dat = DatFile::read(dat_path).map_err(|error| error.to_string())?;
    let entry = find_entry(&dat, slot.entry, slot.width, slot.height)?;

    let source = std::fs::read(image_path).map_err(|error| format!("读取图片失败：{error}"))?;
    let prepared = image_prep::prepare(
        &source,
        slot.width,
        slot.height,
        entry.replacement_limit(),
    )?;

    dat.replace(entry, &prepared.png)
        .map_err(|error| error.to_string())
}

/// 只取文件名，原 dat 和副本在外层文件夹里用同一个名字。
fn dat_file_name(source: &str) -> Result<PathBuf, String> {
    Path::new(source)
        .file_name()
        .map(PathBuf::from)
        .ok_or_else(|| "原 dat 路径没有文件名".to_string())
}

fn backup_dat(source: &str, dest: &Path) -> Result<(), String> {
    std::fs::copy(source, dest)
        .map(|_| ())
        .map_err(|error| format!("备份原始 dat 失败：{error}"))
}
