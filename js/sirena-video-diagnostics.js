"use strict";

/* Cheap local post-render observations, not a visual critic. No provider,
 * network URL, playback or audio analysis. Warnings never reject a video. */
const SIRENA_VIDEO_DIAGNOSTICS = Object.freeze({
  maxBytes: 100 * 1024 * 1024,
  maxDuration: 180,
  maxPixels: 3840 * 2160,
  maxSide: 4096,
  sampleSide: 96,
  timeoutMs: 8000
});

function sirenaDiagnosticLuma(r, g, b) {
  // 8-bit luma approximation (BT.709 coefficients, not linear light).
  return (54 * r + 183 * g + 19 * b) / 256;
}

function sirenaVideoFrameMetrics(rgba, width, height) {
  const count = width * height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > SIRENA_VIDEO_DIAGNOSTICS.sampleSide || height > SIRENA_VIDEO_DIAGNOSTICS.sampleSide ||
      !ArrayBuffer.isView(rgba) || rgba.BYTES_PER_ELEMENT !== 1 || rgba.length !== count * 4) {
    throw new TypeError("Invalid bounded RGBA sample");
  }
  let lum = 0, lumSq = 0, edgeSum = 0, edges = 0, minLuma = 255, maxLuma = 0;
  const sums = [0, 0, 0], squares = [0, 0, 0];
  const luma = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const p = i * 4, y = sirenaDiagnosticLuma(rgba[p], rgba[p + 1], rgba[p + 2]);
    luma[i] = y; lum += y; lumSq += y * y;
    minLuma = Math.min(minLuma, y); maxLuma = Math.max(maxLuma, y);
    for (let c = 0; c < 3; c++) { const v = rgba[p + c]; sums[c] += v; squares[c] += v * v; }
  }
  for (let i = 0; i < count; i++) {
    if (i % width) { edgeSum += Math.abs(luma[i] - luma[i - 1]); edges++; }
    if (i >= width) { edgeSum += Math.abs(luma[i] - luma[i - width]); edges++; }
  }
  const meanLuma = lum / count;
  const lumaStdDev = Math.sqrt(Math.max(0, lumSq / count - meanLuma ** 2));
  // Include chroma variance, otherwise equally luminous colored objects might
  // appear "uniform" in a greyscale-only measurement.
  const rgbStdDev = Math.sqrt(squares.reduce((sum, sq, c) =>
    sum + Math.max(0, sq / count - (sums[c] / count) ** 2), 0) / 3);
  const meanLumaEdge = edges ? edgeSum / edges : 0;
  return { meanLuma, lumaStdDev, rgbStdDev, minLuma, maxLuma, meanLumaEdge,
    almostUniform: lumaStdDev <= 1.8 && rgbStdDev <= 2.5 && meanLumaEdge <= .6 };
}

function sirenaVideoTemporalPair(a, b) {
  if (!ArrayBuffer.isView(a) || !ArrayBuffer.isView(b) || a.BYTES_PER_ELEMENT !== 1 ||
      b.BYTES_PER_ELEMENT !== 1 || a.length !== b.length || !a.length ||
      a.length % 4 || a.length > 4 * SIRENA_VIDEO_DIAGNOSTICS.sampleSide ** 2) {
    throw new TypeError("Invalid bounded frame pair");
  }
  let sum = 0, changed = 0;
  for (let p = 0; p < a.length; p += 4) {
    const difference = (Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2])) / 3;
    sum += difference;
    if (difference >= 12) changed++;
  }
  const pixels = a.length / 4;
  return { meanAbsRgb: sum / pixels, changedFraction: changed / pixels };
}

