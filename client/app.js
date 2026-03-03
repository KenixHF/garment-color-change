const fileInput = document.getElementById("fileInput");
const toleranceSlider = document.getElementById("tolerance");
const toleranceValue = document.getElementById("toleranceValue");
const removeBgBtn = document.getElementById("removeBgBtn");
const eraseToolBtn = document.getElementById("eraseToolBtn");
const restoreToolBtn = document.getElementById("restoreToolBtn");
const brushSizeSlider = document.getElementById("brushSize");
const brushSizeValue = document.getElementById("brushSizeValue");
const colorPicker = document.getElementById("colorPicker");
const rInput = document.getElementById("rInput");
const gInput = document.getElementById("gInput");
const bInput = document.getElementById("bInput");
const applyColorBtn = document.getElementById("applyColorBtn");
const resetBtn = document.getElementById("resetBtn");
const downloadRemovedBtn = document.getElementById("downloadRemovedBtn");
const downloadColorBtn = document.getElementById("downloadColorBtn");
const statusEl = document.getElementById("status");

const canvas = document.getElementById("canvas");
const emptyState = document.getElementById("emptyState");
const ctx = canvas.getContext("2d", { willReadFrequently: true });

let sourceImageData = null;
let garmentMask = null;
let backgroundRemoved = false;
let currentView = "original";
let currentColor = null;
let isPainting = false;
let activeTool = "erase";
let brushSize = Number(brushSizeSlider.value);

fileInput.addEventListener("change", handleUpload);
toleranceSlider.addEventListener("input", () => {
  toleranceValue.textContent = toleranceSlider.value;
});
brushSizeSlider.addEventListener("input", () => {
  brushSize = Number(brushSizeSlider.value);
  brushSizeValue.textContent = String(brushSize);
});
removeBgBtn.addEventListener("click", removeBackground);
eraseToolBtn.addEventListener("click", () => setActiveTool("erase"));
restoreToolBtn.addEventListener("click", () => setActiveTool("restore"));
colorPicker.addEventListener("input", syncRgbFromPicker);
[rInput, gInput, bInput].forEach((input) => {
  input.addEventListener("input", syncPickerFromRgb);
});
applyColorBtn.addEventListener("click", applyGarmentColor);
resetBtn.addEventListener("click", resetImage);
downloadRemovedBtn.addEventListener("click", downloadTransparentPng);
downloadColorBtn.addEventListener("click", downloadRecoloredPng);

canvas.addEventListener("pointerdown", onPaintStart);
canvas.addEventListener("pointermove", onPaintMove);
window.addEventListener("pointerup", onPaintEnd);
canvas.addEventListener("pointerleave", onPaintEnd);

function handleUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const img = new Image();
  img.onload = () => {
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);

    sourceImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    garmentMask = null;
    backgroundRemoved = false;
    currentColor = null;
    currentView = "original";

    canvas.style.display = "block";
    emptyState.style.display = "none";
    setStatus("Image loaded. Click 'Remove Background'.");
  };

  img.src = URL.createObjectURL(file);
}

function removeBackground() {
  if (!sourceImageData) {
    setStatus("Upload an image first.");
    return;
  }

  const tolerance = Number(toleranceSlider.value);
  const width = sourceImageData.width;
  const height = sourceImageData.height;
  const data = sourceImageData.data;

  const bgColor = estimateBackgroundColor(sourceImageData);
  const visited = new Uint8Array(width * height);
  const isBackground = new Uint8Array(width * height);
  const mask = new Uint8Array(width * height);
  const queue = [];

  enqueueBorderPixels(queue, width, height, visited);

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const p = idx * 4;

    const dist = colorDistance(data[p], data[p + 1], data[p + 2], bgColor.r, bgColor.g, bgColor.b);

    if (dist <= tolerance) {
      isBackground[idx] = 1;
      const x = idx % width;
      const y = Math.floor(idx / width);
      enqueueNeighbor(x - 1, y, width, height, visited, queue);
      enqueueNeighbor(x + 1, y, width, height, visited, queue);
      enqueueNeighbor(x, y - 1, width, height, visited, queue);
      enqueueNeighbor(x, y + 1, width, height, visited, queue);
    }
  }

  for (let i = 0; i < width * height; i += 1) {
    mask[i] = isBackground[i] ? 0 : 1;
  }

  garmentMask = mask;
  backgroundRemoved = true;
  currentColor = null;
  currentView = "removed";
  renderCanvas();
  setStatus("Background removed. Use brush to refine edges, then apply color.");
}

