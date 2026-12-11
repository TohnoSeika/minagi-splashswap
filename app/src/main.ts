// 这个文件是桃华帮 Minagi 写的。
// 三扇窗：选软件版本、选两个 dat、导入两张准备好的成品图。

import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";

// 窗口默认是藏着创建的；万一初始化中途出错，5 秒后也让它露头，别让人以为程序没启动。
const revealFallback = setTimeout(() => {
  try {
    getCurrentWindow()
      .show()
      .catch(() => {});
  } catch {
    // 浏览器里预览时没有 Tauri 窗口，忽略就好。
  }
}, 5000);

type Target = { width: number; height: number; entry: number };
type Version = { high: Target; low: Target };
type AppConfig = {
  label: string;
  /** 资源位置的提示文案 key，按分类各不相同；留空就不显示。 */
  resourcesHintKey: string;
  versions: Record<string, Version>;
};

const APPS: Record<string, AppConfig> = {
  photoshop: {
    label: "Adobe Photoshop",
    resourcesHintKey: "resources.photoshop",
    versions: {
      "2027": {
        high: { width: 1532, height: 1032, entry: 1154 },
        low: { width: 766, height: 516, entry: 1271 },
      },
      "2026": {
        high: { width: 1532, height: 1032, entry: 1138 },
        low: { width: 766, height: 516, entry: 1253 },
      },
      "2025": {
        high: { width: 1532, height: 1032, entry: 2429 },
        low: { width: 766, height: 516, entry: 2624 },
      },
      "2024": {
        high: { width: 1500, height: 1000, entry: 2322 },
        low: { width: 750, height: 500, entry: 2509 },
      },
      "2023": {
        high: { width: 1500, height: 1000, entry: 2432 },
        low: { width: 750, height: 500, entry: 2623 },
      },
      "2022": {
        high: { width: 1500, height: 1000, entry: 2398 },
        low: { width: 750, height: 500, entry: 2589 },
      },
      "2021": {
        high: { width: 1500, height: 1000, entry: 1921 },
        low: { width: 750, height: 500, entry: 2114 },
      },
      "2020": {
        high: { width: 1500, height: 1000, entry: 1903 },
        low: { width: 750, height: 500, entry: 2095 },
      },
    },
  },
};

/* ---------- 界面语言 ---------- */

type Language = "zh-CN" | "zh-TW" | "en" | "ja";

const LANGUAGES: Language[] = ["zh-CN", "zh-TW", "en", "ja"];
const LANGUAGE_KEY = "splashswap.language";

