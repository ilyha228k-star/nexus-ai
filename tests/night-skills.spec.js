const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
 await page.route("https://**", route => route.abort());
 await page.goto("/");
});
async function skills(page){
 await page.locator('[data-view="extensionsView"]').click();
 await page.locator('[data-extension-tab="skills"]').click();
}
async function mockAuth(page, uid="qa-user") {
 await page.evaluate(uid=>{
  sirenaAuth={currentUser:{uid,getIdToken:async()=>"fake-firebase-id-token"}};
  mcpLoadConnections();
 },uid);
}
async function mcp(page){
 await page.locator('[data-view="mcpHubView"]').click();
}
test("instruction skills are searchable, inspectable, actionable and persist", async ({page})=>{
 await skills(page);
 expect(await page.locator("#skillsGrid .skill-card").count()).toBeGreaterThan(12);
 await page.locator("#skillsSearch").fill("роблокс отладка");
 const card=page.locator('[data-skill-id="luau-debugger"]');
 await expect(card).toBeVisible();
 await card.locator("summary").click();
 await expect(card.locator("details")).toHaveAttribute("open","");
 await card.getByRole("button",{name:"Использовать"}).click();
 await expect(card.getByRole("button",{name:"Отключить"})).toHaveAttribute("aria-pressed","true");
 await page.locator("#skillsActiveOnly").click();
 await expect(page.locator("#skillsGrid .skill-card")).toHaveCount(1);
 expect(await page.evaluate(()=>buildSirenaRequestMessage("Проверка"))).toContain("НАВЫК: Luau Debugger");
 await page.reload();await skills(page);
 await expect(page.locator('[data-skill-id="luau-debugger"]')).toHaveClass(/active/);
 await page.locator("#skillsSearch").fill("");
 await page.locator("#createSkillBtn").click();
 await page.locator("#skillName").fill("QA custom");
 await page.locator("#skillInstructions").fill("Проверяй граничные случаи и записывай итог проверки.");
 await page.locator("#saveSkillBtn").click();
 const custom=page.locator("#skillsGrid .skill-card").filter({hasText:"QA custom"});
 await expect(custom).toBeVisible();
 await custom.getByRole("button",{name:"Использовать"}).click();
 await custom.getByRole("button",{name:"Изменить"}).click();
 await page.locator("#skillName").fill("QA edited");
 await page.locator("#saveSkillBtn").click();
 await expect(page.locator("#skillsGrid")).toContainText("QA edited");
 page.once("dialog",d=>d.accept());
 await page.locator("#skillsGrid .skill-card").filter({hasText:"QA edited"}).getByRole("button",{name:"Удалить"}).click();
 await expect(page.locator("#skillsGrid")).not.toContainText("QA edited");
 expect(await page.evaluate(()=>buildSirenaRequestMessage("Проверка"))).not.toContain("НАВЫК: QA edited");
});

test("catalog distinguishes guest MCP and preserves selected filters after rerender",async({page})=>{
 await skills(page);await page.locator('[data-extension-tab="plugins"]').click();
 await expect(page.locator('#pluginsGrid [data-plugin-kind="external"]')).toContainText("Требуется вход");
 await page.locator('[data-plugin-filter="external"]').click();
 await page.locator("#pluginsSearch").fill("MCP");
 await page.evaluate(()=>renderPlugins());
 await expect(page.locator("#pluginsGrid [data-plugin-kind='external']")).toBeVisible();
 await expect(page.locator("#pluginsGrid [data-plugin-kind='builtin']").first()).toBeHidden();
 await page.locator("#pluginsSearch").fill("несуществующий");
 await expect(page.locator("#pluginsEmpty")).toBeVisible();
});

test("MCP rejects private literal and reserved URLs before proxy request",async({page})=>{
 await mockAuth(page);
 await mcp(page);
 const bad=["http://example.com/mcp","https://127.0.0.1/mcp","https://2130706433/mcp","https://[::1]/mcp","https://localhost./mcp","https://foo.local./mcp","https://metadata.google.internal./mcp","https://example.com:8443/mcp","https://user:secret@example.com/mcp","https://example.com/mcp?token=secret","https://example.com/mcp#secret"];
 let requests=0;
 await page.route("**/mcp/proxy",route=>{requests++;return route.abort();});
 for(const url of bad){
  await page.locator("#mcpServerUrl").fill(url);
  await page.locator("#mcpConnectBtn").click();
  await expect(page.locator("#mcpStatus")).toContainText(/запрещены|запрещён|требуется HTTPS|Разрешён|публичное/);
 }
 expect(requests).toBe(0);
 expect(await page.evaluate(()=>mcpValidatePublicUrl("https://example.com./mcp"))).toBe("https://example.com/mcp");
});

