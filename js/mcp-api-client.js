/* Authenticated MCP proxy client */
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
