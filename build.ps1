# ═══════════════════════════════════════════════════════
# Minagi SplashSwap —— 构建打包脚本
# 打包方法照 Minagi VTF Baker 来：NSIS 安装包 + 便携版 ZIP，统一收进 dist/。
# ═══════════════════════════════════════════════════════

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# ── Step 0: 读取版本号 ──
Write-Host "🌸 桃华的打包脚本启动啦~" -ForegroundColor Magenta
Write-Host ""

$AppDir = "$ScriptDir\app"
$TauriConfPath = "$AppDir\src-tauri\tauri.conf.json"
if (-not (Test-Path $TauriConfPath)) {
    Write-Host "❌ 找不到 tauri.conf.json" -ForegroundColor Red
    exit 1
}

$TauriConf = Get-Content $TauriConfPath -Raw | ConvertFrom-Json
$Version = $TauriConf.version
$ProductName = $TauriConf.productName
$ProductNameSafe = $ProductName -replace ' ', '_'

Write-Host "📦 产品：$ProductName" -ForegroundColor Cyan
Write-Host "🔖 版本：$Version" -ForegroundColor Cyan
Write-Host ""

# ── Step 1: 编译打包 ──
Write-Host "🔨 Step 1/3: 编译打包..." -ForegroundColor Yellow
Write-Host ""

# 依赖里的 panic 路径会带着编译机的用户名，打包时统一替换成 .，别把它带进 exe。
$remapFlags = "--remap-path-prefix=$env:USERPROFILE=. --remap-path-prefix=$ScriptDir=."
$env:RUSTFLAGS = if ($env:RUSTFLAGS) { "$env:RUSTFLAGS $remapFlags" } else { $remapFlags }

Push-Location $AppDir
try {
    npm run tauri build
    if ($LASTEXITCODE -ne 0) {
        throw "npm run tauri build 返回错误码 $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

# ── Step 2: 复制到 dist/ ──
Write-Host "📋 Step 2/3: 整理安装包到 dist/ ..." -ForegroundColor Yellow

$DistDir = "$ScriptDir\dist"
if (-not (Test-Path $DistDir)) {
    New-Item -ItemType Directory -Path $DistDir -Force | Out-Null
}

$BundleDir = "$AppDir\src-tauri\target\release\bundle"

# 查找 NSIS 安装包（按版本号过滤，避免旧版干扰）
$SourceInstaller = Get-ChildItem -Path "$BundleDir\nsis" -Filter "*${Version}*setup*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
if (-not $SourceInstaller) {
    Write-Host "❌ 找不到安装包，搜索中..." -ForegroundColor Red
    Get-ChildItem -Path "$AppDir\src-tauri\target" -Recurse -Filter "*setup*.exe" -ErrorAction SilentlyContinue | ForEach-Object {
        Write-Host "   找到: $($_.FullName)" -ForegroundColor Gray
    }
    exit 1
}

$TargetName = "${ProductNameSafe}_${Version}_Windows_x64_setup.exe"
Copy-Item -Path $SourceInstaller -Destination "$DistDir\$TargetName" -Force

# 便携版：把 release 里的单文件 exe 压成 ZIP（解压即用，仍需要系统 WebView2）
$PortableName = "${ProductNameSafe}_${Version}_Windows_x64_Portable.zip"
$ExeSource = "$AppDir\src-tauri\target\release\splashswap.exe"
if (-not (Test-Path $ExeSource)) {
    Write-Host "❌ 找不到便携版 exe：$ExeSource" -ForegroundColor Red
    exit 1
}

$tmpDir = "$DistDir\_zip_temp"
if (Test-Path $tmpDir) {
    Remove-Item -Recurse -Force $tmpDir
}
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null
Copy-Item -Path $ExeSource -Destination "$tmpDir\splashswap.exe" -Force
Compress-Archive -Path "$tmpDir\splashswap.exe" -DestinationPath "$DistDir\$PortableName" -Force
Remove-Item -Recurse -Force $tmpDir

$InstallerSize = [math]::Round((Get-Item "$DistDir\$TargetName").Length / 1MB, 2)
$PortableSize = [math]::Round((Get-Item "$DistDir\$PortableName").Length / 1MB, 2)

# ── Step 3: 打印结果 ──
Write-Host "✨ Step 3/3: 打包完成！" -ForegroundColor Magenta
Write-Host ""
Write-Host "  📁 安装包: $DistDir\$TargetName" -ForegroundColor White
Write-Host "  📏 大小:    $InstallerSize MB" -ForegroundColor White
Write-Host "  🗜️ 便携版: $DistDir\$PortableName" -ForegroundColor White
Write-Host "  📏 大小:    $PortableSize MB" -ForegroundColor White
Write-Host "  🔖 版本:    $Version" -ForegroundColor White
Write-Host ""
Write-Host "🌸 桃华的报告：打包完成~" -ForegroundColor Magenta
