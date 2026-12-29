"use strict";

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
  const cc=$("mcpConnectionCount"),tc=$("mcpToolCount"),ac=$("mcpActiveCount");
  if(cc)cc.textContent=mcpConnections.length;
  if(tc)tc.textContent=mcpConnections.reduce((n,item)=>n+(Array.isArray(item.tools)?item.tools.length:0),0);
  if(ac)ac.textContent=mcpConnections.filter(item=>mcpRuntime.has(item.id)).length;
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