const MESSAGES: Record<Language, Record<string, string>> = {
  "zh-CN": {
    "start.title": "准备开始",
    "start.software": "软件",
    "start.version": "版本",
    "common.next": "下一步",
    "common.prev": "上一步",
    "common.browse": "浏览",
    "common.clear": "清空",
    "dat.title": "载入资源文件",
    "dat.placeholder": "拖入或选择 .dat 文件",
    "images.title": "载入成品图片",
    "images.high": "High 图片",
    "images.low": "Low 图片",
    "images.placeholder": "拖入或选择准备好的 PNG",
    "images.generate": "生成文件",
    "settings.title": "设置",
    "settings.back": "返回",
    "settings.open": "设置",
    "settings.minimize": "最小化",
    "settings.close": "关闭",
    "settings.language": "界面语言",
    "settings.languageHint": "切换后立即生效，下次打开也会记住。",
    "settings.theme": "外观",
    "settings.themeHint": "选择界面亮色或暗色。",
    "settings.themeLight": "亮色",
    "settings.themeDark": "暗色",
    "about.name": "Minagi SplashSwap",
    "about.developer": "Developed by",
    "about.line2": "im minagi, im everywhere",
    "about.note": "本软件为免费软件，不会收取任何费用",
    "state.checking": "正在检查…",
    "state.datLoaded": "图片 #{entry} · 尺寸 {width}×{height}",
    "state.preparing": "正在准备…",
    "state.exported": "新的 DAT 文件已保存在\n{folder}\n（High {high} / Low {low}）",
    "state.needDat": "需要 .dat 文件",
    "state.needPng": "需要 .png 文件",
    "image.loaded": "{width}×{height} · {bytes}",
    "resources.photoshop": "资源文件位于 Photoshop 安装文件夹的 Resources 文件夹内",
    "dat.exportStock": "导出原始开屏图",
    "state.stockExported": "原始开屏图已保存到\n{folder}",
  },
  "zh-TW": {
    "start.title": "準備開始",
    "start.software": "軟體",
    "start.version": "版本",
    "common.next": "下一步",
    "common.prev": "上一步",
    "common.browse": "瀏覽",
    "common.clear": "清空",
    "dat.title": "載入資源檔案",
    "dat.placeholder": "拖入或選擇 .dat 檔案",
    "images.title": "載入成品圖片",
    "images.high": "High 圖片",
    "images.low": "Low 圖片",
    "images.placeholder": "拖入或選擇準備好的 PNG",
    "images.generate": "生成檔案",
    "settings.title": "設定",
    "settings.back": "返回",
    "settings.open": "設定",
    "settings.minimize": "最小化",
    "settings.close": "關閉",
    "settings.language": "介面語言",
    "settings.languageHint": "切換後立即生效，下次開啟也會記住。",
    "settings.theme": "外觀",
    "settings.themeHint": "選擇介面亮色或暗色。",
    "settings.themeLight": "亮色",
    "settings.themeDark": "暗色",
    "about.name": "Minagi SplashSwap",
    "about.developer": "Developed by",
    "about.line2": "im minagi, im everywhere",
    "about.note": "本軟體為免費軟體，不會收取任何費用",
    "state.checking": "正在檢查…",
    "state.datLoaded": "圖片 #{entry} · 尺寸 {width}×{height}",
    "state.preparing": "正在準備…",
    "state.exported": "新的 DAT 檔案已儲存在\n{folder}\n（High {high} / Low {low}）",
    "state.needDat": "需要 .dat 檔案",
    "state.needPng": "需要 .png 檔案",
    "image.loaded": "{width}×{height} · {bytes}",
    "resources.photoshop": "資源檔案位於 Photoshop 安裝資料夾的 Resources 資料夾內",
    "dat.exportStock": "匯出原始開屏圖",
    "state.stockExported": "原始開屏圖已儲存到\n{folder}",
  },
  en: {
    "start.title": "Get started",
    "start.software": "Software",
    "start.version": "Version",
    "common.next": "Next",
    "common.prev": "Back",
    "common.browse": "Browse",
    "common.clear": "Clear",
    "dat.title": "Load resource files",
    "dat.placeholder": "Drop or choose a .dat file",
    "images.title": "Load finished images",
    "images.high": "High image",
    "images.low": "Low image",
    "images.placeholder": "Drop or choose a prepared PNG",
    "images.generate": "Generate files",
    "settings.title": "Settings",
    "settings.back": "Back",
    "settings.open": "Settings",
    "settings.minimize": "Minimize",
    "settings.close": "Close",
    "settings.language": "Interface language",
    "settings.languageHint": "Takes effect immediately and will be remembered next time.",
    "settings.theme": "Appearance",
    "settings.themeHint": "Choose a light or dark interface.",
    "settings.themeLight": "Light",
    "settings.themeDark": "Dark",
    "about.name": "Minagi SplashSwap",
    "about.developer": "Developed by",
    "about.line2": "im minagi, im everywhere",
    "about.note": "This software is free and will never charge any fees",
    "state.checking": "Checking…",
    "state.datLoaded": "Image #{entry} · Size {width}×{height}",
    "state.preparing": "Preparing…",
    "state.exported": "New DAT files saved to\n{folder}\n(High {high} / Low {low})",
    "state.needDat": "A .dat file is required",
    "state.needPng": "A .png file is required",
    "image.loaded": "{width}×{height} · {bytes}",
    "resources.photoshop":
      "Resource files are in the Resources folder of the Photoshop installation directory",
    "dat.exportStock": "Export original splash",
    "state.stockExported": "Original splash images saved to\n{folder}",
  },
  ja: {
    "start.title": "はじめに",
    "start.software": "ソフトウェア",
    "start.version": "バージョン",
    "common.next": "次へ",
    "common.prev": "戻る",
    "common.browse": "参照",
    "common.clear": "クリア",
    "dat.title": "リソースファイルを読み込む",
    "dat.placeholder": ".dat ファイルをドロップまたは選択",
    "images.title": "完成画像を読み込む",
    "images.high": "High 画像",
    "images.low": "Low 画像",
    "images.placeholder": "準備した PNG をドロップまたは選択",
    "images.generate": "ファイルを生成",
    "settings.title": "設定",
    "settings.back": "戻る",
    "settings.open": "設定",
    "settings.minimize": "最小化",
    "settings.close": "閉じる",
    "settings.language": "表示言語",
    "settings.languageHint": "変更はすぐに反映され、次回起動時も記憶されます。",
    "settings.theme": "外観",
    "settings.themeHint": "ライトまたはダークの外観を選択します。",
    "settings.themeLight": "ライト",
    "settings.themeDark": "ダーク",
    "about.name": "Minagi SplashSwap",
    "about.developer": "Developed by",
    "about.line2": "im minagi, im everywhere",
    "about.note": "このソフトウェアは無料です。料金を請求することは一切ありません",
    "state.checking": "確認中…",
    "state.datLoaded": "画像 #{entry} · サイズ {width}×{height}",
    "state.preparing": "準備中…",
    "state.exported": "新しい DAT ファイルを保存しました\n{folder}\n（High {high} / Low {low}）",
    "state.needDat": ".dat ファイルが必要です",
    "state.needPng": ".png ファイルが必要です",
    "image.loaded": "{width}×{height} · {bytes}",
    "resources.photoshop":
      "リソースファイルは Photoshop のインストールフォルダー内の Resources にあります",
    "dat.exportStock": "元のスプラッシュを書き出す",
    "state.stockExported": "元のスプラッシュ画像を保存しました\n{folder}",
  },
};

function detectLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY) as Language | null;
    if (saved && LANGUAGES.includes(saved)) {
      return saved;
    }
  } catch {
    // 读不到就用默认。
  }

  // WebView 报的系统语言不太可靠，首次打开先给简体。
  return "zh-CN";
}

let language: Language = detectLanguage();

function t(key: string, params?: Record<string, string | number>): string {
  const template = MESSAGES[language][key] ?? MESSAGES["zh-CN"][key] ?? key;
  if (!params) return template;

  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] === undefined ? `{${name}}` : String(params[name]),
  );
}

type Slot = "high" | "low";

type DatInfo = {
  path: string;
  entryIndex: number;
  width: number;
  height: number;
  slotBytes: number;
  limitBytes: number;
};

type ImageInfo = {
  path: string;
  width: number;
  height: number;
  bytes: number;
  limitBytes: number;
  colors: number;
  converted: boolean;
  preview: string;
};

type ExportInfo = {
  folderPath: string;
  highBytes: number;
  lowBytes: number;
};

type StockInfo = {
  folderPath: string;
  highBytes: number;
  lowBytes: number;
};

type Persisted = {
  highPath: string;
  lowPath: string;
  highImagePath: string;
  lowImagePath: string;
};

type SelectionStore = {
  last: { app: string; version: string };
  entries: Record<string, Persisted>;
};

const STORAGE_KEY = "splashswap.selection.v2";
const LEGACY_KEY = "splashswap.selection";

const state = {
  app: "photoshop",
  version: "2025",
  high: null as DatInfo | null,
  low: null as DatInfo | null,
  highImage: null as ImageInfo | null,
  lowImage: null as ImageInfo | null,
  busy: false,
};

function must<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`找不到 ${selector}`);
  }
  return element;
}