test("MCP connects, confirms schema-valid calls, redacts tokens and disconnects",async({page})=>{
 await mockAuth(page);await mcp(page);
 const token="qa-external-secret";
 const requests=[];
 await page.route("**/mcp/proxy",async route=>{
  if(route.request().method()==="OPTIONS")return route.fulfill({status:200,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"}});
  const body=route.request().postDataJSON();requests.push(body);
  const result=body.action==="connect"?{success:true,action:"connect",sessionId:"session-1",protocolVersion:"2025-03-26",instructions:"Demo "+token,serverInfo:{name:"QA MCP"},tools:[
   {name:"echo",description:"Echo "+token,inputSchema:{type:"object",required:["text"],properties:{text:{type:"string",minLength:1}},additionalProperties:false}},
   {name:"echo",description:"Duplicate",inputSchema:{}},{name:"unsafe tool!",description:"Invalid"}
  ]}:{success:true,result:{content:[{type:"text",text:body.arguments.text+" "+token}]}};
  return route.fulfill({json:result,headers:{"Access-Control-Allow-Origin":"*"}});
 });
 await page.locator("#mcpServerName").fill("Test MCP");
 await page.locator("#mcpServerUrl").fill("https://example.com/mcp");
 await page.locator("#mcpServerToken").fill(token);
 await page.locator("#mcpConnectBtn").click();
 await expect(page.locator("#mcpStatus")).toContainText("Подключено: Test MCP");
 await expect(page.locator("#mcpServerToken")).toHaveValue("");
 await expect(page.locator("#mcpToolSelect option")).toHaveCount(1);
 await expect(page.locator("#mcpToolDescription")).toContainText("Обязательные поля: text");
 await expect(page.locator("#mcpResult")).not.toContainText(token);
 await expect(page.locator("#mcpToolDescription")).not.toContainText(token);
 expect(await page.evaluate(()=>localStorage.getItem(mcpScopeKey()))).not.toContain(token);
 expect(await page.evaluate(()=>localStorage.getItem(mcpScopeKey()))).not.toContain("session-1");
 expect(await page.evaluate(()=>localStorage.getItem(mcpScopeKey()))).not.toContain("inputSchema");
 await page.locator("#mcpToolArgs").fill("{}");
 await page.locator("#mcpCallBtn").click();
 await expect(page.locator("#mcpStatus")).toContainText("обязательные поля");
 expect(requests).toHaveLength(1);
 await page.locator("#mcpToolArgs").fill('{"text":"hello"}');
 page.once("dialog",d=>d.dismiss());
 await page.locator("#mcpCallBtn").click();
 expect(requests).toHaveLength(1);
 page.once("dialog",d=>d.accept());
 await page.locator("#mcpCallBtn").click();
 await expect(page.locator("#mcpResult")).toContainText("hello");
 await expect(page.locator("#mcpResult")).not.toContainText(token);
 expect(requests.at(-1)).toMatchObject({action:"call",toolName:"echo",arguments:{text:"hello"},token});
 await page.locator("#mcpDisconnectBtn").click();
 await expect(page.locator("#mcpCallBtn")).toBeDisabled();
 await expect(page.locator("#mcpActiveCount")).toHaveText("0");
 expect(await page.evaluate(()=>mcpRuntime.size)).toBe(0);
 await page.locator("#mcpReconnectBtn").click();
 await expect(page.locator("#mcpStatus")).toContainText("Введи Bearer token");
});

test("MCP ignores a pending connection following an account switch",async({page})=>{
 await mockAuth(page,"first");
 await mcp(page);
 let release,received;
 const requestReady=new Promise(resolve=>received=resolve);
 await page.route("**/mcp/proxy",async route=>{
  received();
  await new Promise(resolve=>release=resolve);
  try{await route.fulfill({json:{success:true,tools:[],serverInfo:{name:"stale"}},headers:{"Access-Control-Allow-Origin":"*"}});}catch(_){}
 });
 await page.locator("#mcpServerUrl").fill("https://example.com/mcp");
 await page.locator("#mcpConnectBtn").click();
 await requestReady;
 await page.evaluate(()=>{sirenaAuth.currentUser={uid:"second",getIdToken:async()=>"second-id"};mcpResetRuntime();mcpLoadConnections();});
 release();
 await expect(page.locator("#mcpActiveCount")).toHaveText("0");
 expect(await page.evaluate(()=>mcpRuntime.size)).toBe(0);
 expect(await page.evaluate(()=>mcpConnections.some(x=>x.name==="stale"))).toBe(false);
});

test("MCP rejects unknown fields even when a closed schema omits properties",async({page})=>{
 const result=await page.evaluate(()=>{
  const schema={type:"object",additionalProperties:false};
  mcpValidateArguments({},schema);
  try {mcpValidateArguments({unexpected:1},schema);return "accepted"} catch(e){return e.message;}
 });
 expect(result).toContain("Неизвестное поле");
});
