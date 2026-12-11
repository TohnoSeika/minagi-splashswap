//! PSIcons*.dat 的读写。
//!
//! 这个格式简单得有点可爱：`fdra` 结尾后就是一串 PNG 首尾相接，
//! 没有目录表，编号就是顺序。
//!
//! 这个文件是桃华帮 Minagi 拆的，拆完还和 moeen 工具的成品逐字节对过。

use std::path::Path;

use memchr::memmem;

pub const MAGIC: &[u8; 4] = b"fdra";
pub const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";

/// moeen 工具留在每个替换过条目里的 8 字节记号。
/// 它盖掉了新图自己的 IEND 类型和 CRC，槽尾还会保留原来的 IEND。
pub const ENTRY_END_MARKER: [u8; 8] = [0xba, 0xba, 0xd7, 0xe5, 0xd6, 0xc6, 0xd7, 0xf7];

const IHDR_LENGTH: u32 = 13;
const CHUNK_OVERHEAD: usize = 12;
const MAX_REASONABLE_SIZE: u32 = 20_000;

#[derive(Debug, Clone, Copy)]
pub struct Entry {
    /// 从 1 开始，和 moeen 工具列表里的编号一致。
    pub index: usize,
    pub offset: usize,
    pub length: usize,
    pub width: u32,
    pub height: u32,
}

impl Entry {
    /// 新图最多能有多大。尾部 8 字节要留给原来槽位的 IEND。
    pub fn replacement_limit(&self) -> usize {
        self.length.saturating_sub(8)
    }
}

#[derive(Debug, thiserror::Error)]
pub enum DatError {
    #[error("读取文件失败：{0}")]
    Io(String),
    #[error("这不是 fdra 资源文件")]
    MissingMagic,
    #[error("偏移 {0} 处不是 PNG 签名")]
    BadPngSignature(usize),
    #[error("新图 {actual} 字节，超过槽位上限 {limit} 字节")]
    TooLarge { limit: usize, actual: usize },
    #[error("新图尺寸 {width}×{height} 和条目的 {expected_width}×{expected_height} 对不上")]
    SizeMismatch {
        width: u32,
        height: u32,
        expected_width: u32,
        expected_height: u32,
    },
    #[error("这不是一张完整的 PNG")]
    InvalidPng,
    #[error("新图需要是索引色 PNG（调色板模式）")]
    NotIndexed,
}

pub struct DatFile {
    bytes: Vec<u8>,
    entries: Vec<Entry>,
}

impl DatFile {
    pub fn read(path: &Path) -> Result<Self, DatError> {
        let bytes = std::fs::read(path).map_err(|error| DatError::Io(error.to_string()))?;
        Self::from_bytes(bytes)
    }

    pub fn from_bytes(bytes: Vec<u8>) -> Result<Self, DatError> {
        if bytes.len() < MAGIC.len() || &bytes[..MAGIC.len()] != MAGIC {
            return Err(DatError::MissingMagic);
        }

        let mut entries = Vec::new();
        let mut cursor = MAGIC.len();

        while cursor < bytes.len() {
            let (end, width, height) = scan_entry(&bytes, cursor)?;
            entries.push(Entry {
                index: entries.len() + 1,
                offset: cursor,
                length: end - cursor,
                width,
                height,
            });
            cursor = end;
        }

        Ok(Self { bytes, entries })
    }

    #[cfg(test)]
    pub fn find_by_size(&self, width: u32, height: u32) -> Option<&Entry> {
        self.entries
            .iter()
            .find(|entry| entry.width == width && entry.height == height)
    }

    /// 按 moeen 工具列表里的编号取条目，编号从 1 开始。
    pub fn entry_at(&self, index: usize) -> Option<&Entry> {
        self.entries.get(index.checked_sub(1)?)
    }

    /// 条目在 dat 里的原始字节，导出原始开屏图时用。
    pub fn entry_bytes(&self, entry: &Entry) -> &[u8] {
        &self.bytes[entry.offset..entry.offset + entry.length]
    }

    /// 按 moeen 工具的做法把条目原地换掉：文件长度不变，空出来的地方补零。
    pub fn replace(&self, entry: &Entry, new_png: &[u8]) -> Result<Vec<u8>, DatError> {
        validate_replacement(new_png, entry)?;

        let limit = entry.replacement_limit();
        if new_png.len() > limit {
            return Err(DatError::TooLarge {
                limit,
                actual: new_png.len(),
            });
        }

        let start = entry.offset;
        let end = start + entry.length;
        let padding = limit - new_png.len();

        let mut output = Vec::with_capacity(self.bytes.len());
        output.extend_from_slice(&self.bytes[..start]);
        output.extend_from_slice(&new_png[..new_png.len() - 8]);
        output.extend_from_slice(&ENTRY_END_MARKER);
        output.resize(output.len() + padding, 0);
        output.extend_from_slice(&self.bytes[end - 8..end]);
        output.extend_from_slice(&self.bytes[end..]);

        Ok(output)
    }
}