function applyGarmentColor() {
  if (!sourceImageData) {
    setStatus("Upload an image first.");
    return;
  }

  if (!backgroundRemoved || !garmentMask) {
    setStatus("Remove background before recoloring.");
    return;
  }

  const target = getRgbFromInputs();
  if (!target) {
    setStatus("RGB values must be between 0 and 255.");
    return;
  }

  currentColor = target;
  currentView = "colored";
  renderCanvas();
  setStatus("Color applied. Download either transparent or recolored PNG.");
}

function resetImage() {
  if (!sourceImageData) return;

  garmentMask = null;
  backgroundRemoved = false;
  currentColor = null;
  currentView = "original";
  renderCanvas();
  setStatus("Reset complete.");
}

function downloadTransparentPng() {
  if (!sourceImageData) {
    setStatus("Upload and process an image first.");
    return;
  }

  if (!backgroundRemoved || !garmentMask) {
    setStatus("Remove background before downloading transparent PNG.");
    return;
  }

  const output = buildTransparentImageData();
  downloadImageData(output, "garment-transparent.png");
}

function downloadRecoloredPng() {
  if (!sourceImageData) {
    setStatus("Upload and process an image first.");
    return;
  }

  if (!backgroundRemoved || !garmentMask) {
    setStatus("Remove background before downloading recolored PNG.");
    return;
  }

  if (!currentColor) {
    setStatus("Apply a color before downloading recolored PNG.");
    return;
  }

  const output = buildRecoloredImageData(currentColor);
  downloadImageData(output, "garment-recolored.png");
}

function onPaintStart(event) {
  if (!backgroundRemoved || !garmentMask || !sourceImageData) return;

  isPainting = true;
  canvas.setPointerCapture(event.pointerId);
  paintMaskAtEvent(event);
}

function onPaintMove(event) {
  if (!isPainting) return;
  paintMaskAtEvent(event);
}

function onPaintEnd(event) {
  if (!isPainting) return;

  isPainting = false;
  if (event?.pointerId != null && canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function paintMaskAtEvent(event) {
  if (!garmentMask || !sourceImageData) return;

  const point = getCanvasPoint(event);
  if (!point) return;

  paintMaskCircle(point.x, point.y);
  renderCanvas();
}

function paintMaskCircle(centerX, centerY) {
  if (!garmentMask || !sourceImageData) return;

  const width = sourceImageData.width;
  const height = sourceImageData.height;
  const radius = Math.max(1, Math.floor(brushSize / 2));
  const radiusSq = radius * radius;

  const startX = clampInt(centerX - radius, 0, width - 1);
  const endX = clampInt(centerX + radius, 0, width - 1);
  const startY = clampInt(centerY - radius, 0, height - 1);
  const endY = clampInt(centerY + radius, 0, height - 1);
  const nextValue = activeTool === "erase" ? 0 : 1;

  for (let y = startY; y <= endY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      const dx = x - centerX;
      const dy = y - centerY;
      if (dx * dx + dy * dy > radiusSq) continue;

      garmentMask[y * width + x] = nextValue;
    }
  }
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (event.clientX - rect.left) * scaleX;
  const y = (event.clientY - rect.top) * scaleY;

  if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) return null;

  return {
    x: clampInt(x, 0, canvas.width - 1),
    y: clampInt(y, 0, canvas.height - 1)
  };
}

function renderCanvas() {
  if (!sourceImageData) return;

  if (!backgroundRemoved || !garmentMask) {
    ctx.putImageData(sourceImageData, 0, 0);
    return;
  }

  const output =
    currentView === "colored" && currentColor
      ? buildRecoloredImageData(currentColor)
      : buildTransparentImageData();

  ctx.putImageData(output, 0, 0);
}

function buildTransparentImageData() {
  const output = cloneImageData(sourceImageData);
  const data = output.data;

  for (let i = 0; i < garmentMask.length; i += 1) {
    data[i * 4 + 3] = garmentMask[i] ? 255 : 0;
  }

  return output;
}