const views = document.querySelectorAll<HTMLElement>(".view");
const appSelect = must<HTMLSelectElement>("#app-select");
const versionSelect = must<HTMLSelectElement>("#version-select");
const toFilesButton = must<HTMLButtonElement>("#to-files");
const backToStart = must<HTMLButtonElement>("#back-to-start");
const highPathInput = must<HTMLInputElement>("#high-path");
const lowPathInput = must<HTMLInputElement>("#low-path");
const highStatus = must<HTMLElement>("#high-status");
const lowStatus = must<HTMLElement>("#low-status");
const highDatHint = must<HTMLElement>("#high-dat-hint");
const lowDatHint = must<HTMLElement>("#low-dat-hint");
const resourcesHintElement = must<HTMLElement>("#resources-hint");
const exportStockButton = must<HTMLButtonElement>("#export-stock");
const stockStatus = must<HTMLElement>("#stock-status");
const clearDatsButton = must<HTMLButtonElement>("#clear-dats");
const toImagesButton = must<HTMLButtonElement>("#to-images");
const backToFiles = must<HTMLButtonElement>("#back-to-files");
const clearImagesButton = must<HTMLButtonElement>("#clear-images");
const highImagePathInput = must<HTMLInputElement>("#high-image-path");
const lowImagePathInput = must<HTMLInputElement>("#low-image-path");
const highImageStatus = must<HTMLElement>("#high-image-status");
const lowImageStatus = must<HTMLElement>("#low-image-status");
const highImageHint = must<HTMLElement>("#high-image-hint");
const lowImageHint = must<HTMLElement>("#low-image-hint");
const highImagePreview = must<HTMLElement>("#high-image-preview");
const lowImagePreview = must<HTMLElement>("#low-image-preview");
const applyButton = must<HTMLButtonElement>("#apply");
const applyStatus = must<HTMLElement>("#apply-status");
const openSettings = must<HTMLButtonElement>("#open-settings");
const backFromSettings = must<HTMLButtonElement>("#back-from-settings");
const languageSelect = must<HTMLSelectElement>("#language-select");
const themeButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]")];

/* ---------- 小工具 ---------- */

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

let currentView = "start";
let settingsReturnView = "start";

function show(name: string) {
  currentView = name;
  views.forEach((view) => {
    view.hidden = view.dataset.view !== name;
  });
  openSettings.classList.toggle("is-active", name === "settings");
}

function targetOf(slot: Slot): Target {
  return APPS[state.app].versions[state.version][slot];
}

function shortAppName(): string {
  return APPS[state.app].label.replace("Adobe ", "");
}

/** 20261208_220810 这样的时间戳，给导出的文件夹用。 */
function folderTimestamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");

  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "_",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
}

function updateTargetHints() {
  const high = targetOf("high");
  const low = targetOf("low");
  const text = (target: Target) => `${target.width} × ${target.height}`;

  highDatHint.textContent = text(high);
  lowDatHint.textContent = text(low);
  highImageHint.textContent = text(high);
  lowImageHint.textContent = text(low);

  const hintKey = APPS[state.app].resourcesHintKey;
  const resourcesHint = hintKey ? t(hintKey) : "";
  resourcesHintElement.textContent = resourcesHint;
  resourcesHintElement.hidden = !resourcesHint;
}

function datStatusText(info: DatInfo): string {
  return t("state.datLoaded", {
    entry: info.entryIndex,
    width: info.width,
    height: info.height,
  });
}

function imageStatusText(info: ImageInfo): string {
  return t("image.loaded", {
    width: info.width,
    height: info.height,
    bytes: formatBytes(info.bytes),
  });
}

function refreshStatusTexts() {
  if (state.high) setStatus("high", datStatusText(state.high), "ok");
  if (state.low) setStatus("low", datStatusText(state.low), "ok");
  if (state.highImage) setImageStatus("high", imageStatusText(state.highImage), "ok");
  if (state.lowImage) setImageStatus("low", imageStatusText(state.lowImage), "ok");
}

function applyLanguage() {
  document.documentElement.lang = language;

  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n ?? "");
  });

  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((element) => {
    const text = t(element.dataset.i18nTitle ?? "");
    element.title = text;
    element.setAttribute("aria-label", text);
  });

  document.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = t(element.dataset.i18nPlaceholder ?? "");
  });

  updateTargetHints();
  refreshStatusTexts();
  languageSelect.value = language;
}

/* ---------- 亮色 / 暗色 ---------- */

type Theme = "light" | "dark";

const THEME_KEY = "splashswap.theme";

function detectTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // 读不到就用亮色。
  }
  return "light";
}

let theme: Theme = detectTheme();

function applyTheme(value: Theme) {
  theme = value;
  document.documentElement.dataset.theme = value;
  themeButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === value));
  });
}

/** 窗口藏着创建，主题和界面都就绪后再亮出来，启动时才不会闪一下亮色。 */
async function revealWindow() {
  clearTimeout(revealFallback);
  if (!("__TAURI_INTERNALS__" in window)) return;

  const appWindow = getCurrentWindow();
  const background = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();

  try {
    await appWindow.setBackgroundColor(background);
  } catch {
    // 设不了底色也继续，至少先把窗口显示出来。
  }

  await appWindow.show().catch(() => {});
}