fn validate_replacement(png: &[u8], entry: &Entry) -> Result<(), DatError> {
    let Some((width, height)) = png_size(png) else {
        return Err(DatError::InvalidPng);
    };

    if png_color_type(png) != Some(3) {
        return Err(DatError::NotIndexed);
    }

    if width != entry.width || height != entry.height {
        return Err(DatError::SizeMismatch {
            width,
            height,
            expected_width: entry.width,
            expected_height: entry.height,
        });
    }

    Ok(())
}

/// 读一张 PNG 的 IHDR 尺寸。只做最基本的检查，够用了。
pub fn png_size(png: &[u8]) -> Option<(u32, u32)> {
    if png.len() < 33 || &png[..8] != PNG_SIGNATURE {
        return None;
    }

    let length = read_u32(png, 8)?;
    if length != IHDR_LENGTH || &png[12..16] != b"IHDR" {
        return None;
    }

    Some((read_u32(png, 16)?, read_u32(png, 20)?))
}

/// 读一张 PNG 的 IHDR 颜色类型。3 是索引色，Photoshop 的开屏资源只认这个。
pub fn png_color_type(png: &[u8]) -> Option<u8> {
    if png.len() < 26 || &png[..8] != PNG_SIGNATURE {
        return None;
    }

    let length = read_u32(png, 8)?;
    if length != IHDR_LENGTH || &png[12..16] != b"IHDR" {
        return None;
    }

    Some(png[25])
}

/// 从头走一张 PNG 的 chunk，返回条目结束位置和尺寸。
///
/// 被 moeen 工具改过的条目在 IEND 处会撞上那个记号，走不动了，
/// 这时就往后找下一个合法的条目签名，把条目的真实长度推出来。
fn scan_entry(bytes: &[u8], start: usize) -> Result<(usize, u32, u32), DatError> {
    if !has_signature(bytes, start) {
        return Err(DatError::BadPngSignature(start));
    }

    let mut cursor = start + 8;
    let mut size = (0, 0);

    loop {
        let Some((length, kind)) = chunk_header(bytes, cursor) else {
            return Ok((next_entry_or_end(bytes, cursor), size.0, size.1));
        };

        if !is_chunk_kind(kind) {
            return Ok((next_entry_or_end(bytes, cursor), size.0, size.1));
        }

        if kind == b"IHDR" && length == IHDR_LENGTH {
            size = read_ihdr_size(bytes, cursor).unwrap_or((0, 0));
        }

        if kind == b"IEND" {
            return Ok((cursor + CHUNK_OVERHEAD, size.0, size.1));
        }

        let next = cursor + CHUNK_OVERHEAD + length as usize;
        if next > bytes.len() {
            return Ok((next_entry_or_end(bytes, cursor), size.0, size.1));
        }
        cursor = next;
    }
}

fn next_entry_or_end(bytes: &[u8], from: usize) -> usize {
    let mut cursor = from;

    while cursor + PNG_SIGNATURE.len() <= bytes.len() {
        let Some(offset) = memmem::find(&bytes[cursor..], PNG_SIGNATURE) else {
            break;
        };
        let candidate = cursor + offset;

        if looks_like_entry(bytes, candidate) {
            return candidate;
        }
        cursor = candidate + 1;
    }

    bytes.len()
}

fn looks_like_entry(bytes: &[u8], position: usize) -> bool {
    if position + 33 > bytes.len() || !has_signature(bytes, position) {
        return false;
    }
    if read_u32(bytes, position + 8) != Some(IHDR_LENGTH) {
        return false;
    }
    if &bytes[position + 12..position + 16] != b"IHDR" {
        return false;
    }

    let width = read_u32(bytes, position + 16).unwrap_or(0);
    let height = read_u32(bytes, position + 20).unwrap_or(0);

    width > 0
        && height > 0
        && width < MAX_REASONABLE_SIZE
        && height < MAX_REASONABLE_SIZE
}

fn has_signature(bytes: &[u8], position: usize) -> bool {
    position + PNG_SIGNATURE.len() <= bytes.len()
        && &bytes[position..position + PNG_SIGNATURE.len()] == PNG_SIGNATURE
}

fn chunk_header(bytes: &[u8], position: usize) -> Option<(u32, &[u8])> {
    if position + 8 > bytes.len() {
        return None;
    }

    let length = read_u32(bytes, position)?;
    Some((length, &bytes[position + 4..position + 8]))
}

fn read_ihdr_size(bytes: &[u8], position: usize) -> Option<(u32, u32)> {
    Some((
        read_u32(bytes, position + 8)?,
        read_u32(bytes, position + 12)?,
    ))
}

