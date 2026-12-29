"use strict";

let sirenaPythonWorker = null;
let sirenaPythonInit = null;
let sirenaPythonQueue = Promise.resolve();
let sirenaPythonPending = new Map();
let sirenaPythonSequence = 0;

function resetSirenaPythonWorker(reason = "Python Runner перезапущен.") {
  if (sirenaPythonWorker) {
    try { sirenaPythonWorker.terminate(); } catch (_) {}
  }
  sirenaPythonWorker = null;
  sirenaPythonInit = null;
  for (const [id, item] of sirenaPythonPending) {
    clearTimeout(item.timer);
    item.reject(new Error(reason));
    sirenaPythonPending.delete(id);
  }
}

function ensureSirenaPythonWorker() {
  if (sirenaPythonWorker && sirenaPythonInit) return sirenaPythonInit;
  const worker = new Worker(new URL("./python-worker.js", window.location.href));
  sirenaPythonWorker = worker;
  sirenaPythonInit = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resetSirenaPythonWorker("Python runtime не загрузился за 24 секунды.");
      reject(new Error("Python runtime не загрузился за 24 секунды."));
    }, 24000);
    worker.onmessage = event => {
      const data = event.data || {};
      if (data.type === "ready" && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(true);
        return;
      }
      if (data.type === "init_error" && !settled) {
        settled = true;
        clearTimeout(timer);
        const error = new Error(data.error || "Не удалось загрузить Pyodide.");
        resetSirenaPythonWorker(error.message);
        reject(error);
        return;
      }
      if (data.type === "result" && data.id) {
        const pending = sirenaPythonPending.get(data.id);
        if (!pending) return;
        sirenaPythonPending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.success) pending.resolve(String(data.output || "").slice(0, 12000));
        else pending.reject(new Error([data.error, data.output].filter(Boolean).join("\n").slice(0, 2200)));
      }
    };
    worker.onerror = event => {
      const error = new Error(event.message || "Python Worker crashed.");
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
      resetSirenaPythonWorker(error.message);
    };
    worker.postMessage({ type: "init" });
  });
  return sirenaPythonInit;
}

function runSirenaPythonForAgent(code) {
  const run = async () => {
    if (typeof code !== "string" || !code.trim() || code.length > 12000) throw new Error("Некорректный Python-код или превышен лимит 12000 символов.");
    await ensureSirenaPythonWorker();
    const worker = sirenaPythonWorker;
    if (!worker) throw new Error("Python Worker недоступен.");
    const id = "py-" + (++sirenaPythonSequence) + "-" + Date.now();
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        sirenaPythonPending.delete(id);
        resetSirenaPythonWorker("Python-код превысил лимит времени и Worker был остановлен.");
        reject(new Error("Python-код выполнялся дольше 12 секунд. Worker остановлен."));
      }, 12000);
      sirenaPythonPending.set(id, { resolve, reject, timer });
      worker.postMessage({ type: "run", id, code });
    });
  };
  const task = sirenaPythonQueue.then(run, run);
  sirenaPythonQueue = task.catch(() => {});
  return task;
}
