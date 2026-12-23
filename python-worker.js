let pyodide = null;
self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === "init") {
    try {
      importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js");
      pyodide = await loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/" });
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({ type: "error", error: String(error && error.message || error) });
    }
    return;
  }
  if (data.type === "run") {
    if (!pyodide) { self.postMessage({ type: "error", error: "Python runtime ещё не готов." }); return; }
    try {
      let output = "";
      pyodide.setStdout({ batched: text => { output += text + "\n"; } });
      pyodide.setStderr({ batched: text => { output += "[stderr] " + text + "\n"; } });
      const result = await pyodide.runPythonAsync(data.code);
      if (result !== undefined && result !== null) output += String(result) + "\n";
      self.postMessage({ type: "result", output: output.slice(0, 30000) || "Выполнено без вывода." });
    } catch (error) {
      self.postMessage({ type: "error", error: String(error && error.message || error).slice(0, 5000) });
    }
  }
};