function selectionKey(app = state.app, version = state.version): string {
  return `${app}:${version}`;
}

function emptySelection(): Persisted {
  return { highPath: "", lowPath: "", highImagePath: "", lowImagePath: "" };
}

function readStore(): SelectionStore {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (parsed?.last?.app && parsed?.entries) {
      return parsed as SelectionStore;
    }
  } catch {
    // 存坏了就当没存过。
  }

  return { last: { app: "photoshop", version: "2025" }, entries: {} };
}

function writeStore(store: SelectionStore) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function applySelection(selection: Persisted | undefined) {
  const data = selection ?? emptySelection();

  highPathInput.value = data.highPath;
  lowPathInput.value = data.lowPath;
  highImagePathInput.value = data.highImagePath;
  lowImagePathInput.value = data.lowImagePath;

  updateClearButtons();
}

/** 「清空」只在真的有东西可清的时候才亮起来。 */
function updateClearButtons() {
  clearDatsButton.disabled = !(highPathInput.value || lowPathInput.value);
  clearImagesButton.disabled = !(highImagePathInput.value || lowImagePathInput.value);
}

function saveSelection() {
  const store = readStore();

  store.entries[selectionKey()] = {
    highPath: highPathInput.value,
    lowPath: lowPathInput.value,
    highImagePath: highImagePathInput.value,
    lowImagePath: lowImagePathInput.value,
  };
  store.last = { app: state.app, version: state.version };

  writeStore(store);
}

function migrateLegacySelection(store: SelectionStore) {
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "null") as
      | (Partial<Persisted> & { app?: string; version?: string })
      | null;
    if (!legacy) return;

    const app = legacy.app && APPS[legacy.app] ? legacy.app : "photoshop";
    const version =
      legacy.version && APPS[app]?.versions[legacy.version]
        ? legacy.version
        : "2025";

    store.entries[`${app}:${version}`] = {
      highPath: legacy.highPath ?? "",
      lowPath: legacy.lowPath ?? "",
      highImagePath: legacy.highImagePath ?? "",
      lowImagePath: legacy.lowImagePath ?? "",
    };
    store.last = { app, version };

    writeStore(store);
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // 旧的存储格式坏了就不管它。
  }
}

function loadSelection() {
  const store = readStore();

  if (Object.keys(store.entries).length === 0) {
    migrateLegacySelection(store);
  }

  const { app, version } = store.last;
  if (APPS[app]?.versions[version]) {
    state.app = app;
    state.version = version;
  }

  applySelection(store.entries[selectionKey()]);
  appSelect.value = state.app;
  versionSelect.value = state.version;
}

/* ---------- dat 文件窗口 ---------- */

function setStatus(slot: Slot, text: string, kind: "ok" | "error" | "muted") {
  const element = slot === "high" ? highStatus : lowStatus;
  element.textContent = text;
  element.className = `dat-status ${kind}`;
}

function slotUsable(slot: Slot): boolean {
  const info = slot === "high" ? state.high : state.low;
  return !!info;
}

function updateImagesButton() {
  toImagesButton.disabled = !(slotUsable("high") && slotUsable("low"));
}

/* ---------- 导出原始开屏图 ---------- */

let stockBusy = false;

function updateStockButton() {
  exportStockButton.disabled = stockBusy || !(state.high && state.low);
}

function setStockStatus(text: string, kind: "ok" | "error" | "muted") {
  stockStatus.textContent = text;
  stockStatus.className = `status stock-status ${kind}`;
}

async function exportStockPngs() {
  if (!state.high || !state.low) return;

  stockBusy = true;
  updateStockButton();
  setStockStatus(t("state.preparing"), "muted");

  try {
    const outputDir = await invoke<string | null>("pick_output_folder");
    if (!outputDir) {
      setStockStatus("", "muted");
      return;
    }

    const folderName = `${shortAppName()}_${state.version}_${folderTimestamp()}`;

    const info = await invoke<StockInfo>("export_stock_pngs", {
      request: {
        high: {
          dat: state.high.path,
          width: targetOf("high").width,
          height: targetOf("high").height,
          entry: targetOf("high").entry,
        },
        low: {
          dat: state.low.path,
          width: targetOf("low").width,
          height: targetOf("low").height,
          entry: targetOf("low").entry,
        },
      },
      outputDir,
      folderName,
    });

    setStockStatus(t("state.stockExported", { folder: info.folderPath }), "ok");
  } catch (error) {
    setStockStatus(String(error), "error");
  } finally {
    stockBusy = false;
    updateStockButton();
  }
}

