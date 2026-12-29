"use strict";

/* ---------- FFmpeg.wasm: локальная обработка вложенных медиафайлов ---------- */
let sirenaFFmpeg = null;
let sirenaFFmpegInit = null;
let sirenaFFmpegProgressHandler = null;

async function sirenaToBlobURL(url, mimeType) {
  const response = await fetch(url, { mode: "cors", credentials: "omit" });
  if (!response.ok) throw new Error("Не удалось загрузить компонент FFmpeg: HTTP " + response.status);
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: mimeType }));
}

async function ensureSirenaFFmpeg(onProgress) {
  if (!sirenaFFmpegInit) {
    sirenaFFmpegInit = (async () => {
      const moduleUrl = "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js";
      const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
      const module = await import(moduleUrl);
      const engine = new module.FFmpeg();
      const [coreURL, wasmURL] = await Promise.all([
        sirenaToBlobURL(coreBase + "/ffmpeg-core.js", "text/javascript"),
        sirenaToBlobURL(coreBase + "/ffmpeg-core.wasm", "application/wasm")
      ]);
      // Загружаем class worker из того же CDN-пакета, что и ESM-модуль.
      // Относительный путь к ffmpeg-worker.js на домене Pages был неверным.
      const classWorkerURL = new URL("./ffmpeg-worker.js", window.location.href).href;
      try {
        await engine.load({ coreURL, wasmURL, classWorkerURL });
      } catch (firstError) {
        // Один повтор загрузки движка с новым экземпляром после временного сбоя CDN/Worker.
        const retryModule = await import(moduleUrl);
        const retryEngine = new retryModule.FFmpeg();
        await retryEngine.load({ coreURL, wasmURL, classWorkerURL });
        sirenaFFmpeg = retryEngine;
        retryEngine.on("progress", event => {
          if (typeof sirenaFFmpegProgressHandler === "function") sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
        });
        return retryEngine;
      }
      sirenaFFmpeg = engine;
      engine.on("progress", event => {
        if (typeof sirenaFFmpegProgressHandler === "function") {
          sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
        }
      });
      return engine;
    })().catch(error => {
      sirenaFFmpegInit = null;
      throw error;
    });
  }
  sirenaFFmpegProgressHandler = onProgress || null;
  return await sirenaFFmpegInit;
}