function buildRecoloredImageData(target) {
  const output = cloneImageData(sourceImageData);
  const data = output.data;
  const targetHsl = rgbToHsl(target.r, target.g, target.b);

  for (let i = 0; i < garmentMask.length; i += 1) {
    const p = i * 4;

    if (!garmentMask[i]) {
      data[p + 3] = 0;
      continue;
    }

    const [, s, l] = rgbToHsl(data[p], data[p + 1], data[p + 2]);
    const finalS = clamp(targetHsl[1] * Math.max(0.45, s), 0, 1);
    const [r, g, b] = hslToRgb(targetHsl[0], finalS, l);

    data[p] = r;
    data[p + 1] = g;
    data[p + 2] = b;
    data[p + 3] = 255;
  }

  return output;
}

function downloadImageData(imageData, filename) {
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = imageData.width;
  exportCanvas.height = imageData.height;
  const exportCtx = exportCanvas.getContext("2d");
  exportCtx.putImageData(imageData, 0, 0);

  const link = document.createElement("a");
  link.download = filename;
  link.href = exportCanvas.toDataURL("image/png");
  link.click();
}

function syncRgbFromPicker() {
  const hex = colorPicker.value.replace("#", "");
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);

  rInput.value = String(r);
  gInput.value = String(g);
  bInput.value = String(b);
}

function syncPickerFromRgb() {
  const rgb = getRgbFromInputs();
  if (!rgb) return;

  colorPicker.value = rgbToHex(rgb.r, rgb.g, rgb.b);
}

function getRgbFromInputs() {
  const r = clampInt(Number(rInput.value), 0, 255);
  const g = clampInt(Number(gInput.value), 0, 255);
  const b = clampInt(Number(bInput.value), 0, 255);

  if ([r, g, b].some((value) => Number.isNaN(value))) return null;

  rInput.value = String(r);
  gInput.value = String(g);
  bInput.value = String(b);

  return { r, g, b };
}

function setActiveTool(tool) {
  activeTool = tool;
  eraseToolBtn.classList.toggle("active", tool === "erase");
  restoreToolBtn.classList.toggle("active", tool === "restore");
}

function estimateBackgroundColor(imageData) {
  const { width, height, data } = imageData;
  const points = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1]
  ];

  let r = 0;
  let g = 0;
  let b = 0;

  points.forEach(([x, y]) => {
    const idx = (y * width + x) * 4;
    r += data[idx];
    g += data[idx + 1];
    b += data[idx + 2];
  });

  return {
    r: Math.round(r / points.length),
    g: Math.round(g / points.length),
    b: Math.round(b / points.length)
  };
}

function enqueueBorderPixels(queue, width, height, visited) {
  for (let x = 0; x < width; x += 1) {
    enqueueNeighbor(x, 0, width, height, visited, queue);
    enqueueNeighbor(x, height - 1, width, height, visited, queue);
  }

  for (let y = 1; y < height - 1; y += 1) {
    enqueueNeighbor(0, y, width, height, visited, queue);
    enqueueNeighbor(width - 1, y, width, height, visited, queue);
  }
}

function enqueueNeighbor(x, y, width, height, visited, queue) {
  if (x < 0 || x >= width || y < 0 || y >= height) return;

  const idx = y * width + x;
  if (visited[idx]) return;

  visited[idx] = 1;
  queue.push(idx);
}

function colorDistance(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function cloneImageData(imageData) {
  return new ImageData(
    new Uint8ClampedArray(imageData.data),
    imageData.width,
    imageData.height
  );
}

function setStatus(message) {
  statusEl.textContent = message;
}

function rgbToHex(r, g, b) {
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function clampInt(value, min, max) {
  if (!Number.isFinite(value)) return Number.NaN;
  return Math.round(clamp(value, min, max));
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }

    h *= 60;
  }

  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h /= 360;

  if (s === 0) {
    const gray = Math.round(l * 255);
    return [gray, gray, gray];
  }

  const hueToRgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;

  const r = hueToRgb(p, q, h + 1 / 3);
  const g = hueToRgb(p, q, h);
  const b = hueToRgb(p, q, h - 1 / 3);

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}