async function inspectSlot(slot: Slot, path: string) {
  const target = targetOf(slot);
  setStatus(slot, t("state.checking"), "muted");

  try {
    const info = await invoke<DatInfo>("inspect_dat", {
      path,
      width: target.width,
      height: target.height,
      entryIndex: target.entry,
    });

    if (slot === "high") state.high = info;
    else state.low = info;

    setStatus(slot, datStatusText(info), "ok");
  } catch (error) {
    if (slot === "high") state.high = null;
    else state.low = null;
    setStatus(slot, String(error), "error");
  }

  updateImagesButton();
  updateStockButton();
}

async function pickDat(slot: Slot) {
  const path = await invoke<string | null>("pick_dat");
  if (!path) return;

  if (!path.toLowerCase().endsWith(".dat")) {
    setStatus(slot, "需要 .dat 文件", "error");
    return;
  }

  const input = slot === "high" ? highPathInput : lowPathInput;
  input.value = path;
  updateClearButtons();
  saveSelection();
  await inspectSlot(slot, path);
}

function enterFiles() {
  show("files");
  updateTargetHints();

  if (highPathInput.value) inspectSlot("high", highPathInput.value);
  else setStatus("high", "", "muted");

  if (lowPathInput.value) inspectSlot("low", lowPathInput.value);
  else setStatus("low", "", "muted");

  updateStockButton();
}

/** 只清资源路径，已经选好的成品图片留着，换好 dat 还能接着用。 */
function clearDats() {
  highPathInput.value = "";
  lowPathInput.value = "";
  state.high = null;
  state.low = null;

  setStatus("high", "", "muted");
  setStatus("low", "", "muted");
  setStockStatus("", "muted");

  saveSelection();
  updateClearButtons();
  updateImagesButton();
  updateStockButton();
}

/* ---------- 成品图片窗口 ---------- */

function setImageStatus(slot: Slot, text: string, kind: "ok" | "error" | "muted") {
  const element = slot === "high" ? highImageStatus : lowImageStatus;
  element.textContent = text;
  element.className = `dat-status ${kind}`;
}

function imagePathInput(slot: Slot): HTMLInputElement {
  return slot === "high" ? highImagePathInput : lowImagePathInput;
}

function imagePreviewBox(slot: Slot): HTMLElement {
  return slot === "high" ? highImagePreview : lowImagePreview;
}

/** 预览卡里放后端带回来的小图；没有就退回占位提示。 */
function showImagePreview(slot: Slot, source: string) {
  const box = imagePreviewBox(slot);
  const image = box.querySelector("img");
  if (!image) return;

  if (source) {
    image.src = source;
    box.classList.add("has-image");
  } else {
    image.removeAttribute("src");
    box.classList.remove("has-image");
  }
}

async function inspectImage(slot: Slot, path: string) {
  const dat = slot === "high" ? state.high : state.low;
  if (!dat) return;

  const target = targetOf(slot);
  setImageStatus(slot, t("state.checking"), "muted");

  try {
    const info = await invoke<ImageInfo>("inspect_image", {
      path,
      width: target.width,
      height: target.height,
      maxBytes: dat.limitBytes,
    });

    if (slot === "high") state.highImage = info;
    else state.lowImage = info;

    showImagePreview(slot, info.preview);

    setImageStatus(slot, imageStatusText(info), "ok");
  } catch (error) {
    if (slot === "high") state.highImage = null;
    else state.lowImage = null;
    showImagePreview(slot, "");
    setImageStatus(slot, String(error), "error");
  }

  updateApplyButton();
}

async function pickImage(slot: Slot) {
  const path = await invoke<string | null>("pick_image");
  if (!path) return;

  const input = imagePathInput(slot);
  input.value = path;
  updateClearButtons();
  saveSelection();
  await inspectImage(slot, path);
}

