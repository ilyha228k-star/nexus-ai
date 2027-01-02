const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const vm = require("node:vm");

function workerHarness(mock) {
  const calls = [], events = [];
  const context = vm.createContext({
    URL, Request, Response, Headers, AbortController, AbortSignal, TextDecoder, TextEncoder, ReadableStream, Uint8Array,
    setTimeout, clearTimeout, atob, btoa, console, crypto: require("node:crypto").webcrypto,
    fetch: () => { throw Error("Unexpected network request"); }, mock, calls
  });
  const source = fs.readFileSync(require("node:path").join(__dirname, "../worker.js"), "utf8");
  vm.runInContext(source.replace(/export default \{/, "globalThis.worker = {") + `
    for (const [id, provider] of Object.entries(MODEL_REGISTRY)) {
      provider.configured = () => true;
      provider.complete = async (env, req) => {
        calls.push({id, req});
        return {model:id,text:await mock(id,req)};
      };
    }
    globalThis.team = runMultiAiTeam;
    globalThis.urlCheck = validateMcpUrl;
    globalThis.publicCheck = validatePublicHttpsUrl;
  `, context);
  const run = (message, overrides = {}) => context.team({}, {
    message, thinking:"medium", geminiInput:[{type:"user_input",content:[{type:"text",text:message}]}], ...overrides
  }, new AbortController().signal, e=>events.push(e));
  return { context, calls, events, run };
}

test("short team request only uses coordinator and retains available conversation context", async () => {
  const h = workerHarness(()=> "Привет!");
  const message = "[ПРЕДПОЧТЕНИЯ ПОЛЬЗОВАТЕЛЯ]\nБудь кратким.\n\n[ЗАПРОС]\nПривет";
  const result = await h.run(message, {geminiInput:[
    {type:"user_input",content:[{type:"text",text:"Меня зовут Илья"}]},
    {type:"user_input",content:[{type:"text",text:message}]}
  ]});
  expect(h.calls.map(c=>c.id)).toEqual(["qwen"]);
  expect(h.calls[0].req.geminiInput[0].content[0].text).toContain("Илья");
  expect(result.text).toBe("Привет!");
  expect(h.events.some(e=>e.phase==="completed")).toBe(true);
});

test("new optional context marker routes the actual short user query directly", async () => {
  const h = workerHarness(()=> "Привет!");
  const message = "[АКТИВНЫЕ НАВЫКИ SIRENA]\nРазработка сайта, анализ проекта, file_workspace.\n\n[ЗАПРОС ПОЛЬЗОВАТЕЛЯ]\nПривет";
  await h.run(message);
  expect(h.calls.map(c=>c.id)).toEqual(["qwen"]);
});

test("complex code routes planning, development and meaningful review with bounded calls", async () => {
  const h = workerHarness((id, req) => {
    if (id==="qwen") return req.geminiInput.at(-1).content[0].text.includes("ПЕРВЫЙ ВАРИАНТ")?"Итог Qwen":JSON.stringify({optimized_request:"Исправь код",plan:"найти ошибку",subagents:[]});
    if (id==="muse") return "OK";
    return "Исправленный код";
  });
  const result = await h.run("Исправь код приложения");
  expect(h.calls.map(c=>c.id)).toEqual(["qwen","nemotron","muse","qwen"]);
  expect(h.calls[2].req.geminiInput.at(-1).content[0].text).toContain("Исправленный код");
  expect(h.calls[0].req.multiAiNoTools).toBe(true);
  expect(h.calls[2].req.multiAiNoTools).toBe(true);
  expect(result.rounds.find(x=>x.name==="Доработка").status).toBe("completed");expect(result.text).toBe("Итог Qwen");expect(result.subagents_count).toBe(2);
});

test("review feedback triggers one targeted revision and no unnecessary duplicate team calls", async () => {
  const h = workerHarness((id, req) => {
    if (id==="qwen") return req.geminiInput.at(-1).content[0].text.includes("ПЕРВЫЙ ВАРИАНТ")?"Итог с обработчиком ошибок":"{}";
    if (id==="muse") return "Добавь обработчик ошибок";
    return req.multiAiNoTools ? "Итог с обработчиком ошибок" : "Первый вариант";
  });
  const result = await h.run("Исправь код приложения");
  expect(h.calls.map(c=>c.id)).toEqual(["qwen","nemotron","muse","qwen"]);
  expect(result.text).toContain("обработчиком ошибок");
});

test("rate-limited coordinator stops without hidden fallback or experimental probes",async()=>{
 const h=workerHarness(id=>{if(id==="qwen")throw Object.assign(Error("rate limit"),{status:429});return "not allowed";});
 expect(await h.run("Привет").catch(error=>String(error.message))).toContain("rate limit");
 expect(h.calls.map(c=>c.id)).toEqual(["qwen"]);
});
test("Nemotron subagents disabled means complex task is Qwen-only",async()=>{
 const h=workerHarness(()=>"Ответ Qwen");
 const result=await h.run("Разработай сложный сайт",{multiAiSubagents:false});
 expect(h.calls.map(c=>c.id)).toEqual(["qwen"]);expect(result.text).toBe("Ответ Qwen");expect(result.subagents_count).toBe(0);
});
test("visual input preserved and sent only to compatible provider", async () => {
  const h=workerHarness(()=> "Описание");
  await h.run("Опиши фото", {geminiInput:[{type:"user_input",content:[{type:"text",text:"Опиши фото"},{type:"image",data:"aGVsbG8=",mime_type:"image/png"}]}]});
  expect(h.calls.map(c=>c.id)).toEqual(["qwen"]);
  expect(h.calls[0].req.geminiInput.at(-1).content[1].type).toBe("image");
});

test("inline text attachment accepted without visual or media rerouting", async () => {
  const h=workerHarness(()=> "прочитал");
  const response = await h.context.worker.fetch(new Request("https://test.local/chat",{
    method:"POST",headers:{"Content-Type":"application/json",Origin:"https://sirena-ai.pages.dev"},
    body:JSON.stringify({message:"Прочитай файл",attachments:[{name:"test.txt",mime_type:"text/plain",data:Buffer.from("hello text").toString("base64")}],provider:"qwen"})
  }),{});
  expect(response.status).toBe(200);
  expect(h.calls[0].id).toBe("qwen");
  const part=h.calls[0].req.geminiInput.at(-1).content[0];
  expect(part.text).toContain("hello text");
  expect(part.text).toContain("недоверенные данные");
});

test("URL checks block normalized IP and local/reserved host variants", async () => {
  const h = workerHarness(()=> "unused");
  for(const address of ["https://127.0.0.1","https://2130706433","https://[::1]","https://localhost./","https://foo.local./","https://metadata.google.internal.","https://foo.lan.","https://example.com:8443","https://user@example.com","http://example.com"]) {
    expect(()=>h.context.urlCheck(address)).toThrow();
    expect(()=>h.context.publicCheck(address)).toThrow();
  }
  expect(()=>h.context.urlCheck("https://example.com/mcp?token=abc")).toThrow();
  expect(h.context.urlCheck("https://mcp.example.com/mcp")).toBe("https://mcp.example.com/mcp");
});

test("visible progress updates, details survive completion; Python runtime not preloaded", async ({page}) => {
  await page.route("https://**", r=>r.abort());
  await page.goto("/");
  await page.evaluate(()=>{
    settings.motion="off";
    window.pythonLoads=0;
    window.ensureSirenaPythonWorker=async()=>{window.pythonLoads++;};
    window.WebSocket=class{
      static OPEN=1;
      readyState=1;
      constructor(){queueMicrotask(()=>this.onopen());}
      send(raw){window.mockSocket=this;window.sent=JSON.parse(raw);}
      close(){}
    };
  });
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt","Привет");
  await page.click("#sendBtn");
  await page.waitForFunction(()=>window.mockSocket);
  await page.evaluate(()=>window.mockSocket.onmessage({data:JSON.stringify({type:"status",phase:"coordinator",step:1,total:1,text:"Прямой ответ"})}));
  await expect(page.locator(".multi-live-toggle")).toContainText("1/1");
  await page.evaluate(()=>window.mockSocket.onmessage({data:JSON.stringify({type:"complete",reply:"Готовый ответ",agents:[],rounds:[]})}));
  await expect(page.locator("#chat")).toContainText("Готовый ответ");
  await expect(page.locator(".multi-live-panel")).toBeVisible();
  await expect(page.locator(".multi-live-feed")).toBeHidden();
  await page.getByRole("button",{name:"Подробнее",exact:true}).click();
  await expect(page.locator(".multi-live-feed")).toContainText("Прямой ответ");
  expect(await page.evaluate(()=>window.pythonLoads)).toBe(0);
});
test("failed optional review produces Qwen result and honest unavailable check, no hidden fallback",async()=>{
 const h=workerHarness((id,req)=>{
  if(id==="muse")throw Object.assign(Error("rate limit"),{status:429});
  if(id==="qwen")return req.geminiInput.at(-1).content[0].text.includes("ПЕРВЫЙ ВАРИАНТ")?"Итог Qwen":"{}";
  return "Решение субагента";
 });
 const result=await h.run("Исправь архитектуру проекта");
 expect(h.calls.map(c=>c.id)).toEqual(["qwen","nemotron","muse","qwen"]);
 expect(result.text).toContain("Итог Qwen");expect(result.text).toContain("Независимая проверка субагентом недоступна");
 expect(result.subagents_count).toBe(1);
});

test("live team result preserves sent effort and fallback metadata despite selection change", async ({page}) => {
  // Exercise the real race: provider metadata can finish after a user picks
  // effort. A direct hidden-select mutation is not a user preference and is
  // correctly overwritten by the saved setting when metadata arrives.
  await page.addInitScript(()=>{
    const fetchOriginal=window.fetch.bind(window);
    window.fetch=(url,options)=>{
      if(!String(url).endsWith("/providers"))return fetchOriginal(url,options);
      return new Promise(resolve=>{
        window.finishTeamMetadata=()=>resolve(new Response(JSON.stringify({
          providers:["qwen","kimi-k31","glm53-flash","glm53-free"].map(id=>({id,configured:true})),private_mode:false
        }),{headers:{"Content-Type":"application/json"}}));
      });
    };
  });
  await page.route("https://**", r=>r.abort());
  await page.goto("/");
  await page.waitForFunction(()=>typeof window.finishTeamMetadata==="function");
  await page.evaluate(()=>{
    settings.motion="off";
    window.WebSocket=class {
      static OPEN=1;
      readyState=1;
      constructor(){queueMicrotask(()=>this.onopen());}
      send(raw){window.mockSocket=this;window.sent=JSON.parse(raw);}
      close(){}
    };
  });
  await page.click("#sidebarMultiAi");
  await page.locator("#thinkingTrigger").click();
  await page.locator('.thinking-item[data-level="high"]').click();
  await expect(page.locator("#thinkingCurrent")).toHaveText("Высокий");
  expect(await page.evaluate(()=>settings.thinkingLevel)).toBe("high");
  await page.evaluate(()=>window.finishTeamMetadata());
  await expect(page.locator("#providerMetadataStatus")).toBeHidden();
  await expect(page.locator("#thinkingCurrent")).toHaveText("Высокий");
  await page.fill("#prompt","План");
  await page.click("#sendBtn");
  await page.waitForFunction(()=>window.mockSocket);
  expect(await page.evaluate(()=>window.sent.payload.thinking_level)).toBe("high");
  await page.locator("#thinkingTrigger").click();
  await page.locator('.thinking-item[data-level="low"]').click();
  await expect(page.locator("#thinkingCurrent")).toHaveText("Низкий");
  expect(await page.evaluate(()=>settings.thinkingLevel)).toBe("low");
  await page.evaluate(()=>{
    window.mockSocket.onmessage({data:JSON.stringify({type:"complete",reply:"Готово",provider:"qwen",fallback_from:"nemotron",agents:[]})});
  });
  await expect(page.locator("#sendBtn")).toHaveAttribute("title","Отправить");
  expect(await page.evaluate(()=>chats[0].messages.at(-1))).toMatchObject({thinking:"high",fallback_from:"nemotron"});
});
