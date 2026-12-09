# Minagi SplashSwap ✦

> [中文](README.zh.md) · [日本語](README.ja.md)

Give Adobe Photoshop a splash screen of your own — simple, clean, fast.

A Windows desktop tool that replaces the Photoshop startup image with any picture you like.  
It reads `PSIconsHighRes.dat` / `PSIconsLowRes.dat`, prepares your PNG so it fits the slot, and writes a ready-to-use DAT pair.  
Built with Tauri 2 + Rust — lightweight and elegant.

Minagi SplashSwap only supports replacing the splash screen in Adobe Photoshop 2020 through 2027. Other Photoshop versions and other Adobe applications are not supported yet.

---

## ✨ Features

- 🖼️ **Custom splash screen** — replace the Photoshop startup image with your own picture
- 🗂️ **High & Low resolution** — handles both `PSIconsHighRes.dat` and `PSIconsLowRes.dat` in one pass
- 🧠 **Automatic preparation** — checks the size, converts true color to indexed PNG, and steps the palette down from 256 colors until it fits the slot
- 📦 **Safe export** — writes a folder with original DAT backups in `in/`, new DAT files in `out/`, and a three-language tutorial
- 🖼️ **Export the original splash** — pull the stock startup image out of the DAT files
- 🌐 **Multi-language UI** — 简体中文 · 繁體中文 · English · 日本語
- 🎨 **Light & dark themes** — switch the interface appearance
- 🚀 **Performance** — compact and quick to start

---

## 📖 Usage

| Step | Description |
|:---|:---|
| 1️⃣ **Choose the version** | Pick Adobe Photoshop and your Photoshop version (2020–2027) |
| 2️⃣ **Load the DAT files** | Drop or select `PSIconsHighRes.dat` and `PSIconsLowRes.dat` from the Photoshop `Resources` folder |
| 3️⃣ **Load your images** | Drop a prepared PNG for High and Low; the tool validates the size and shows how much of the slot is used |
| 4️⃣ **Generate files** | Click "Generate files", choose where to save, and the tool writes the folder for you |

> 🖼️ You can also click **Export original splash** to save the stock startup image from the DAT files.

---

## 🖼️ Image Requirements

You need **two PNG images** — one for High and one for Low:

- **High image** — replaces the splash inside `PSIconsHighRes.dat`
- **Low image** — replaces the splash inside `PSIconsLowRes.dat`

Their sizes depend on your Photoshop version and must match exactly:

| Photoshop version | High image | Low image |
|:---|:---|:---|
| 2025 – 2027 | 1532 × 1032 | 766 × 516 |
| 2020 – 2024 | 1500 × 1000 | 750 × 500 |

Format requirements:

- **PNG only**
- Width and height must match the table exactly — no larger, no smaller

---

## 📦 What Gets Exported

Each export creates a folder named after the software, version, and export time — for example, `Photoshop_2025_20261209_220810` is a Photoshop 2025 export made on 2026-12-09 at 22:08:10.

Inside the folder:

- 📁 `in/` — the original DAT files, kept as a backup
- 📁 `out/` — the new DAT files with your splash image
- 📄 `使用教程 (Tutorial) (チュートリアル).txt` — install instructions in Chinese, English, and Japanese

---

## 🎮 How to Install the New Splash

1. Close Adobe Photoshop.
2. Copy `PSIconsHighRes.dat` and `PSIconsLowRes.dat` from the `out/` folder into the `Resources` folder inside the Photoshop installation directory, overwriting the existing files.
3. Reopen Photoshop — the new splash screen appears.

> 💡 To go back to the default splash, copy the files from `in/` back into `Resources`.

---

## 🖼 Screenshots

<!-- Screenshots coming soon: put them in the screenshots/ folder -->

---

## 📋 Changelog

### v1.0.0
- 🎉 Initial release
- 🖼️ Replace the Photoshop startup splash for versions 2020–2027
- 🧠 Automatic size check, indexed-color conversion, and palette stepping
- 📦 Export with original DAT backups and a three-language tutorial
- 🖼️ Export the original splash image
- 🌐 Simplified Chinese / Traditional Chinese / English / Japanese UI
- 🎨 Light and dark themes

---

## 🤖 AI Assistance

Part of this project's code and UI design was created with AI assistance.

---

## 📜 License

MIT License. See [LICENSE](./LICENSE) for details.

---

> This software is free and will never charge any fees.  
> Developed by Tohno Seika