function enterImages() {
  if (!slotUsable("high") || !slotUsable("low")) return;

  updateTargetHints();
  show("images");
  setApplyStatus("", "muted");

  // 先清掉上一次的检查结果，等这次重新验过再放开按钮。
  state.highImage = null;
  state.lowImage = null;
  updateApplyButton();

  if (highImagePathInput.value) inspectImage("high", highImagePathInput.value);
  else {
    setImageStatus("high", "", "muted");
    showImagePreview("high", "");
  }

  if (lowImagePathInput.value) inspectImage("low", lowImagePathInput.value);
  else {
    setImageStatus("low", "", "muted");
    showImagePreview("low", "");
  }
}

function updateApplyButton() {
  applyButton.disabled = state.busy || !state.highImage || !state.lowImage;
}

/** 清空图片不动 dat；dat 还在，重新挑图片就能继续。 */
function clearImages() {
  highImagePathInput.value = "";
  lowImagePathInput.value = "";
  state.highImage = null;
  state.lowImage = null;

  showImagePreview("high", "");
  showImagePreview("low", "");
  setImageStatus("high", "", "muted");
  setImageStatus("low", "", "muted");
  setApplyStatus("", "muted");

  saveSelection();
  updateClearButtons();
  updateApplyButton();
}

/* ---------- 导出副本 ---------- */

function setApplyStatus(text: string, kind: "ok" | "error" | "muted") {
  applyStatus.textContent = text;
  applyStatus.className = `status apply-status ${kind}`;
}

async function exportDats() {
  if (!state.high || !state.low || !state.highImage || !state.lowImage) return;

  state.busy = true;
  updateApplyButton();
  setApplyStatus(t("state.preparing"), "muted");

  try {
    const outputDir = await invoke<string | null>("pick_output_folder");
    if (!outputDir) {
      setApplyStatus("", "muted");
      return;
    }

    const folderName = `${shortAppName()}_${state.version}_${folderTimestamp()}`;

    const info = await invoke<ExportInfo>("export_dats", {
      request: {
        high: {
          dat: state.high.path,
          image: state.highImage.path,
          width: targetOf("high").width,
          height: targetOf("high").height,
          entry: targetOf("high").entry,
        },
        low: {
          dat: state.low.path,
          image: state.lowImage.path,
          width: targetOf("low").width,
          height: targetOf("low").height,
          entry: targetOf("low").entry,
        },
      },
      outputDir,
      folderName,
    });

    setApplyStatus(
      t("state.exported", {
        folder: info.folderPath,
        high: formatBytes(info.highBytes),
        low: formatBytes(info.lowBytes),
      }),
      "ok",
    );
  } catch (error) {
    setApplyStatus(String(error), "error");
  } finally {
    state.busy = false;
    updateApplyButton();
  }
}

/* ---------- 拖入文件 ---------- */

type DropTarget = { row: HTMLElement; kind: "dat" | "image"; slot: Slot };

const dropTargets: DropTarget[] = [
  { row: highPathInput.parentElement as HTMLElement, kind: "dat", slot: "high" },
  { row: lowPathInput.parentElement as HTMLElement, kind: "dat", slot: "low" },
  { row: highImagePathInput.parentElement as HTMLElement, kind: "image", slot: "high" },
  { row: lowImagePathInput.parentElement as HTMLElement, kind: "image", slot: "low" },
];

let highlightedRow: HTMLElement | null = null;

function dropTargetAt(x: number, y: number): DropTarget | null {
  const element = document.elementFromPoint(x, y);
  if (!element) return null;

  return dropTargets.find((target) => target.row.contains(element)) ?? null;
}

function highlightDropTarget(target: DropTarget | null) {
  const row = target?.row ?? null;
  if (row === highlightedRow) return;

  highlightedRow?.classList.remove("drop-target");
  highlightedRow = row;
  highlightedRow?.classList.add("drop-target");
}

async function acceptDrop(target: DropTarget, path: string) {
  if (target.kind === "dat") {
    if (!path.toLowerCase().endsWith(".dat")) {
      setStatus(target.slot, t("state.needDat"), "error");
      return;
    }

    const input = target.slot === "high" ? highPathInput : lowPathInput;
    input.value = path;
    updateClearButtons();
    saveSelection();
    await inspectSlot(target.slot, path);
    return;
  }

  if (!path.toLowerCase().endsWith(".png")) {
    setImageStatus(target.slot, t("state.needPng"), "error");
    return;
  }

  const input = imagePathInput(target.slot);
  input.value = path;
  updateClearButtons();
  saveSelection();
  await inspectImage(target.slot, path);
}

