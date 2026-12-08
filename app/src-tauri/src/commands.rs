//! 前端能碰到的那些命令。真正干活的都在 psdat 和 image_job 里。

use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};

use crate::image_job;
use crate::psdat::DatFile;

const BACKUP_FOLDER: &str = "备份";

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Crop {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Deserialize)]
pub struct DatTarget {
    pub path: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Deserialize)]
pub struct ApplyRequest {
    pub source: String,
    pub high: DatTarget,
    pub low: DatTarget,
    pub crop: Crop,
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
    pub writable: bool,
    pub customized: bool,
    pub backup_exists: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewInfo {
    pub width: u32,
    pub height: u32,
    pub data_url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderInfo {
    pub data_url: String,
    pub bytes: usize,
    pub colors: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderTarget {
    pub width: u32,
    pub height: u32,
    pub max_bytes: usize,
}

#[derive(Debug, Serialize)]
pub struct RenderPairInfo {
    pub high: RenderInfo,
    pub low: RenderInfo,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyInfo {
    pub high_bytes: usize,
    pub low_bytes: usize,
    pub high_colors: usize,
    pub low_colors: usize,
    pub backup_dir: String,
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
            .add_filter("图片", &["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff", "gif"])
            .pick_file()
            .map(|path| path.display().to_string())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
pub async fn inspect_dat(path: String, width: u32, height: u32) -> Result<DatInfo, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_now(path, width, height))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn load_preview(path: String) -> Result<PreviewInfo, String> {
    tauri::async_runtime::spawn_blocking(move || load_preview_now(&path))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn render_preview(
    source: String,
    crop: Crop,
    high: RenderTarget,
    low: RenderTarget,
) -> Result<RenderPairInfo, String> {
    tauri::async_runtime::spawn_blocking(move || render_preview_now(source, crop, high, low))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn apply(request: ApplyRequest) -> Result<ApplyInfo, String> {
    tauri::async_runtime::spawn_blocking(move || apply_now(request))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

#[tauri::command]
pub async fn restore(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || restore_now(&path))
        .await
        .map_err(|error| format!("后台任务失败：{error}"))?
}

fn inspect_now(path: String, width: u32, height: u32) -> Result<DatInfo, String> {
    let file = Path::new(&path);
    let dat = DatFile::read(file).map_err(|error| error.to_string())?;

    let entry = dat
        .find_by_size(width, height)
        .ok_or_else(|| format!("没找到 {width}×{height} 的条目，可能选错了文件"))?;

    Ok(DatInfo {
        path: path.clone(),
        entry_index: entry.index,
        width: entry.width,
        height: entry.height,
        slot_bytes: entry.length,
        limit_bytes: entry.replacement_limit(),
        writable: is_writable(file),
        customized: dat.is_customized(),
        backup_exists: backup_path(file).is_some_and(|path| path.exists()),
    })
}

fn load_preview_now(path: &str) -> Result<PreviewInfo, String> {
    let preview = image_job::load_preview(Path::new(path))?;

    Ok(PreviewInfo {
        width: preview.width,
        height: preview.height,
        data_url: to_data_url(&preview.png),
    })
}

fn render_preview_now(
    source: String,
    crop: Crop,
    high: RenderTarget,
    low: RenderTarget,
) -> Result<RenderPairInfo, String> {
    let rendered = image_job::render_pair(
        Path::new(&source),
        crop_rect(crop),
        target_of(high),
        target_of(low),
    )?;

    Ok(RenderPairInfo {
        high: render_info(rendered.high),
        low: render_info(rendered.low),
    })
}

fn render_info(rendered: image_job::Rendered) -> RenderInfo {
    RenderInfo {
        data_url: to_data_url(&rendered.png),
        bytes: rendered.png.len(),
        colors: rendered.colors,
    }
}

fn target_of(target: RenderTarget) -> image_job::Target {
    image_job::Target {
        width: target.width,
        height: target.height,
        max_bytes: target.max_bytes,
    }
}

fn apply_now(request: ApplyRequest) -> Result<ApplyInfo, String> {
    let source = Path::new(&request.source);
    let high_path = Path::new(&request.high.path);
    let low_path = Path::new(&request.low.path);

    let high_dat = DatFile::read(high_path).map_err(|error| error.to_string())?;
    let low_dat = DatFile::read(low_path).map_err(|error| error.to_string())?;

    let high_entry = high_dat
        .find_by_size(request.high.width, request.high.height)
        .ok_or_else(|| format!("High 文件里没有 {}×{} 的条目", request.high.width, request.high.height))?;
    let low_entry = low_dat
        .find_by_size(request.low.width, request.low.height)
        .ok_or_else(|| format!("Low 文件里没有 {}×{} 的条目", request.low.width, request.low.height))?;

    let rect = crop_rect(request.crop);
    let rendered = image_job::render_pair(
        source,
        rect,
        image_job::Target {
            width: high_entry.width,
            height: high_entry.height,
            max_bytes: high_entry.replacement_limit(),
        },
        image_job::Target {
            width: low_entry.width,
            height: low_entry.height,
            max_bytes: low_entry.replacement_limit(),
        },
    )?;

    let high_new = high_dat
        .replace(high_entry, &rendered.high.png)
        .map_err(|error| error.to_string())?;
    let low_new = low_dat
        .replace(low_entry, &rendered.low.png)
        .map_err(|error| error.to_string())?;

    ensure_writable(high_path)?;
    ensure_writable(low_path)?;

    let high_backup = ensure_backup(high_path)?;
    let low_backup = ensure_backup(low_path)?;

    write_atomically(high_path, &high_new)?;
    write_atomically(low_path, &low_new)?;

    Ok(ApplyInfo {
        high_bytes: rendered.high.png.len(),
        low_bytes: rendered.low.png.len(),
        high_colors: rendered.high.colors,
        low_colors: rendered.low.colors,
        backup_dir: high_backup
            .parent()
            .or(low_backup.parent())
            .map(|path| path.display().to_string())
            .unwrap_or_default(),
    })
}

fn restore_now(path: &str) -> Result<(), String> {
    let file = Path::new(path);
    let backup = backup_path(file).ok_or("这个路径没有备份位置")?;

    if !backup.exists() {
        return Err("没有找到备份，没办法还原".to_string());
    }

    std::fs::copy(&backup, file).map_err(|error| format!("还原失败：{error}"))?;

    Ok(())
}

fn crop_rect(crop: Crop) -> image_job::CropRect {
    image_job::CropRect {
        x: crop.x,
        y: crop.y,
        width: crop.width,
        height: crop.height,
    }
}

fn to_data_url(png: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(png))
}

fn is_writable(path: &Path) -> bool {
    std::fs::OpenOptions::new().write(true).open(path).is_ok()
}

fn ensure_writable(path: &Path) -> Result<(), String> {
    if is_writable(path) {
        return Ok(());
    }

    Err(format!(
        "{} 被占用或只读，先关掉 Photoshop 再试",
        path.display()
    ))
}

fn backup_path(path: &Path) -> Option<PathBuf> {
    let parent = path.parent()?;
    let name = path.file_name()?;

    Some(parent.join(BACKUP_FOLDER).join(name))
}

fn ensure_backup(path: &Path) -> Result<PathBuf, String> {
    let target = backup_path(path).ok_or("这个路径没有备份位置")?;
    if target.exists() {
        return Ok(target);
    }

    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|error| format!("建备份目录失败：{error}"))?;
    }

    std::fs::copy(path, &target).map_err(|error| format!("备份失败：{error}"))?;

    Ok(target)
}

fn write_atomically(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let temp = path.with_extension("dat.tmp");

    std::fs::write(&temp, bytes).map_err(|error| format!("写临时文件失败：{error}"))?;

    std::fs::rename(&temp, path).map_err(|error| {
        let _ = std::fs::remove_file(&temp);
        format!("替换原文件失败：{error}")
    })
}
