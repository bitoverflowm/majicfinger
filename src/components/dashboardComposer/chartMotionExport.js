"use client";

import {
  downloadBlob,
  exportFileName,
  exportNodeImage,
  inlineForeignImages,
  resolveSvgPaint,
} from "@/components/dashboardComposer/blockExport";

export const CHART_EXPORT_FORMATS = [
  { id: "jpg", label: "JPG" },
  { id: "png", label: "PNG" },
  { id: "svg", label: "SVG" },
  { id: "mp4", label: "MP4" },
  { id: "gif", label: "GIF" },
];

const STILL_FORMATS = new Set(["jpg", "png", "svg"]);
const MOTION_MS = 4200;
const HOLD_MS = 700;

function chartBackground() {
  return document.documentElement.classList.contains("dark") ? "#161310" : "#f7f4ef";
}

function even(value) {
  const n = Math.max(2, Math.round(value));
  return n % 2 === 0 ? n : n + 1;
}

async function grabFrame(node, background) {
  const restorePaint = resolveSvgPaint(node);
  try {
    const { toCanvas } = await import("html-to-image");
    return await toCanvas(node, {
      cacheBust: false,
      pixelRatio: 1,
      skipFonts: true,
      backgroundColor: background,
    });
  } finally {
    restorePaint();
  }
}

function frameDelay(frames, index) {
  if (index >= frames.length - 1) return HOLD_MS;
  return Math.max(40, Math.round(frames[index + 1].t - frames[index].t));
}

async function encodeGif(frames) {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const last = frames[frames.length - 1].canvas;
  const width = last.width;
  const height = last.height;
  const paletteCanvas = document.createElement("canvas");
  paletteCanvas.width = width;
  paletteCanvas.height = height;
  const paletteCtx = paletteCanvas.getContext("2d", { willReadFrequently: true });
  paletteCtx.drawImage(last, 0, 0);
  const palette = quantize(paletteCtx.getImageData(0, 0, width, height).data, 256);
  const gif = GIFEncoder();
  for (let index = 0; index < frames.length; index += 1) {
    paletteCtx.clearRect(0, 0, width, height);
    paletteCtx.drawImage(frames[index].canvas, 0, 0, width, height);
    const pixels = applyPalette(paletteCtx.getImageData(0, 0, width, height).data, palette);
    gif.writeFrame(pixels, width, height, {
      palette: index ? undefined : palette,
      delay: frameDelay(frames, index),
    });
    if (index % 3 === 2) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: "image/gif" });
}

function mp4Type() {
  if (typeof MediaRecorder === "undefined") return "";
  return ["video/mp4;codecs=avc1", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function encodeMp4(frames) {
  const type = mp4Type();
  if (!type) throw new Error("This browser can't record MP4.");
  const source = frames[0].canvas;
  const canvas = document.createElement("canvas");
  canvas.width = even(source.width);
  canvas.height = even(source.height);
  const ctx = canvas.getContext("2d");
  const draw = (frame) => {
    ctx.fillStyle = chartBackground();
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(frame.canvas, 0, 0);
  };
  draw(frames[0]);
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data?.size) chunks.push(event.data);
  };
  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.start(100);
  const started = performance.now();
  const total = Math.max(frames[frames.length - 1].t + HOLD_MS, 1200);
  await new Promise((resolve) => {
    const tick = (now) => {
      const elapsed = now - started;
      let frame = frames[0];
      for (const item of frames) {
        if (item.t <= elapsed) frame = item;
        else break;
      }
      draw(frame);
      if (elapsed < total) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(chunks, { type: "video/mp4" });
}

function litPixels(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let lit = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (data[i] + data[i + 1] + data[i + 2] > 90) lit += 1;
  }
  return lit;
}

function sameFrame(a, b) {
  if (a.width !== b.width || a.height !== b.height) return false;
  const left = a.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, a.width, a.height).data;
  const right = b.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, b.width, b.height).data;
  let changed = 0;
  for (let i = 0; i < left.length; i += 32) {
    if (Math.abs(left[i] - right[i]) > 12 || Math.abs(left[i + 1] - right[i + 1]) > 12 || Math.abs(left[i + 2] - right[i + 2]) > 12) {
      changed += 1;
      if (changed > 8) return false;
    }
  }
  return true;
}

async function captureLoad(node, background) {
  const frames = [];
  const started = performance.now();
  let stable = 0;
  let sawChart = false;
  while (performance.now() - started < MOTION_MS || frames.length < 4) {
    const canvas = await grabFrame(node, background);
    frames.push({ canvas, t: performance.now() - started });
    if (litPixels(canvas) > 400) sawChart = true;
    if (frames.length > 1 && sameFrame(frames[frames.length - 2].canvas, canvas)) stable += 1;
    else stable = 0;
    if (sawChart && stable >= 2 && performance.now() - started > 1600) break;
    if (frames.length >= 28) break;
  }
  const last = frames[frames.length - 1];
  frames.push({ canvas: last.canvas, t: last.t + HOLD_MS });
  return frames;
}

/** Still image, or a GIF/MP4 of the chart load animation. */
export async function exportChart(node, format, title, { replay } = {}) {
  if (!node) throw new Error("Nothing to export");
  const background = chartBackground();
  const name = title || "chart";
  if (STILL_FORMATS.has(format)) {
    await exportNodeImage(node, format, name, { background });
    return;
  }
  if (format !== "gif" && format !== "mp4") throw new Error(`Unknown chart export format: ${format}`);
  if (replay) await replay();
  const restoreImages = await inlineForeignImages(node);
  try {
    const frames = await captureLoad(node, background);
    const blob = format === "gif" ? await encodeGif(frames) : await encodeMp4(frames);
    downloadBlob(blob, exportFileName(name, format));
  } finally {
    restoreImages();
  }
}