function bindFileDrop() {
  getCurrentWindow()
    .onDragDropEvent((event) => {
      const payload = event.payload;

      if (payload.type === "leave") {
        highlightDropTarget(null);
        return;
      }

      if (payload.type === "over" || payload.type === "enter") {
        const scale = window.devicePixelRatio || 1;
        const target = dropTargetAt(
          payload.position.x / scale,
          payload.position.y / scale,
        );
        highlightDropTarget(target);
        return;
      }

      if (payload.type === "drop") {
        const scale = window.devicePixelRatio || 1;
        const target = dropTargetAt(
          payload.position.x / scale,
          payload.position.y / scale,
        );
        highlightDropTarget(null);

        if (target && payload.paths.length > 0) {
          acceptDrop(target, payload.paths[0]);
        }
      }
    })
    .catch(() => {
      // 拿不到拖放事件也没关系，浏览按钮还在。
    });
}

/* ---------- 事件 ---------- */

/** 右键菜单在成品界面里没有用武之地，整扇窗都关掉。 */
function bindNoContextMenu() {
  document.addEventListener("contextmenu", (event) => event.preventDefault());
}

function bind() {
  const appWindow = getCurrentWindow();
  must<HTMLButtonElement>("#btn-minimize").addEventListener("click", () => appWindow.minimize());
  must<HTMLButtonElement>("#btn-close").addEventListener("click", () => appWindow.close());

  toFilesButton.addEventListener("click", () => {
    // 先按当前版本把路径存好，再切到新版本自己的记录。
    saveSelection();

    state.app = appSelect.value;
    state.version = versionSelect.value;

    const store = readStore();
    applySelection(store.entries[selectionKey()]);
    store.last = { app: state.app, version: state.version };
    writeStore(store);

    state.high = null;
    state.low = null;
    state.highImage = null;
    state.lowImage = null;
    updateStockButton();

    enterFiles();
  });

  backToStart.addEventListener("click", () => show("start"));

  document.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((button) => {
    button.addEventListener("click", () => pickDat(button.dataset.pick as Slot));
  });
  clearDatsButton.addEventListener("click", clearDats);

  toImagesButton.addEventListener("click", enterImages);
  backToFiles.addEventListener("click", () => show("files"));

  openSettings.addEventListener("click", () => {
    if (currentView !== "settings") settingsReturnView = currentView;
    show("settings");
  });

  backFromSettings.addEventListener("click", () => show(settingsReturnView));

  languageSelect.addEventListener("change", () => {
    const value = languageSelect.value as Language;
    if (!LANGUAGES.includes(value)) return;

    language = value;
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      // 存不了也没关系，这次会话照样生效。
    }

    applyLanguage();
  });

  themeButtons.forEach((button) =>
    button.addEventListener("click", () => {
      const value = button.dataset.themeChoice;
      if (value !== "light" && value !== "dark") return;

      try {
        localStorage.setItem(THEME_KEY, value);
      } catch {
        // 存不了也没关系，这次会话照样生效。
      }

      applyTheme(value);
    }),
  );

  must<HTMLAnchorElement>("#about-author").addEventListener("click", () => {
    openUrl("https://space.bilibili.com/14816").catch(() => {});
  });

  must<HTMLAnchorElement>(".github-icon").addEventListener("click", (event) => {
    event.preventDefault();
    openUrl("https://github.com/TohnoSeika").catch(() => {});
  });

  document.querySelectorAll<HTMLButtonElement>("[data-pick-image]").forEach((button) => {
    button.addEventListener("click", () => pickImage(button.dataset.pickImage as Slot));
  });
  clearImagesButton.addEventListener("click", clearImages);

  applyButton.addEventListener("click", exportDats);
  exportStockButton.addEventListener("click", exportStockPngs);
  bindNoContextMenu();
  bindFileDrop();
}

applyTheme(theme);
loadSelection();
bind();
show("start");
applyLanguage();
revealWindow();
