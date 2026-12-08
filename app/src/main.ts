// 这个文件是桃华帮 Minagi 写的。
// 三扇窗：选软件版本、选两个 dat、然后裁图和替换。

import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

type Target = { width: number; height: number };
type Version = { high: Target; low: Target };
type AppConfig = { label: string; versions: Record<string, Version> };

const APPS: Record<string, AppConfig> = {
  photoshop: {
    label: "Adobe Photoshop",
    versions: {
      "2025": {
        high: { width: 1532, height: 1032 },
        low: { width: 766, height: 516 },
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
  writable: boolean;
  customized: boolean;
  backupExists: boolean;
};

type PreviewInfo = { width: number; height: number; dataUrl: string };
type RenderInfo = { dataUrl: string; bytes: number; colors: number };
type RenderPair = { high: RenderInfo; low: RenderInfo };
type ApplyInfo = {
  highBytes: number;
  lowBytes: number;
  highColors: number;
  lowColors: number;
  backupDir: string;
};
type Crop = { x: number; y: number; width: number; height: number };

type Persisted = {
  app: string;
  version: string;
  highPath: string;
  lowPath: string;
};

const STORAGE_KEY = "splashswap.selection";

const state = {
  app: "photoshop",
  version: "2025",
  high: null as DatInfo | null,
  low: null as DatInfo | null,
  source: "",
  preview: null as PreviewInfo | null,
  scale: 1,
  tx: 0,
  ty: 0,
  coverScale: 1,
  renderToken: 0,
  lastRenderOk: false,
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
const toEditorButton = must<HTMLButtonElement>("#to-editor");
const backToFiles = must<HTMLButtonElement>("#back-to-files");
const editorTarget = must<HTMLElement>("#editor-target");
const restoreButton = must<HTMLButtonElement>("#restore");

const stage = must<HTMLElement>("#crop-stage");
const cropImage = must<HTMLImageElement>("#crop-image");
const cropEmpty = must<HTMLElement>("#crop-empty");
const pickImageButton = must<HTMLButtonElement>("#pick-image");
const pickImageEmpty = must<HTMLButtonElement>("#pick-image-empty");
const resetButton = must<HTMLButtonElement>("#reset-crop");
const imageInfo = must<HTMLElement>("#image-info");
const outputImage = must<HTMLImageElement>("#output-preview");
const outputPlaceholder = must<HTMLElement>("#output-placeholder");
const outputMeta = must<HTMLElement>("#output-meta");
const highSize = must<HTMLElement>("#high-size");
const lowSize = must<HTMLElement>("#low-size");
const highBar = must<HTMLElement>("#high-bar");
const lowBar = must<HTMLElement>("#low-bar");
const highMeta = must<HTMLElement>("#high-meta");
const lowMeta = must<HTMLElement>("#low-meta");
const applyButton = must<HTMLButtonElement>("#apply");
const applyStatus = must<HTMLElement>("#apply-status");

/* ---------- 小工具 ---------- */

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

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

function shortName(): string {
  return `${APPS[state.app].label.replace("Adobe ", "")} ${state.version}`;
}

function saveSelection() {
  const data: Persisted = {
    app: state.app,
    version: state.version,
    highPath: highPathInput.value,
    lowPath: lowPathInput.value,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function loadSelection() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Persisted>;
    if (stored.app && APPS[stored.app]) {
      state.app = stored.app;
      appSelect.value = stored.app;
    }
    if (stored.version && APPS[state.app]?.versions[stored.version]) {
      state.version = stored.version;
      versionSelect.value = stored.version;
    }
    highPathInput.value = stored.highPath ?? "";
    lowPathInput.value = stored.lowPath ?? "";
  } catch {
    // 存坏了就当没存过，本身也不是什么要紧东西。
  }
}

/* ---------- 文件窗口 ---------- */

function setStatus(slot: Slot, text: string, kind: "ok" | "error" | "muted") {
  const element = slot === "high" ? highStatus : lowStatus;
  element.textContent = text;
  element.className = `dat-status ${kind}`;
}

function slotUsable(slot: Slot): boolean {
  const info = slot === "high" ? state.high : state.low;
  return !!info && info.writable;
}

function updateEditorButton() {
  toEditorButton.disabled = !(slotUsable("high") && slotUsable("low"));
}

async function inspectSlot(slot: Slot, path: string) {
  const target = targetOf(slot);
  setStatus(slot, "正在检查…", "muted");

  try {
    const info = await invoke<DatInfo>("inspect_dat", {
      path,
      width: target.width,
      height: target.height,
    });

    if (slot === "high") state.high = info;
    else state.low = info;

    const parts = [
      `条目 #${info.entryIndex}`,
      `${info.width}×${info.height}`,
      `槽位 ${formatBytes(info.slotBytes)}`,
    ];
    if (info.customized) parts.push("已自定义");
    if (!info.writable) parts.push("被占用或只读");

    setStatus(slot, parts.join(" · "), info.writable ? "ok" : "error");
  } catch (error) {
    if (slot === "high") state.high = null;
    else state.low = null;
    setStatus(slot, String(error), "error");
  }

  updateEditorButton();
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

  if (highPathInput.value) inspectSlot("high", highPathInput.value);
  if (lowPathInput.value) inspectSlot("low", lowPathInput.value);
}

function enterEditor() {
  if (!state.high || !state.low) return;

  editorTarget.textContent = `${shortName()} · High #${state.high.entryIndex} / Low #${state.low.entryIndex}`;
  highMeta.textContent = `条目 #${state.high.entryIndex} · 槽位上限 ${formatBytes(state.high.limitBytes)}`;
  lowMeta.textContent = `条目 #${state.low.entryIndex} · 槽位上限 ${formatBytes(state.low.limitBytes)}`;
  restoreButton.hidden = !(state.high.backupExists || state.low.backupExists);
  show("editor");

  requestAnimationFrame(() => {
    if (state.preview) relayout();
    updateApplyState();
  });
}

/* ---------- 裁剪 ---------- */

function currentCrop(): Crop {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const preview = state.preview;

  if (!preview || width === 0 || height === 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const x = clamp(-state.tx / (state.scale * preview.width), 0, 1);
  const y = clamp(-state.ty / (state.scale * preview.height), 0, 1);
  const cropWidth = clamp(width / (state.scale * preview.width), 0.0001, 1 - x);
  const cropHeight = clamp(height / (state.scale * preview.height), 0.0001, 1 - y);

  return { x, y, width: cropWidth, height: cropHeight };
}

function applyTransform() {
  const preview = state.preview;
  if (!preview) return;

  cropImage.style.width = `${preview.width}px`;
  cropImage.style.height = `${preview.height}px`;
  cropImage.style.transform = `translate(${state.tx}px, ${state.ty}px) scale(${state.scale})`;
}

function clampTransform() {
  const preview = state.preview;
  if (!preview) return;

  const width = stage.clientWidth;
  const height = stage.clientHeight;

  state.tx = clamp(state.tx, width - preview.width * state.scale, 0);
  state.ty = clamp(state.ty, height - preview.height * state.scale, 0);
}

function resetCrop() {
  const preview = state.preview;
  if (!preview) return;

  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (width === 0 || height === 0) return;

  state.coverScale = Math.max(width / preview.width, height / preview.height);
  state.scale = state.coverScale;
  state.tx = (width - preview.width * state.scale) / 2;
  state.ty = (height - preview.height * state.scale) / 2;

  applyTransform();
  schedulePreview();
}

function relayout() {
  const preview = state.preview;
  if (!preview || stage.clientWidth === 0) return;

  const crop = currentCrop();
  const width = stage.clientWidth;
  const height = stage.clientHeight;

  state.coverScale = Math.max(width / preview.width, height / preview.height);
  state.scale = clamp(width / (crop.width * preview.width), state.coverScale, state.coverScale * 4);
  state.tx = -crop.x * preview.width * state.scale;
  state.ty = -crop.y * preview.height * state.scale;

  clampTransform();
  applyTransform();
}

function zoomAt(x: number, y: number, factor: number) {
  const preview = state.preview;
  if (!preview) return;

  const next = clamp(state.scale * factor, state.coverScale, state.coverScale * 4);
  if (next === state.scale) return;

  const imageX = (x - state.tx) / state.scale;
  const imageY = (y - state.ty) / state.scale;

  state.scale = next;
  state.tx = x - imageX * next;
  state.ty = y - imageY * next;

  clampTransform();
  applyTransform();
  schedulePreview();
}

/* ---------- 图片与预览 ---------- */

async function chooseImage() {
  const path = await invoke<string | null>("pick_image");
  if (!path) return;
  await loadImage(path);
}

async function loadImage(path: string) {
  imageInfo.textContent = "正在读取…";

  try {
    const preview = await invoke<PreviewInfo>("load_preview", { path });
    state.source = path;
    state.preview = preview;
    state.lastRenderOk = false;

    cropImage.src = preview.dataUrl;
    cropImage.hidden = false;
    cropEmpty.hidden = true;
    imageInfo.textContent = `${preview.width} × ${preview.height}`;

    await nextFrame();
    resetCrop();
    updateApplyState();
  } catch (error) {
    imageInfo.textContent = String(error);
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

let previewTimer: number | undefined;

function schedulePreview() {
  if (!state.preview || !state.high || !state.low) return;
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(runPreview, 320);
}

async function runPreview() {
  const preview = state.preview;
  if (!preview || !state.high || !state.low) return;

  const token = ++state.renderToken;
  outputMeta.textContent = "正在生成…";

  try {
    const pair = await invoke<RenderPair>("render_preview", {
      source: state.source,
      crop: currentCrop(),
      high: { ...targetOf("high"), maxBytes: state.high.limitBytes },
      low: { ...targetOf("low"), maxBytes: state.low.limitBytes },
    });

    if (token !== state.renderToken) return;

    outputImage.src = pair.high.dataUrl;
    outputImage.hidden = false;
    outputPlaceholder.hidden = true;
    outputMeta.textContent = `${pair.high.bytes.toLocaleString("zh-CN")} 字节 · ${pair.high.colors} 色`;

    updateSizeBars(pair.high, pair.low);
    state.lastRenderOk = true;
    updateApplyState();
  } catch (error) {
    if (token !== state.renderToken) return;
    outputMeta.textContent = String(error);
    state.lastRenderOk = false;
    updateApplyState();
  }
}

function updateSizeBars(high: RenderInfo, low: RenderInfo) {
  const highLimit = state.high?.limitBytes ?? 1;
  const lowLimit = state.low?.limitBytes ?? 1;

  highSize.textContent = `${formatBytes(high.bytes)} / ${formatBytes(highLimit)}`;
  lowSize.textContent = `${formatBytes(low.bytes)} / ${formatBytes(lowLimit)}`;
  highBar.style.width = `${Math.min(100, (high.bytes / highLimit) * 100)}%`;
  lowBar.style.width = `${Math.min(100, (low.bytes / lowLimit) * 100)}%`;
}

function updateApplyState() {
  applyButton.disabled = state.busy || !state.preview || !state.lastRenderOk;
}

/* ---------- 应用与还原 ---------- */

function setApplyStatus(text: string, kind: "ok" | "error" | "muted") {
  applyStatus.textContent = text;
  applyStatus.className = `status ${kind}`;
}

async function applySplash() {
  if (!state.high || !state.low || !state.preview) return;

  state.busy = true;
  updateApplyState();
  setApplyStatus("正在写入…", "muted");

  try {
    const info = await invoke<ApplyInfo>("apply", {
      request: {
        source: state.source,
        high: {
          path: state.high.path,
          width: targetOf("high").width,
          height: targetOf("high").height,
        },
        low: {
          path: state.low.path,
          width: targetOf("low").width,
          height: targetOf("low").height,
        },
        crop: currentCrop(),
      },
    });

    setApplyStatus(
      `换好了。重启 Photoshop 就能看到（High ${formatBytes(info.highBytes)} / Low ${formatBytes(info.lowBytes)}）`,
      "ok",
    );
    restoreButton.hidden = false;
  } catch (error) {
    setApplyStatus(String(error), "error");
  } finally {
    state.busy = false;
    updateApplyState();
  }
}

async function restoreOriginals() {
  const targets: Array<{ slot: Slot; info: DatInfo }> = [];
  if (state.high) targets.push({ slot: "high", info: state.high });
  if (state.low) targets.push({ slot: "low", info: state.low });
  if (targets.length === 0) return;

  restoreButton.disabled = true;
  setApplyStatus("正在还原…", "muted");

  try {
    for (const target of targets) {
      await invoke("restore", { path: target.info.path });
    }
    setApplyStatus("还原好了，重启 Photoshop 就能看到原版开屏", "ok");
    await Promise.all(targets.map((target) => inspectSlot(target.slot, target.info.path)));
  } catch (error) {
    setApplyStatus(String(error), "error");
  } finally {
    restoreButton.disabled = false;
  }
}

/* ---------- 事件 ---------- */

function bindStage() {
  let dragging = false;
  let dragStart = { x: 0, y: 0, tx: 0, ty: 0 };

  stage.addEventListener("pointerdown", (event) => {
    if (!state.preview || event.button !== 0) return;
    dragging = true;
    dragStart = { x: event.clientX, y: event.clientY, tx: state.tx, ty: state.ty };
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    state.tx = dragStart.tx + (event.clientX - dragStart.x);
    state.ty = dragStart.ty + (event.clientY - dragStart.y);
    clampTransform();
    applyTransform();
  });

  stage.addEventListener("pointerup", (event) => {
    if (!dragging) return;
    dragging = false;
    stage.releasePointerCapture(event.pointerId);
    schedulePreview();
  });

  stage.addEventListener(
    "wheel",
    (event) => {
      if (!state.preview) return;
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-event.deltaY * 0.0015));
    },
    { passive: false },
  );

  stage.addEventListener("dblclick", () => {
    if (state.preview) resetCrop();
  });
}

function bindKeyboard() {
  window.addEventListener("keydown", (event) => {
    if (!state.preview || !isEditing()) return;

    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[event.key];
    if (!move) return;

    event.preventDefault();
    state.tx += move[0];
    state.ty += move[1];
    clampTransform();
    applyTransform();
    schedulePreview();
  });
}

function isEditing(): boolean {
  return !must<HTMLElement>('[data-view="editor"]').hidden;
}

function bindResize() {
  const observer = new ResizeObserver(() => {
    if (!state.preview) return;
    requestAnimationFrame(relayout);
  });
  observer.observe(stage);
}

function bind() {
  const appWindow = getCurrentWindow();
  must<HTMLButtonElement>("#btn-minimize").addEventListener("click", () => appWindow.minimize());
  must<HTMLButtonElement>("#btn-close").addEventListener("click", () => appWindow.close());

  toFilesButton.addEventListener("click", () => {    state.app = appSelect.value;
    state.version = versionSelect.value;
    saveSelection();
    enterFiles();
  });

  backToStart.addEventListener("click", () => show("start"));

  document.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((button) => {
    button.addEventListener("click", () => pickDat(button.dataset.pick as Slot));
  });

  toEditorButton.addEventListener("click", enterEditor);
  backToFiles.addEventListener("click", () => show("files"));

  pickImageButton.addEventListener("click", chooseImage);
  pickImageEmpty.addEventListener("click", chooseImage);
  resetButton.addEventListener("click", () => {
    if (state.preview) resetCrop();
  });

  applyButton.addEventListener("click", applySplash);
  restoreButton.addEventListener("click", restoreOriginals);

  bindStage();
  bindKeyboard();
  bindResize();
}

loadSelection();
bind();
show("start");
