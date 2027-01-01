"use strict";

/* ---------- FFmpeg.wasm: локальная обработка вложенных медиафайлов ---------- */
let sirenaFFmpeg = null;
let sirenaFFmpegInit = null;
let sirenaFFmpegProgressHandler = null;

const SIRENA_FFMPEG_INIT_TIMEOUT_MS = 120000;
const SIRENA_FFMPEG_CORE_MAX_BYTES = 40 * 1024 * 1024;

function sirenaFFmpegAbortReason(signal) {
  return signal.reason || new DOMException("Stopped", "AbortError");
}

// Dynamic import cannot be cancelled by browser APIs. Stop waiting immediately,
// and suppress late results. No late module can create a worker after cancellation.
function sirenaFFmpegAwait(promise, signal) {
  return new Promise((resolve, reject) => {
    const finish = (fn, value) => { signal.removeEventListener("abort", abort); fn(value); };
    const abort = () => finish(reject, sirenaFFmpegAbortReason(signal));
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise).then(v => finish(resolve, v), e => finish(reject, e));
    if (signal.aborted) abort();
  });
}

function loadSirenaFFmpegModule() {
  return import("https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js");
}

async function sirenaToBlobURL(url, mimeType, signal, urls) {
  signal.throwIfAborted();
  let response;
  try {
    response = await sirenaFFmpegAwait(fetch(url, {
      mode: "cors", credentials: "omit", redirect: "error", signal
    }), signal);
  } catch (error) {
    signal.throwIfAborted();
    throw new Error("Не удалось скачать компонент FFmpeg. Проверьте соединение и попробуйте снова.", { cause: error });
  }
  if (!response.ok) throw new Error("Не удалось загрузить компонент FFmpeg: HTTP " + response.status);
  const length = Number(response.headers.get("content-length"));
  if (length > SIRENA_FFMPEG_CORE_MAX_BYTES) throw new Error("Компонент FFmpeg превышает лимит загрузки.");
  const data = await sirenaFFmpegAwait(response.arrayBuffer(), signal);
  signal.throwIfAborted();
  if (!data.byteLength || data.byteLength > SIRENA_FFMPEG_CORE_MAX_BYTES) throw new Error("Компонент FFmpeg пуст или превышает лимит загрузки.");
  const blobURL = URL.createObjectURL(new Blob([data], { type: mimeType }));
  urls.push(blobURL);
  return blobURL;
}

async function initializeSirenaFFmpeg(signal) {
  const controller = new AbortController();
  const localSignal = controller.signal;
  const abort = () => controller.abort(sirenaFFmpegAbortReason(signal));
  const timer = setTimeout(() => controller.abort(new Error("Загрузка FFmpeg заняла слишком много времени. Проверьте соединение и попробуйте снова.")), SIRENA_FFMPEG_INIT_TIMEOUT_MS);
  const urls = [];
  let engine = null, loaded = false;
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  try {
    localSignal.throwIfAborted();
    let module;
    try { module = await sirenaFFmpegAwait(loadSirenaFFmpegModule(), localSignal); }
    catch (error) {
      localSignal.throwIfAborted();
      throw new Error("Не удалось загрузить FFmpeg. Проверьте доступ к CDN и обновите страницу перед повтором.", { cause: error });
    }
    localSignal.throwIfAborted();
    const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
    // Download sequentially: don't leave a second download or untracked Blob
    // running after the first failure; retain only one copy per resource.
    const coreURL = await sirenaToBlobURL(coreBase + "/ffmpeg-core.js", "text/javascript", localSignal, urls);
    const wasmURL = await sirenaToBlobURL(coreBase + "/ffmpeg-core.wasm", "application/wasm", localSignal, urls);
    localSignal.throwIfAborted();
    engine = new module.FFmpeg();
    const classWorkerURL = new URL("./ffmpeg-worker.js", window.location.href).href;
    try { await sirenaFFmpegAwait(engine.load({ coreURL, wasmURL, classWorkerURL }), localSignal); }
    catch (error) {
      localSignal.throwIfAborted();
      throw new Error("Не удалось запустить FFmpeg. Попробуйте снова или освободите память браузера.", { cause: error });
    }
    localSignal.throwIfAborted();
    engine.on("progress", event => {
      if (sirenaFFmpeg === engine && typeof sirenaFFmpegProgressHandler === "function") sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
    });
    sirenaFFmpeg = engine;
    loaded = true;
    return engine;
  } finally {
    // load() resolves after the worker has instantiated its WASM core. On successful
    // initialization it no longer needs the JS/WASM Blob addresses; on failure the
    // whole worker must die before releasing its resources.
    if (!loaded && engine) { try { engine.terminate(); } catch (_) {} }
    controller.abort();
    for (const url of urls) URL.revokeObjectURL(url);
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

// Media jobs are serialized by the shared queue. The current job owns the
// initialization signal; aborted/failed startup never caches a rejected engine.
async function ensureSirenaFFmpeg(onProgress, signal) {
  signal?.throwIfAborted();
  sirenaFFmpegProgressHandler = onProgress || null;
  if (!sirenaFFmpegInit) {
    sirenaFFmpegInit = initializeSirenaFFmpeg(signal).catch(error => {
      sirenaFFmpeg = null;
      sirenaFFmpegInit = null;
      sirenaFFmpegProgressHandler = null;
      throw error;
    });
  }
  const engine = await sirenaFFmpegInit;
  signal?.throwIfAborted();
  return engine;
}

/** Abort an in-flight encode by stopping its isolated worker, not just its JS
 * promise. The media queue waits for this call; a later job reloads the engine
 * rather than inheriting temp files or a still-running encode. */
async function execSirenaFFmpeg(engine,args,timeout,signal){
  signal?.throwIfAborted();
  if(!signal)return engine.exec(args,timeout);
  return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(fn,value)=>{
      if(settled)return;
      settled=true;signal.removeEventListener("abort",abort);fn(value);
    };
    function abort(){
      try{if(typeof engine.terminate==="function")engine.terminate();}catch(_){}
      if(sirenaFFmpeg===engine){sirenaFFmpeg=null;sirenaFFmpegInit=null;sirenaFFmpegProgressHandler=null;}
      finish(reject,signal.reason||new DOMException("Stopped","AbortError"));
    }
    signal.addEventListener("abort",abort,{once:true});
    if(signal.aborted){abort();return;}
    try{Promise.resolve(engine.exec(args,timeout)).then(v=>finish(resolve,v),e=>finish(reject,e));}
    catch(error){finish(reject,error);}
  });
}
