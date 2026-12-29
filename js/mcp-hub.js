/* =========================
   REMOTE MCP HUB
========================= */
const MCP_STORAGE_KEY = "sirena_mcp_connections_v1";
const mcpRuntime = new Map();
let mcpConnections = [];
function mcpLoadConnections() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MCP_STORAGE_KEY) || "[]");
    mcpConnections = Array.isArray(parsed) ? parsed.filter(x => x && typeof x.id === "string" && typeof x.url === "string") : [];
  } catch (_) { mcpConnections = []; }
  mcpRenderConnections();
}
function mcpSaveConnections() {
  try {
    localStorage.setItem(MCP_STORAGE_KEY, JSON.stringify(mcpConnections.map(({id,name,url,tools,serverInfo,protocolVersion}) => ({id,name,url,tools,serverInfo,protocolVersion}))));
  } catch (_) { mcpSetStatus("Не удалось сохранить список подключений в браузере.", true); }
  renderPlugins();
}
function mcpSetStatus(message, error = false) {
  const node = $("mcpStatus");
  if (node) { node.textContent = message; node.style.color = error ? "#ff8290" : "var(--muted)"; }
}
function mcpSelected() {
  return mcpConnections.find(item => item.id === $("mcpServerSelect")?.value) || null;
}
function mcpRenderConnections() {
  const select = $("mcpServerSelect");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  if (!mcpConnections.length) {
    const option = document.createElement("option"); option.value = ""; option.textContent = "Пока нет подключений"; select.appendChild(option);
  } else {
    mcpConnections.forEach(server => {
      const option = document.createElement("option"); option.value = server.id; option.textContent = server.name || server.url; select.appendChild(option);
    });
    if (mcpConnections.some(x => x.id === previous)) select.value = previous;
  }
  mcpUpdateSelected();
}
function mcpRenderTools(server) {
  const select = $("mcpToolSelect");
  select.replaceChildren();
  const tools = Array.isArray(server?.tools) ? server.tools : [];
  if (!tools.length) {
    const option = document.createElement("option"); option.value = ""; option.textContent = "Сервер не предоставил инструменты"; select.appendChild(option);
  } else {
    tools.forEach(tool => {
      const option = document.createElement("option"); option.value = tool.name; option.textContent = tool.name; select.appendChild(option);
    });
  }
  select.disabled = !tools.length;
  $("mcpToolArgs").disabled = !tools.length;
  $("mcpCallBtn").disabled = !tools.length || !mcpRuntime.has(server?.id);
  mcpUpdateToolDescription();
}
function mcpUpdateSelected() {
  const server = mcpSelected();
  $("mcpReconnectBtn").disabled = !server;
  $("mcpRemoveBtn").disabled = !server;
  if (!server) {
    $("mcpServerDetails").textContent = "Нет активного подключения.";
    mcpRenderTools(null);
    return;
  }
  const active = mcpRuntime.has(server.id);
  $("mcpServerDetails").textContent = (server.serverInfo?.name || server.name || "MCP-сервер") + " · " + server.url + " · " + (active ? "сессия активна" : "сохранено, требуется переподключение");
  mcpRenderTools(server);
}
function mcpUpdateToolDescription() {
  const server = mcpSelected();
  const tool = server?.tools?.find(item => item.name === $("mcpToolSelect").value);
  $("mcpToolDescription").textContent = tool ? (tool.description || "Описание не предоставлено.") + "\n\nСхема аргументов:\n" + JSON.stringify(tool.inputSchema || {}, null, 2) : "Описание инструмента появится здесь.";
  if (tool && $("mcpToolArgs").value.trim() === "{}") {
    const schema = tool.inputSchema || {};
    const props = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
    const defaults = {};
    Object.entries(props).forEach(([key, value]) => {
      if (value && value.type === "string") defaults[key] = "";
      else if (value && value.type === "boolean") defaults[key] = false;
      else if (value && value.type === "array") defaults[key] = [];
      else if (value && value.type === "object") defaults[key] = {};
    });
    $("mcpToolArgs").value = JSON.stringify(defaults, null, 2);
  }
}
async function mcpPost(payload) {
  if (!sirenaAuth?.currentUser) throw new Error("Для использования MCP Hub сначала войди в аккаунт SIRENA.");
  const idToken = await sirenaAuth.currentUser.getIdToken();
  const response = await fetch(API_BASE + "/mcp/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + idToken },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "MCP запрос завершился ошибкой.");
  return data;
}
async function mcpConnect(url, name, token, existingId) {
  const button = $("mcpConnectBtn");
  button.disabled = true;
  button.textContent = "Подключаем...";
  mcpSetStatus("Проверяю HTTPS, запускаю MCP initialize и запрашиваю tools/list…");
  try {
    const data = await mcpPost({ action: "connect", url, token });
    const id = existingId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    const server = {
      id, name: name || data.serverInfo?.name || new URL(url).hostname,
      url, tools: data.tools || [], serverInfo: data.serverInfo || {},
      protocolVersion: data.protocolVersion || "2025-03-26"
    };
    mcpConnections = mcpConnections.filter(item => item.id !== id);
    mcpConnections.push(server);
    mcpRuntime.set(id, { sessionId: data.sessionId || null, protocolVersion: server.protocolVersion, token: token || "" });
    mcpSaveConnections();
    mcpRenderConnections();
    $("mcpServerSelect").value = id;
    $("mcpServerName").value = server.name;
    $("mcpServerUrl").value = url;
    $("mcpServerToken").value = "";
    mcpUpdateSelected();
    mcpSetStatus("Подключено: " + server.name + ". Найдено инструментов: " + server.tools.length + ". Токен не сохранён.");
    $("mcpResult").textContent = data.instructions || "Сервер готов. Выбери инструмент, изучи аргументы и подтверди его запуск.";
  } catch (error) {
    mcpSetStatus("Не удалось подключить: " + error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Проверить и подключить";
  }
}
$("mcpConnectBtn")?.addEventListener("click", () => {
  const url = $("mcpServerUrl").value.trim();
  const name = $("mcpServerName").value.trim();
  const token = $("mcpServerToken").value.trim();
  if (!url) { mcpSetStatus("Вставь MCP URL.", true); return; }
  mcpConnect(url, name, token, mcpSelected()?.url === url ? mcpSelected().id : null);
});
$("mcpClearFormBtn")?.addEventListener("click", () => {
  $("mcpServerName").value = ""; $("mcpServerUrl").value = ""; $("mcpServerToken").value = "";
});
$("mcpServerSelect")?.addEventListener("change", mcpUpdateSelected);
$("mcpToolSelect")?.addEventListener("change", () => {
  $("mcpToolArgs").value = "{}";
  mcpUpdateToolDescription();
});
$("mcpReconnectBtn")?.addEventListener("click", () => {
  const server = mcpSelected(); if (!server) return;
  $("mcpServerName").value = server.name;
  $("mcpServerUrl").value = server.url;
  $("mcpServerToken").focus();
  mcpSetStatus("Введи Bearer token, если он нужен, затем нажми «Проверить и подключить». Пустое поле означает подключение без токена.");
});
$("mcpRemoveBtn")?.addEventListener("click", () => {
  const server = mcpSelected(); if (!server) return;
  if (!confirm("Удалить подключение «" + server.name + "» из SIRENA?")) return;
  mcpRuntime.delete(server.id);
  mcpConnections = mcpConnections.filter(item => item.id !== server.id);
  mcpSaveConnections(); mcpRenderConnections();
  mcpSetStatus("Подключение удалено из этого браузера.");
});
$("mcpCallBtn")?.addEventListener("click", async () => {
  const server = mcpSelected();
  const runtime = server && mcpRuntime.get(server.id);
  const tool = server?.tools?.find(item => item.name === $("mcpToolSelect").value);
  if (!server || !tool || !runtime) { mcpSetStatus("Переподключи MCP-сервер перед вызовом инструмента.", true); return; }
  let args;
  try {
    args = JSON.parse($("mcpToolArgs").value || "{}");
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Аргументы должны быть JSON-объектом.");
  } catch (error) { mcpSetStatus("Ошибка JSON: " + error.message, true); return; }
  const confirmation = "Разрешить MCP-серверу «" + server.name + "» выполнить инструмент «" + tool.name + "»?\n\n" + (tool.description || "Описание отсутствует.") + "\n\nАргументы:\n" + JSON.stringify(args, null, 2).slice(0, 1800);
  if (!confirm(confirmation)) return;
  const button = $("mcpCallBtn");
  button.disabled = true; button.textContent = "Выполняется…";
  $("mcpResult").textContent = "Ожидаю ответ MCP-сервера…";
  try {
    const data = await mcpPost({
      action: "call", url: server.url, token: runtime.token,
      sessionId: runtime.sessionId, protocolVersion: runtime.protocolVersion,
      toolName: tool.name, arguments: args
    });
    const output = JSON.stringify(data.result, null, 2);
    $("mcpResult").textContent = output.length > 30000 ? output.slice(0, 30000) + "\n[результат сокращён]" : output;
    mcpSetStatus("Инструмент «" + tool.name + "» выполнен. Проверь результат перед дальнейшими действиями.");
  } catch (error) {
    $("mcpResult").textContent = error.message;
    mcpSetStatus("Ошибка вызова MCP-инструмента: " + error.message, true);
  } finally {
    button.disabled = !mcpRuntime.has(server.id);
    button.textContent = "Выполнить инструмент";
  }
});
mcpLoadConnections();
renderPlugins();
