//! 把 Minagi 准备好的 PNG 变成 dat 能接受的索引色 PNG。
//!
//! 已经是索引色、体积又合适的图就原样放行，不动一个字节；
//! 真彩色、灰度或者太大的图才重新量化，色数从 256 往下试，直到塞进槽位。

use image::{ImageFormat, load_from_memory_with_format};
use imagequant::RGBA;

use crate::psdat::{png_color_type, png_size};

/// 体积超限时依次尝试的色数。先体面，再妥协。
const COLOR_STEPS: [u32; 6] = [256, 192, 128, 96, 64, 32];

pub struct PreparedImage {
    pub png: Vec<u8>,
    pub colors: usize,
    pub converted: bool,
}

pub fn prepare(
    bytes: &[u8],
    width: u32,
    height: u32,
    max_bytes: usize,
) -> Result<PreparedImage, String> {
    let Some((image_width, image_height)) = png_size(bytes) else {
        return Err("这不是一张完整的 PNG".to_string());
    };

    if image_width != width || image_height != height {
        return Err(format!(
            "图片是 {image_width}×{image_height}，需要 {width}×{height}"
        ));
    }

    if png_color_type(bytes) == Some(3) && bytes.len() <= max_bytes {
        return Ok(PreparedImage {
            png: bytes.to_vec(),
            colors: 0,
            converted: false,
        });
    }

    let image = load_from_memory_with_format(bytes, ImageFormat::Png)
        .map_err(|error| format!("解码图片失败：{error}"))?;
    let rgba = image.to_rgba8();

    for colors in COLOR_STEPS {
        let (png, palette_len) = quantize_and_encode(rgba.as_raw(), width, height, colors)?;

        if png.len() <= max_bytes {
            return Ok(PreparedImage {
                png,
                colors: palette_len,
                converted: true,
            });
        }
    }

    Err(format!(
        "就算压到 32 色也放不进 {max_bytes} 字节的槽位，换一张简单点的图试试"
    ))
}

fn quantize_and_encode(
    rgba: &[u8],
    width: u32,
    height: u32,
    max_colors: u32,
) -> Result<(Vec<u8>, usize), String> {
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

    let mut result = match context.quantize(&mut image) {
        Ok(result) => result,
        Err(_) => {
            // 已经接近索引色的图再量化时，严格的质量下限可能达不到。
            // 放宽下限再来一次，宁可多一点点色差，也要先塞进槽位。
            context
                .set_quality(0, 100)
                .map_err(|error| format!("量化设置失败：{error}"))?;
            context
                .quantize(&mut image)
                .map_err(|error| format!("量化失败：{error}"))?
        }
    };
    result
        .set_dithering_level(1.0)
        .map_err(|error| format!("设置抖动失败：{error}"))?;

    let (palette, indices) = result
        .remapped(&mut image)
        .map_err(|error| format!("生成索引失败：{error}"))?;

    let png = encode_indexed(&palette, &indices, width, height)?;

    Ok((png, palette.len()))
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
