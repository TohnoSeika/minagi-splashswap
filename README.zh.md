# Minagi SplashSwap ✦

> [English](README.md) · [日本語](README.ja.md)

给 Adobe Photoshop 换一张自己喜欢的开屏图——简单、干净、又快。

一个 Windows 平台的 Adobe Photoshop 开屏图片更换工具，
支持把 Adobe Photoshop 的启动画面换成任意图片。  
基于 Tauri 2 + Rust 构建，轻量、优雅。
软件也不要求管理员权限和联网权限

Minagi SplashSwap 只支持 Adobe Photoshop 2020 至 2027 版本开屏图的替换，
不支持其他版本的 Adobe Photoshop，
也不支持 Adobe 旗下的其他软件。

---

## ✨ 特性

- 🖼️ **自定义开屏图** —— 用自己喜欢的图片替换 Photoshop 启动画面
- 🗂️ **High & Low 双分辨率** —— 一次处理 `PSIconsHighRes.dat` 和 `PSIconsLowRes.dat`
- 🧠 **自动处理图片** —— 自动检查尺寸并嵌入资源文件
- 📦 **安全导出** —— 生成结果文件夹包含原始 DAT 文件备份和换图后生成的新 DAT文件，并附三语使用教程
- 🖼️ **导出原始开屏图** —— 支持从原始资源DAT文件里导出原版启动图PNG文件
- 🌐 **多语言界面** —— 支持简体中文 · 繁體中文 · English · 日本語
- 🎨 **亮色与暗色主题** —— 可以切换界面外观
- 🚀 **性能** —— 体积小，启动快

---

## 📖 使用方法

| 步骤 | 说明 |
|:---|:---|
| 1️⃣ **选择版本** | 选择 Adobe Photoshop 和对应的 Photoshop 版本（2020–2027） |
| 2️⃣ **载入 DAT** | 拖入你从 Photoshop 安装目录的 `Resources` 文件夹中找到的 `PSIconsHighRes.dat` 和 `PSIconsLowRes.dat`文件 |
| 3️⃣ **载入图片** | 拖入准备好的替换图片 High / Low PNG |
| 4️⃣ **生成文件** | 点击「生成文件」，选择保存位置，工具会自动输出生成文件夹 |

> 🖼️ 支持在DAT载入界面导出原始启动开屏图PNG文件,方便你进行二次修改。

---

## 🖼️ 图片要求

需要准备 **2 张 PNG 图片**，分别对应 High 和 Low 两个槽位：

- **High 图片** —— 替换 `PSIconsHighRes.dat` 里的开屏图
- **Low 图片** —— 替换 `PSIconsLowRes.dat` 里的开屏图

两张图的尺寸由 Photoshop 版本决定，必须完全一致：

| Photoshop 版本 | High 图片 | Low 图片 |
|:---|:---|:---|
| 2025 – 2027 | 1532 × 1032 | 766 × 516 |
| 2020 – 2024 | 1500 × 1000 | 750 × 500 |

格式要求：

- 只接受 **PNG**
- 宽高必须和上表完全一致，不能大也不能小

---

## 📦 导出了什么

每次导出会生成一个以「软件名 + 版本号 + 导出时间」命名的文件夹，比如 `Photoshop_2025_20261209_220810` 就是 Photoshop 2025 在 2026 年 12 月 9 日 22:08:10 导出的结果。

文件夹里有：

- 📁 `in/` —— 替换前的原始 DAT 文件，留作备份
- 📁 `out/` —— 换好开屏图的新 DAT 文件
- 📄 `使用教程 (Tutorial) (チュートリアル).txt` —— 中文、英文、日文三种语言的使用说明

---

## 🎮 怎么用新的开屏图

1. 先关闭 Adobe Photoshop。
2. 把 `out/` 文件夹里的 `PSIconsHighRes.dat` 和 `PSIconsLowRes.dat` 复制到 Photoshop 安装目录的 `Resources` 文件夹，覆盖原来的同名文件。
3. 重新打开 Photoshop，就能看到新的开屏图了。

> 💡 想换回默认开屏图的话，把 `in/` 里的文件放回 `Resources` 就行。
虽然软件在生成时会自动备份两个原始资源文件DAT,但还是建议你在Resources文件夹新建一个文件夹自行备份两个原始资源文件DAT.

---

## 🖼 截图

<p align="center"><img src="Screenshots/CN/CN-1.png" alt="准备开始" width="836"></p>

<p align="center"><img src="Screenshots/CN/CN-2.png" alt="载入资源文件" width="836"></p>

<p align="center"><img src="Screenshots/CN/CN-3.png" alt="载入成品图片" width="836"></p>

---

## 📋 更新记录

### v1.0.0
- 🎉 初版发布
- 🖼️ 支持替换 Photoshop 2020–2027 的启动开屏图
- 🧠 自动检查尺寸并转换和嵌入
- 📦 导出时附带原始 DAT 备份和三语教程
- 🖼️ 支持导出原始开屏图
- 🌐 简中 / 繁中 / 英 / 日四语界面
- 🎨 亮色与暗色主题

---

## 🤖 AI 辅助声明

本项目的部分代码及界面设计借助 AI 辅助完成。

---

## 📜 许可证

MIT License，详见 [LICENSE](./LICENSE)。

---

> 本软件为免费软件，不会收取任何费用。  
> Developed by Tohno Seika
