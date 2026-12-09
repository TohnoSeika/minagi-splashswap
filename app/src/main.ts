// 这个文件是桃华帮 Minagi 写的。
// 三扇窗：选软件版本、选两个 dat、导入两张准备好的成品图。

import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

type Target = { width: number; height: number; entry: number };
type Version = { high: Target; low: Target };
type AppConfig = {
  label: string;
  /** 资源文件的位置说明，按分类各不相同；留空就不显示。 */
  resourcesHint: string;
  versions: Record<string, Version>;
};

const APPS: Record<string, AppConfig> = {
  photoshop: {
    label: "Adobe Photoshop",
    resourcesHint: "资源文件位于 Photoshop 安装文件夹的 Resources 文件夹内",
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
    },
  },
};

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
const toImagesButton = must<HTMLButtonElement>("#to-images");
const backToFiles = must<HTMLButtonElement>("#back-to-files");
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

/* ---------- 小工具 ---------- */

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function show(name: string) {
  views.forEach((view) => {
    view.hidden = view.dataset.view !== name;
  });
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

  const resourcesHint = APPS[state.app].resourcesHint;
  resourcesHintElement.textContent = resourcesHint;
  resourcesHintElement.hidden = !resourcesHint;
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

async function inspectSlot(slot: Slot, path: string) {
  const target = targetOf(slot);
  setStatus(slot, "正在检查…", "muted");

  try {
    const info = await invoke<DatInfo>("inspect_dat", {
      path,
      width: target.width,
      height: target.height,
      entryIndex: target.entry,
    });

    if (slot === "high") state.high = info;
    else state.low = info;

    const parts = [
      `条目 #${info.entryIndex}`,
      `${info.width}×${info.height}`,
      `槽位 ${formatBytes(info.slotBytes)}`,
    ];

    setStatus(slot, parts.join(" · "), "ok");
  } catch (error) {
    if (slot === "high") state.high = null;
    else state.low = null;
    setStatus(slot, String(error), "error");
  }

  updateImagesButton();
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
  setImageStatus(slot, "正在检查…", "muted");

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

    const mode = info.converted
      ? `已转为索引色（${info.colors} 色）`
      : "索引色";

    setImageStatus(
      slot,
      `${info.width}×${info.height} · ${mode} · ${formatBytes(info.bytes)} / 槽位 ${formatBytes(info.limitBytes)}`,
      "ok",
    );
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

/* ---------- 导出副本 ---------- */

function setApplyStatus(text: string, kind: "ok" | "error" | "muted") {
  applyStatus.textContent = text;
  applyStatus.className = `status apply-status ${kind}`;
}

async function exportDats() {
  if (!state.high || !state.low || !state.highImage || !state.lowImage) return;

  state.busy = true;
  updateApplyButton();
  setApplyStatus("正在准备…", "muted");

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
      `新的DAT文件已保存在\n${info.folderPath}\n（High ${formatBytes(info.highBytes)}/Low ${formatBytes(info.lowBytes)}）`,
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
      setStatus(target.slot, "需要 .dat 文件", "error");
      return;
    }

    const input = target.slot === "high" ? highPathInput : lowPathInput;
    input.value = path;
    saveSelection();
    await inspectSlot(target.slot, path);
    return;
  }

  if (!path.toLowerCase().endsWith(".png")) {
    setImageStatus(target.slot, "需要 .png 文件", "error");
    return;
  }

  const input = imagePathInput(target.slot);
  input.value = path;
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

    enterFiles();
  });

  backToStart.addEventListener("click", () => show("start"));

  document.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((button) => {
    button.addEventListener("click", () => pickDat(button.dataset.pick as Slot));
  });

  toImagesButton.addEventListener("click", enterImages);
  backToFiles.addEventListener("click", () => show("files"));

  document.querySelectorAll<HTMLButtonElement>("[data-pick-image]").forEach((button) => {
    button.addEventListener("click", () => pickImage(button.dataset.pickImage as Slot));
  });

  applyButton.addEventListener("click", exportDats);
  bindFileDrop();
}

loadSelection();
bind();
show("start");
