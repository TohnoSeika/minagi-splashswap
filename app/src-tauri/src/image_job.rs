//! 图片这一侧：解码、裁切、量化、编码成索引色 PNG。
//!
//! 桃华把量化放在最后一步，是因为 Photoshop 只认索引色这件事已经
//! 用成品验证过了——256 色加抖动，细节保得住，体积也乖。

use std::io::Cursor;
use std::path::Path;

use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use image::imageops::FilterType;
use imagequant::RGBA;

/// 预览图的长边。够拖动看清细节，又不至于让 base64 传得太重。
const PREVIEW_LONG_EDGE: u32 = 1400;

/// 体积超限时依次尝试的色数。先体面，再妥协。
const COLOR_STEPS: [u32; 6] = [256, 192, 128, 96, 64, 32];

#[derive(Debug, Clone, Copy)]
pub struct CropRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub struct Preview {
    pub width: u32,
    pub height: u32,
    pub png: Vec<u8>,
}

pub struct Rendered {
    pub png: Vec<u8>,
    pub colors: usize,
}

pub struct RenderedPair {
    pub high: Rendered,
    pub low: Rendered,
}

#[derive(Debug, Clone, Copy)]
pub struct Target {
    pub width: u32,
    pub height: u32,
    pub max_bytes: usize,
}

pub fn load_preview(path: &Path) -> Result<Preview, String> {
    let image = decode_oriented(path)?;
    let image = shrink_for_preview(image, PREVIEW_LONG_EDGE);
    let (width, height) = (image.width(), image.height());
    let mut png = Vec::new();

    image
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .map_err(|error| format!("生成预览失败：{error}"))?;

    Ok(Preview { width, height, png })
}

/// 同一张原图只解码一次，裁一次，再分别做成 High 和 Low。
pub fn render_pair(
    source: &Path,
    rect: CropRect,
    high: Target,
    low: Target,
) -> Result<RenderedPair, String> {
    let image = decode_oriented(source)?;
    let cropped = crop(&image, rect)?;

    Ok(RenderedPair {
        high: render_one(&cropped, high)?,
        low: render_one(&cropped, low)?,
    })
}

fn render_one(image: &DynamicImage, target: Target) -> Result<Rendered, String> {
    let resized = image.resize_exact(target.width, target.height, FilterType::Lanczos3);
    let rgba = resized.to_rgba8();

    for colors in COLOR_STEPS {
        let (png, palette_len) =
            quantize_and_encode(rgba.as_raw(), (target.width, target.height), colors)?;

        if png.len() <= target.max_bytes {
            return Ok(Rendered {
                png,
                colors: palette_len,
            });
        }
    }

    Err(format!(
        "就算压到 32 色也放不进 {} 字节的槽位，换一张简单点的图试试？",
        target.max_bytes
    ))
}

fn decode_oriented(path: &Path) -> Result<DynamicImage, String> {
    let reader = ImageReader::open(path).map_err(|error| format!("打不开图片：{error}"))?;
    let reader = reader
        .with_guessed_format()
        .map_err(|error| format!("认不出图片格式：{error}"))?;
    let mut decoder = reader
        .into_decoder()
        .map_err(|error| format!("解码失败：{error}"))?;

    let orientation = decoder
        .orientation()
        .map_err(|error| format!("读取方向失败：{error}"))?;

    let mut image =
        DynamicImage::from_decoder(decoder).map_err(|error| format!("解码失败：{error}"))?;
    image.apply_orientation(orientation);

    Ok(image)
}

fn shrink_for_preview(image: DynamicImage, long_edge: u32) -> DynamicImage {
    let longest = image.width().max(image.height());
    if longest <= long_edge {
        return image;
    }

    let scale = long_edge as f64 / longest as f64;
    let width = (image.width() as f64 * scale).round().max(1.0) as u32;
    let height = (image.height() as f64 * scale).round().max(1.0) as u32;

    image.resize_exact(width, height, FilterType::Lanczos3)
}

fn crop(image: &DynamicImage, rect: CropRect) -> Result<DynamicImage, String> {
    let width = image.width() as f64;
    let height = image.height() as f64;

    let left = (rect.x * width).round().clamp(0.0, width - 1.0) as u32;
    let top = (rect.y * height).round().clamp(0.0, height - 1.0) as u32;
    let right = ((rect.x + rect.width) * width)
        .round()
        .clamp(left as f64 + 1.0, width) as u32;
    let bottom = ((rect.y + rect.height) * height)
        .round()
        .clamp(top as f64 + 1.0, height) as u32;

    Ok(image.crop_imm(left, top, right - left, bottom - top))
}

fn quantize_and_encode(
    rgba: &[u8],
    (width, height): (u32, u32),
    max_colors: u32,
) -> Result<(Vec<u8>, usize), String> {
    let (palette, indices) = quantize(rgba, (width, height), max_colors)?;
    let png = encode_indexed(&palette, &indices, width, height)?;

    Ok((png, palette.len()))
}

fn quantize(
    rgba: &[u8],
    (width, height): (u32, u32),
    max_colors: u32,
) -> Result<(Vec<RGBA>, Vec<u8>), String> {
    let pixels: Vec<RGBA> = rgba
        .chunks_exact(4)
        .map(|pixel| RGBA::new(pixel[0], pixel[1], pixel[2], pixel[3]))
        .collect();

    let mut context = imagequant::new();
    context
        .set_quality(60, 100)
        .map_err(|error| format!("量化设置失败：{error}"))?;
    context
        .set_speed(4)
        .map_err(|error| format!("量化速度设置失败：{error}"))?;
    context
        .set_max_colors(max_colors)
        .map_err(|error| format!("设置色数失败：{error}"))?;

    let mut image = context
        .new_image(pixels, width as usize, height as usize, 0.0)
        .map_err(|error| format!("量化失败：{error}"))?;

    let mut result = context
        .quantize(&mut image)
        .map_err(|error| format!("量化失败：{error}"))?;
    result
        .set_dithering_level(1.0)
        .map_err(|error| format!("设置抖动失败：{error}"))?;

    result
        .remapped(&mut image)
        .map_err(|error| format!("生成索引失败：{error}"))
}

fn encode_indexed(
    palette: &[RGBA],
    indices: &[u8],
    width: u32,
    height: u32,
) -> Result<Vec<u8>, String> {
    let mut output = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut output, width, height);
        encoder.set_color(png::ColorType::Indexed);
        encoder.set_depth(png::BitDepth::Eight);

        let colors: Vec<u8> = palette
            .iter()
            .flat_map(|color| [color.r, color.g, color.b])
            .collect();
        encoder.set_palette(colors);

        let alpha: Vec<u8> = palette.iter().map(|color| color.a).collect();
        if let Some(transparency) = trim_alpha(&alpha) {
            encoder.set_trns(transparency);
        }

        let mut writer = encoder
            .write_header()
            .map_err(|error| format!("写 PNG 头失败：{error}"))?;
        writer
            .write_image_data(indices)
            .map_err(|error| format!("写 PNG 数据失败：{error}"))?;
    }

    Ok(output)
}

/// tRNS 只要写到最后一个不透明之后的条目就够了，全不透明就不写。
fn trim_alpha(alpha: &[u8]) -> Option<Vec<u8>> {
    let last = alpha.iter().rposition(|&value| value != 255)?;
    Some(alpha[..=last].to_vec())
}
