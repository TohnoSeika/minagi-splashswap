//! 前端能碰到的那些命令。真正干活的都在 psdat 里。
//! 这里只负责读 dat、验图片，然后把替换好图片的副本写到用户选的地方。

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::image_prep;
use crate::psdat::{DatFile, Entry};

/// 跟着成品一起放进导出文件夹的三语使用说明。
const TUTORIAL_FILE_NAME: &str = "使用教程 (Tutorial) (チュートリアル).txt";

const TUTORIAL_TEXT: &str = "\
【中文】
请关闭 Adobe Photoshop 后前往 Adobe Photoshop 安装文件夹中的 Resources 文件夹，然后备份其中的 PSIconsHighRes.dat 和 PSIconsLowRes.dat 到安全的地方备用，之后把这里生成的两个新 DAT 文件放到 Resources 文件夹里，重新打开 Adobe Photoshop 后即可看到新启动图。

【English】
Please close Adobe Photoshop, then open the Resources folder in the Adobe Photoshop installation folder and back up PSIconsHighRes.dat and PSIconsLowRes.dat to a safe place. After that, put the two new DAT files generated here into the Resources folder. Reopen Adobe Photoshop and you will see the new splash screen.

【日本語】
Adobe Photoshop を終了してから、Adobe Photoshop のインストールフォルダー内にある Resources フォルダーを開き、その中の PSIconsHighRes.dat と PSIconsLowRes.dat を安全な場所にバックアップしてください。その後、ここで生成された 2 つの新しい DAT ファイルを Resources フォルダーにコピーします。Adobe Photoshop を再度起動すると、新しいスプラッシュ画面が表示されます。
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

    let parent = Path::new(&output_dir);
    let folder = unique_folder(parent, &folder_name);
    std::fs::create_dir(&folder).map_err(|error| format!("创建保存文件夹失败：{error}"))?;

    let high_dest = destination(&request.high.dat, &folder)?;
    let low_dest = destination(&request.low.dat, &folder)?;

    if high_dest == low_dest {
        return Err("两个 dat 的文件名一样，没办法放进同一个文件夹".to_string());
    }

    std::fs::write(&high_dest, &high_dat)
        .map_err(|error| format!("保存 High 副本失败：{error}"))?;
    std::fs::write(&low_dest, &low_dat)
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

fn destination(source: &str, directory: &Path) -> Result<PathBuf, String> {
    let name = Path::new(source)
        .file_name()
        .ok_or("原 dat 路径没有文件名")?;

    Ok(directory.join(name))
}
