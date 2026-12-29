"use strict";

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