function sirenaSummarizeVideoSamples(samples, width, height) {
  if (!Array.isArray(samples) || samples.length < 3 || samples.length > 5) throw new TypeError("Expected 3–5 samples");
  const frames = samples.map(sample => ({ time: sample.time, ...sirenaVideoFrameMetrics(sample.rgba, width, height) }));
  let maxMeanAbsRgb = 0, maxChangedFraction = 0;
  // Compare all pairs, not just adjacent points. Slow changes between each
  // sample can still amount to significant motion across the clip.
  for (let i = 0; i < samples.length; i++) for (let j = 0; j < i; j++) {
    const pair = sirenaVideoTemporalPair(samples[i].rgba, samples[j].rgba);
    maxMeanAbsRgb = Math.max(maxMeanAbsRgb, pair.meanAbsRgb);
    maxChangedFraction = Math.max(maxChangedFraction, pair.changedFraction);
  }
  const uniformSamples = frames.filter(frame => frame.almostUniform).length;
  const darkSamples = frames.filter(frame => frame.meanLuma < 12).length;
  const brightSamples = frames.filter(frame => frame.meanLuma > 243).length;
  const nearStatic = maxMeanAbsRgb <= 2 && maxChangedFraction <= .01;
  const warnings = [];
  if (uniformSamples) warnings.push({ code: "almost_uniform", count: uniformSamples });
  if (darkSamples >= Math.ceil(frames.length / 2)) warnings.push({ code: "very_dark", count: darkSamples });
  if (brightSamples >= Math.ceil(frames.length / 2)) warnings.push({ code: "very_bright", count: brightSamples });
  if (nearStatic) warnings.push({ code: "near_static" });
  return { frames, uniformSamples, darkSamples, brightSamples, temporal: { maxMeanAbsRgb, maxChangedFraction, nearStatic }, warnings };
}

/** Sample a local MP4 Blob only. Returns sampled observations or unavailable;
 * explicit cancellation rejects with the caller's abort reason. No pass/fail.
 * Entire operation deadline bounds all seeks together, not per frame. */
