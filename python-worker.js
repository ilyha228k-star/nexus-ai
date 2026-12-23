/* SIRENA Python Runner — isolated browser Web Worker.
   Pyodide is loaded on demand. No DOM, cookies, localStorage or network access
   is exposed to Python after the runtime has initialized. */
let pyodideInstance = null;
let loadingPromise = null;
let activeOutput = null;

async function ensurePyodide() {
  if (pyodideInstance) return pyodideInstance;
  if (!loadingPromise) {
    loadingPromise = (async () => {
      importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js");
      const runtime = await loadPyodide({
        indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/"
      });
      // Disable network APIs once Pyodide and its runtime assets are loaded.
      self.fetch = () => Promise.reject(new Error("Network access is disabled in SIRENA Python Runner."));
      self.XMLHttpRequest = undefined;
      self.WebSocket = undefined;
      self.EventSource = undefined;
      self.importScripts = undefined;
      pyodideInstance = runtime;
      return runtime;
    })().catch(error => {
      loadingPromise = null;
      throw error;
    });
  }
  return loadingPromise;
}

self.onmessage = async event => {
  const data = event.data || {};
  if (data.type === "init") {
    try {
      await ensurePyodide();
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({ type: "init_error", error: String(error && error.message || error).slice(0, 500) });
    }
    return;
  }
  if (data.type !== "run") return;
  const id = String(data.id || "");
  const code = String(data.code || "");
  if (!id || !code.trim() || code.length > 12000) {
    self.postMessage({ type: "result", id, success: false, error: "Invalid Python request or code exceeds 12000 characters." });
    return;
  }
  let output = "";
  try {
    const pyodide = await ensurePyodide();
    activeOutput = text => {
      output += String(text);
      if (output.length > 12000) output = output.slice(0, 12000) + "\n[output truncated]";
    };
    pyodide.setStdout({ batched: text => activeOutput(text + "\n") });
    pyodide.setStderr({ batched: text => activeOutput(text + "\n") });
    const value = await pyodide.runPythonAsync(code);
    if (value !== undefined && value !== null) {
      let rendered = "";
      try { rendered = String(value); } catch (_) {}
      if (rendered && rendered !== "None") activeOutput((output ? "\n" : "") + rendered);
      if (value && typeof value.destroy === "function") value.destroy();
    }
    self.postMessage({ type: "result", id, success: true, output: output.slice(0, 12000) || "(код выполнен, вывода нет)" });
  } catch (error) {
    self.postMessage({ type: "result", id, success: false, output: output.slice(0, 9000), error: String(error && error.message || error).slice(0, 1800) });
  } finally {
    activeOutput = null;
  }
};
