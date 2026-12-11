# Minagi SplashSwap ✦

> [中文](README.zh.md) · [日本語](README.ja.md)

Give Adobe Photoshop a splash screen of your own — simple, clean, fast.

A Windows tool for changing the Adobe Photoshop splash image — replace the startup screen with any picture you like.  
Built with Tauri 2 + Rust — lightweight and elegant.
It also does not require administrator privileges or network access.

Minagi SplashSwap only supports replacing the splash screen in Adobe Photoshop 2020 through 2027.
Other Photoshop versions are not supported, and neither are other Adobe applications.

---

## ✨ Features

- 🖼️ **Custom splash screen** — replace the Photoshop startup image with your own picture
- 🗂️ **High & Low resolution** — handles both `PSIconsHighRes.dat` and `PSIconsLowRes.dat` in one pass
- 🧠 **Automatic preparation** — checks the size automatically and embeds the image into the resource file
- 📦 **Safe export** — the generated folder contains the original DAT backups, the new DAT files, and a three-language tutorial
- 🖼️ **Export the original splash** — export the stock startup PNG from the original resource DAT files
- 🌐 **Multi-language UI** — 简体中文 · 繁體中文 · English · 日本語
- 🎨 **Light & dark themes** — switch the interface appearance
- 🚀 **Performance** — compact and quick to start

---

## 📖 Usage

| Step | Description |
|:---|:---|
| 1️⃣ **Choose the version** | Pick Adobe Photoshop and your Photoshop version (2020–2027) |
| 2️⃣ **Load the DAT files** | Drop the `PSIconsHighRes.dat` and `PSIconsLowRes.dat` files from the `Resources` folder inside your Photoshop installation directory |
| 3️⃣ **Load your images** | Drop the prepared High / Low PNG images |
| 4️⃣ **Generate files** | Click "Generate files", choose where to save, and the tool writes the folder for you |

> 🖼️ You can also export the stock startup splash as a PNG from the DAT loading screen, which makes it easy to edit further.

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
> The tool backs up both original DAT files automatically when generating, but it is still a good idea to create a folder inside `Resources` and keep your own copy of the two original DAT files.

---

## 🖼 Screenshots

<p align="center"><img src="Screenshots/EN/EN-1.png" alt="Get started" width="836"></p>

<p align="center"><img src="Screenshots/EN/EN-2.png" alt="Load resource files" width="836"></p>

<p align="center"><img src="Screenshots/EN/EN-3.png" alt="Load finished images" width="836"></p>

---

## 📋 Changelog

### v1.0.0
- 🎉 Initial release
- 🖼️ Replace the Photoshop startup splash for versions 2020–2027
- 🧠 Automatic size check, conversion, and embedding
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