async function diagnoseSirenaVideoBlob(blob, signal) {
  signal?.throwIfAborted();
  const limits = SIRENA_VIDEO_DIAGNOSTICS;
  const unavailable = reason => ({ status: "unavailable", reason, sampleCount: 0, warnings: [] });
  if (!(blob instanceof Blob) || !blob.size ||
      (blob.type && !["video/mp4", "application/octet-stream"].includes(blob.type))) return unavailable("invalid_blob");
  if (blob.size > limits.maxBytes) return unavailable("size_budget");

  const deadline = performance.now() + limits.timeoutMs;
  let video, canvas, objectUrl;
  const fail = code => Object.assign(new Error(code), { diagnosticCode: code });
  // Register before the action to catch fast browser events. A seek must
  // actually complete and current decoded data be present before drawImage.
  const wait = (events, ready, action, requireSeek = false) => new Promise((resolve, reject) => {
    let timer, settled = false, seekCompleted = !requireSeek;
    const cleanup = () => {
      clearTimeout(timer);
      for (const event of events) video.removeEventListener(event, onEvent);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = error => {
      if (settled) return;
      settled = true; cleanup();
      if (error !== undefined) reject(error);
      else resolve();
    };
    const onAbort = () => finish(signal.reason === undefined ? new DOMException("Aborted", "AbortError") : signal.reason);
    const onError = () => finish(fail("decode_error"));
    const onEvent = event => {
      if (event?.type === "seeked") seekCompleted = true;
      if (signal?.aborted) return onAbort();
      if (video.error) return onError();
      if (seekCompleted && ready()) finish();
    };
    const remaining = deadline - performance.now();
    if (remaining <= 0) return finish(fail("time_budget"));
    for (const event of events) video.addEventListener(event, onEvent);
    video.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => finish(fail("time_budget")), remaining);
    try {
      signal?.throwIfAborted();
      action();
      onEvent();
    } catch (error) { finish(error); }
  });

  try {
    video = document.createElement("video");
    video.preload = "metadata"; video.muted = true; video.playsInline = true;
    objectUrl = URL.createObjectURL(blob);
    await wait(["loadedmetadata", "loadeddata", "durationchange"], () =>
      video.readyState >= 1 && video.videoWidth > 0 && video.videoHeight > 0, () => { video.src = objectUrl; });
    signal?.throwIfAborted();
    const duration = video.duration, videoWidth = video.videoWidth, videoHeight = video.videoHeight;
    if (!Number.isFinite(duration) || duration < .25 || duration > limits.maxDuration) return unavailable("duration_budget");
    if (videoWidth > limits.maxSide || videoHeight > limits.maxSide || videoWidth * videoHeight > limits.maxPixels) return unavailable("dimensions_budget");
    canvas = document.createElement("canvas");
    const scale = Math.min(1, limits.sampleSide / Math.max(videoWidth, videoHeight));
    const width = canvas.width = Math.max(1, Math.round(videoWidth * scale));
    const height = canvas.height = Math.max(1, Math.round(videoHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true, alpha: false });
    if (!ctx) return unavailable("canvas_unavailable");
    const samples = [];
    const positions = duration < 1 ? [.15, .5, .85] : [.08, .29, .5, .71, .92];
    for (const fraction of positions) {
      signal?.throwIfAborted();
      const target = duration * fraction;
      await wait(["seeked", "loadeddata", "canplay"], () =>
        !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - target) < .1,
        () => { video.currentTime = target; }, true);
      signal?.throwIfAborted();
      if (performance.now() >= deadline) return unavailable("time_budget");
      ctx.drawImage(video, 0, 0, width, height);
      samples.push({ time: video.currentTime, rgba: ctx.getImageData(0, 0, width, height).data });
    }
    return { status: "sampled", sampleCount: samples.length, duration, videoWidth, videoHeight,
      sampleWidth: width, sampleHeight: height, ...sirenaSummarizeVideoSamples(samples, width, height) };
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted();
    return unavailable(error?.diagnosticCode || "decode_or_canvas_error");
  } finally {
    // Reset the decoder before revoking its local URL; no persistent DOM,
    // frame callbacks, sample buffers or media handles are kept.
    if (video) {
      try { video.pause(); video.removeAttribute("src"); video.load(); } catch (_) {}
      video.remove();
    }
    if (canvas) { canvas.width = 0; canvas.height = 0; canvas.remove(); }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

// Run once against the final saved file, after its download artifact is
// published. Keep diagnostic warnings non-blocking and session-local.
const sirenaDiagnosedVideoJobs = new WeakSet();
async function reportSirenaFinalDiagnostics(job, output, signal) {
  if (!job?.final?.id || !job.ui?.addEvent || !output?.isConnected || sirenaDiagnosedVideoJobs.has(job)) return;
  signal?.throwIfAborted();
  sirenaDiagnosedVideoJobs.add(job);
  const report = (message, kind = "status") => {
    if (!signal?.aborted && output.isConnected) { try { job.ui.addEvent("Локальная проверка кадров", message, kind); } catch (_) {} }
  };
  try {
    // Do not re-read very large final files just to make an optional observation.
    const file = await sirenaLargeFileReadBlob(job.final.id, Math.min(SIRENA_VIDEO_DIAGNOSTICS.maxBytes, 32*1024*1024));
    signal?.throwIfAborted();
    if (!output.isConnected) return;
    const result = await diagnoseSirenaVideoBlob(file?.blob, signal);
    signal?.throwIfAborted();
    if (result.status !== "sampled") {
      report("Проверка кадров недоступна в этом браузере или для этого файла. Видео сохранено.");
      return;
    }
    const notes = [];
    if (result.uniformSamples) notes.push("В " + result.uniformSamples + " из " + result.sampleCount + " выборочных кадров почти нет визуальных деталей.");
    if (result.temporal.nearStatic) notes.push("Выборочные кадры почти одинаковы; для статичного стиля это нормально, иначе проверь движение.");
    if (notes.length) report(notes.join(" ") + " Это наблюдение, не оценка качества.", "warning");
    else report("Проверено " + result.sampleCount + " выборочных кадров: явных признаков однотонности или почти полной неподвижности нет. Это не оценка художественного качества.");
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted();
    report("Не удалось прочитать итоговый файл для проверки кадров. Видео сохранено.");
  }
}
