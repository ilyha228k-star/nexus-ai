/* MCP connection persistence and runtime state */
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
