//! 把 Minagi 准备好的 PNG 变成 dat 能接受的索引色 PNG。
//!
//! 已经是索引色、体积又合适的图就原样放行，不动一个字节；
//! 真彩色、灰度或者太大的图才重新量化，色数从 256 往下试，直到塞进槽位。

use image::{ImageFormat, load_from_memory_with_format};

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
    let image = quantizr::Image::new(rgba, width as usize, height as usize)
        .map_err(|error| format!("准备量化数据失败：{error}"))?;

    let mut options = quantizr::Options::default();
    options
        .set_max_colors(max_colors as i32)
        .map_err(|error| format!("设置色数失败：{error}"))?;

    let mut result = quantizr::QuantizeResult::quantize(&image, &options);
    result
        .set_dithering_level(1.0)
        .map_err(|error| format!("设置抖动失败：{error}"))?;

    let mut indices = vec![0u8; width as usize * height as usize];
    result
        .remap_image(&image, &mut indices)
        .map_err(|error| format!("生成索引失败：{error}"))?;

    let palette = result.get_palette();
    let colors = &palette.entries[..palette.count as usize];

    let png = encode_indexed(colors, &indices, width, height)?;

    Ok((png, colors.len()))
}

fn encode_indexed(
    palette: &[quantizr::Color],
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::psdat::DatFile;
    use std::path::Path;

    /// 拿 2025 的真实素材走一遍完整流程，确认量化结果能塞进槽位。
    /// 素材不在的时候跑不了，所以平时跳过。
    #[test]
    #[ignore = "需要素材目录，手动运行"]
    fn 真实素材能放进槽位() {
        // 素材在仓库根目录（不进版本库）；cargo test 的工作目录是 src-tauri，
        // 所以退两级，别把本机路径写进源码里。
        let base = Path::new("../..");
        let cases = [
            ("DAT/2025/2025_old/Hi提取/PSIconsHighRes.dat", "DAT/2025/2025_new/2429.png", 1532, 1032),
            ("DAT/2025/2025_old/Low提取/PSIconsLowRes.dat", "DAT/2025/2025_new/2624.png", 766, 516),
        ];

        for (dat_path, image_path, width, height) in cases {
            let dat = DatFile::read(&base.join(dat_path)).unwrap();
            let entry = dat.find_by_size(width, height).unwrap();
            let bytes = std::fs::read(base.join(image_path)).unwrap();

            let limit = entry.replacement_limit();
            let prepared = prepare(&bytes, width, height, limit).unwrap();

            assert!(prepared.converted, "{image_path} 应该经过了量化");
            assert_eq!(png_color_type(&prepared.png), Some(3), "{image_path} 应该输出索引色");
            assert!(prepared.png.len() <= limit, "{image_path} 超出了槽位");
        }
    }
}
