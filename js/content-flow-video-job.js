"use strict";

// Verify container and decoded video, independently of the model's reply and file name.
async function checkSirenaFinalVideo(blob, seconds, signal) {
  if (blob?.type !== "video/mp4" || blob.size < 32) return false;
  const header = new Uint8Array(await blob.slice(4, 8).arrayBuffer());
  if (String.fromCharCode(...header) !== "ftyp") return false;
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  try {
    return await new Promise(resolve => {
      const timer = setTimeout(() => finish(false), 12000);
      const cancel = () => finish(false);
      function finish(valid) {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        resolve(valid);
      }
      signal.addEventListener("abort", cancel, { once: true });
      video.onerror = cancel;
      video.onloadeddata = () => {
        const d = video.duration;
        const matches = seconds ? Math.abs(d - seconds) <= 0.12 : d >= 120 && d <= 180;
        if (!matches || !video.videoWidth || !video.videoHeight) return finish(false);
        video.onseeked = () => finish(video.readyState >= 2 && video.currentTime >= d - 0.25);
        video.currentTime = d - 0.15;
      };
      video.muted = true;
      video.preload = "auto";
      video.src = url;
    });
  } finally {
    video.onloadeddata = video.onseeked = video.onerror = null;
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

function createSirenaVideoJob(options, output, status, signal) {
  const seconds = options.duration.includes("мин") ? null : parseInt(options.duration, 10);
  const short2D = seconds === 15 && !options.voice && /2d|2д|двумер/i.test(options.idea + " " + options.style);
  const segments = new Map();
  const assembled = new Set();
  const session = new AbortController();
  const liveSignal = AbortSignal.any([signal, session.signal]);
  let timer, readyTimer;
  function deadline(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => session.abort(new DOMException("Render timeout", "TimeoutError")), ms);
  }
  const job = {
    final: null,
    onRequest(event) {
      status.textContent = event.name === "video_render" ? "Рендер видео…" : "Обработка видео…";
      deadline(110000);
    },
    onReady(done) {
      clearTimeout(readyTimer);
      readyTimer = setTimeout(done, 1000);
    },
    async accept(event, result, id, activeSignal) {
      if (job.final || /preview|animatic|style[_-]?frame/i.test(result.name)) return false;
      if (event.name === "video_render") {
        segments.set(id, { id, agent: event.agent, duration: result.duration, args: event.arguments });
        if (activeSignal === liveSignal) deadline(35000);
        return false; // Every duration offered in Animations exceeds the 8 s render limit.
      }
      const args = event.arguments;
      if (args.operation === "concat") {
        if (args.inputs?.length < 2 || !args.inputs?.every(key => segments.has(key) || assembled.has(key))) return false;
        assembled.add(id);
        if (options.voice) return false;
      } else if (["mux_audio", "mix_audio"].includes(args.operation)) {
        if (!options.voice || !assembled.has(args.video_id)) return false;
      } else return false;
      if (!/\.mp4$/i.test(result.name) || !await checkSirenaFinalVideo(result.blob, seconds, activeSignal)) return false;
      activeSignal.throwIfAborted();
      job.final = { id, name: result.name };
      return true;
    },
    async run(request) {
      if (short2D) {
        const size = options.format === "16:9" ? "1280x720" : options.format === "1:1" ? "720x720" : "720x1280";
        request.requestMessage = "Animations. Разработчик: сразу вызови video_render дважды, сначала 8 секунд, затем 7 секунд. " +
          "Оба сегмента " + size + ", 24 fps, 2D layers, координаты 0..1. Третий вызов ffmpeg_process operation concat, inputs из двух реальных file_id. " +
          "Без звука, превью и повторных рендеров. Другим участникам не дублировать вызовы.\n" + request.requestMessage;
      }
      // Bound tool-free discussion separately from an active render.
      deadline(short2D ? 45000 : 120000);
      try {
        await trySirenaChatSpecialRoutes({ ...request, signal: liveSignal, videoJob: job });
      } catch (error) {
        signal.throwIfAborted();
        if (!short2D && !job.final) throw error;
      } finally {
        clearTimeout(timer);
        clearTimeout(readyTimer);
        session.abort();
      }
      signal.throwIfAborted();
      if (!job.final && short2D) await recover(request);
      if (!job.final || !output.querySelector(".sirena-generated-artifact-video")) {
        throw Error("Итоговый MP4 не получен");
      }
      const state = output.querySelector(".multi-live-state");
      if (state) state.textContent = "Завершено";
      job.ui.head.classList.add("complete");
    }
  };

  async function recover(request) {
    // Only combine consecutive segments from one agent. Never mix parallel drafts.
    const entries = [...segments.values()];
    const first = entries.find((s, index) => s.duration === 8 && entries.slice(index + 1).some(t =>
      t.agent === s.agent && t.duration === 7 && compatible(s, t)));
    let ids;
    if (first) {
      const next = entries.slice(entries.indexOf(first) + 1).find(t => t.agent === first.agent && t.duration === 7 && compatible(first, t));
      ids = [first.id, next.id];
    } else {
      status.textContent = "Повторная подготовка сцен…";
      const plan = await requestSirenaChatApi({
        requestMessage: "Верни только JSON без markdown для локального 2D-рендера. Инструменты вызовет браузер. " +
          'Формат {"scenes":[{"background":"#112233","layers":[...]}]}. Ровно две последовательные сцены на 8 и 7 секунд. ' +
          "В каждой 4–10 слоёв type circle (r), rect (w,h), ellipse (rx,ry), line (x1,y1,x2,y2) или text. " +
          "Координаты x,y и размеры 0..1, color HEX, анимация fromX,toX,fromY,toY. Сохрани сюжет, цвета и движение. " +
          "Формат " + options.format + ", стиль " + (options.style || "2D") + ", субтитры " + (options.captions ? "да" : "нет") +
          ". Задание: " + options.idea,
        attachmentData: request.attachmentData, history: [],
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)])
      });
      signal.throwIfAborted();
      const text = String(plan.reply || "");
      const { scenes } = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
      if (!Array.isArray(scenes) || scenes.length !== 2 || scenes.some(scene =>
        !Array.isArray(scene.layers) || !scene.layers.length || scene.layers.length > 80 ||
        scene.layers.some(layer => !["circle","rect","ellipse","line","text"].includes(layer.type)))) {
        throw Error("Некорректный план 2D");
      }
      const [width, height] = options.format === "16:9" ? [1280,720] : options.format === "1:1" ? [720,720] : [720,1280];
      status.textContent = "Рендер видео…";
      ids = [];
      for (const [i, scene] of scenes.entries()) {
        ids.push(await execute("video_render", {
          width, height, fps: 24, filename: "segment_" + i + ".mp4",
          scenes: [{ duration: i ? 7 : 8, background: scene.background, layers: scene.layers }]
        }));
      }
    }
    status.textContent = "Сборка MP4…";
    await execute("ffmpeg_process", { operation: "concat", inputs: ids, output: "sirena.mp4" });
  }

  function compatible(a, b) {
    return ["width", "height", "fps"].every(k => a.args[k] === b.args[k]);
  }

  async function execute(name, args) {
    signal.throwIfAborted();
    const toolSignal = AbortSignal.any([signal, AbortSignal.timeout(110000)]);
    const ui = job.ui;
    let id;
    await handleMultiAiToolRequest({ type: "tool_request", name, arguments: args }, {
      ...ui, payload: {}, gateId: "animations", videoJob: job, signal: toolSignal,
      isActive: () => !toolSignal.aborted && output.isConnected,
      sendToolResult: (_, success, raw) => { if (success) id = JSON.parse(raw).file_id; }
    });
    toolSignal.throwIfAborted();
    if (!id) throw Error("Ошибка обработки MP4");
    return id;
  }
  return job;
}