fn read_u32(bytes: &[u8], position: usize) -> Option<u32> {
    let slice = bytes.get(position..position + 4)?;
    Some(u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn is_chunk_kind(kind: &[u8]) -> bool {
    kind.len() == 4 && kind.iter().all(|byte| byte.is_ascii_alphabetic())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tiny_png(width: u32, height: u32, marker: u8) -> Vec<u8> {
        let mut output = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut output, width, height);
            encoder.set_color(png::ColorType::Indexed);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.set_palette(vec![marker, 0, 0]);
            let mut writer = encoder.write_header().unwrap();
            let pixels = vec![0u8; (width * height) as usize];
            writer.write_image_data(&pixels).unwrap();
        }
        output
    }

    fn noisy_png(width: u32, height: u32) -> Vec<u8> {
        let mut output = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut output, width, height);
            encoder.set_color(png::ColorType::Indexed);
            encoder.set_depth(png::BitDepth::Eight);
            let palette: Vec<u8> = (0..256u32)
                .flat_map(|i| [i as u8, (i * 7) as u8, (i * 13) as u8])
                .collect();
            encoder.set_palette(palette);
            let mut writer = encoder.write_header().unwrap();
            let pixels: Vec<u8> = (0..(width * height) as usize)
                .map(|i| (i * 37 % 256) as u8)
                .collect();
            writer.write_image_data(&pixels).unwrap();
        }
        output
    }

    fn container(images: &[Vec<u8>]) -> Vec<u8> {
        let mut output = b"fdra".to_vec();
        for image in images {
            output.extend_from_slice(image);
        }
        output
    }

    #[test]
    fn 能按顺序读出条目() {
        let dat = DatFile::from_bytes(container(&[
            tiny_png(4, 3, 10),
            tiny_png(8, 6, 20),
            tiny_png(2, 2, 30),
        ]))
        .unwrap();

        assert_eq!(dat.entries.len(), 3);
        assert_eq!((dat.entries[1].index, dat.entries[1].width), (2, 8));
        assert_eq!(dat.find_by_size(8, 6).unwrap().index, 2);
    }

    #[test]
    fn 替换后长度不变_且能再次解析() {
        let original = container(&[tiny_png(4, 3, 10), noisy_png(8, 6)]);
        let dat = DatFile::from_bytes(original.clone()).unwrap();
        let entry = dat.find_by_size(8, 6).unwrap();

        let replacement = tiny_png(8, 6, 90);
        let rebuilt = dat.replace(entry, &replacement).unwrap();

        assert_eq!(rebuilt.len(), original.len());
        assert!(memmem::find(&rebuilt, &ENTRY_END_MARKER).is_some());

        let reparsed = DatFile::from_bytes(rebuilt).unwrap();
        assert_eq!(reparsed.entries.len(), 2);
        assert_eq!(reparsed.find_by_size(8, 6).unwrap().index, 2);
    }

    #[test]
    fn 太大的图会被拒绝() {
        let original = container(&[tiny_png(4, 3, 10)]);
        let dat = DatFile::from_bytes(original).unwrap();
        let entry = dat.entries[0];

        let mut oversized = tiny_png(4, 3, 10);
        oversized.extend(std::iter::repeat_n(0u8, entry.length));

        let error = dat.replace(&entry, &oversized).unwrap_err();
        assert!(matches!(error, DatError::TooLarge { .. }));
    }

    #[test]
    fn 尺寸不一致会被拒绝() {
        let original = container(&[tiny_png(4, 3, 10)]);
        let dat = DatFile::from_bytes(original).unwrap();
        let entry = dat.entries[0];

        let error = dat.replace(&entry, &tiny_png(5, 3, 10)).unwrap_err();
        assert!(matches!(error, DatError::SizeMismatch { .. }));
    }

    /// 拿 2025 的原版素材和 moeen 工具的成品对一下。
    /// 这个测试只在 Minagi 的素材目录在的时候有意义，所以平时跳过。
    #[test]
    #[ignore = "需要素材目录，手动运行"]
    fn 替换结果和现成成品逐字节一致() {
        // 素材放在仓库根目录的 2025/ 里（不进版本库），用相对路径免得带出本机目录。
        let root = std::path::PathBuf::from("../../2025");
        let pairs = [
            (
                "Hi提取/PSIconsHighRes.dat",
                "Hi提取/2429.png",
                "被替换后可以直接使用的文件/PSIconsHighRes.dat",
                (1532, 1032),
            ),
            (
                "Low提取/PSIconsLowRes.dat",
                "Low提取/2624.png",
                "被替换后可以直接使用的文件/PSIconsLowRes.dat",
                (766, 516),
            ),
        ];

        for (source, replacement, expected, (width, height)) in pairs {
            let dat = DatFile::read(&root.join(source)).unwrap();
            let entry = dat.find_by_size(width, height).unwrap();
            let new_png = std::fs::read(root.join(replacement)).unwrap();
            let rebuilt = dat.replace(entry, &new_png).unwrap();
            let wanted = std::fs::read(root.join(expected)).unwrap();

            assert!(rebuilt == wanted, "{source} 的替换结果和成品不一致");
        }
    }
}
