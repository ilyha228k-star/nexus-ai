/* SIRENA Python Runner worker — Pyodide executes in a dedicated Worker. */
"use strict";

let pyodide = null;
let pyodideLoading = null;
let initializationOutput = "";

async function initializePython() {
  if (pyodide) return pyodide;
  if (pyodideLoading) return pyodideLoading;
  pyodideLoading = (async () => {
    const version = "0.27.7";
    const indexURL = "https://cdn.jsdelivr.net/pyodide/v" + version + "/full/";
    importScripts(indexURL + "pyodide.js");
    const runtime = await loadPyodide({
      indexURL,
      stdout: text => { initializationOutput += String(text); },
      stderr: text => { initializationOutput += String(text); }
    });
    pyodide = runtime;
    return runtime;
  })();
  return pyodideLoading;
}

self.onmessage = async event => {
  const data = event.data || {};
  if (data.type === "init") {
    try {
      await initializePython();
      self.postMessage({ type: "ready", output: initializationOutput.slice(0, 2000) });
    } catch (error) {
      self.postMessage({ type: "init_error", error: String(error && error.message || error) });
    }
    return;
  }
  if (data.type !== "run" || !data.id) return;
  try {
    const runtime = await initializePython();
    runtime.globals.set("sirena_user_code", String(data.code || ""));
    const outputProxy = await runtime.runPythonAsync("import ast\nimport io\nimport contextlib\n_sirena_tree = ast.parse(sirena_user_code)\n_sirena_last_result = None\nif _sirena_tree.body and isinstance(_sirena_tree.body[-1], ast.Expr):\n    _sirena_expr = _sirena_tree.body[-1].value\n    _sirena_tree.body[-1] = ast.Assign(targets=[ast.Name(id='_sirena_last_result', ctx=ast.Store())], value=_sirena_expr)\n    ast.fix_missing_locations(_sirena_tree)\nimport inspect\n_sirena_buffer = io.StringIO()\n_sirena_compiled = compile(_sirena_tree, '<sirena>', 'exec', flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)\nwith contextlib.redirect_stdout(_sirena_buffer), contextlib.redirect_stderr(_sirena_buffer):\n    _sirena_execution = eval(_sirena_compiled, globals())\n    if inspect.isawaitable(_sirena_execution):\n        await _sirena_execution\n_sirena_text = _sirena_buffer.getvalue()\nif _sirena_last_result is not None:\n    _sirena_text += repr(_sirena_last_result) + '\\n'\n_sirena_text");
    const output = outputProxy == null ? "" : (typeof outputProxy.toString === "function" ? outputProxy.toString() : String(outputProxy));
    if (outputProxy && typeof outputProxy.destroy === "function") outputProxy.destroy();
    self.postMessage({ type: "result", id: data.id, success: true, output: output.slice(0, 12000) });
  } catch (error) {
    self.postMessage({ type: "result", id: data.id, success: false, error: String(error && error.message || error) });
  }
};
