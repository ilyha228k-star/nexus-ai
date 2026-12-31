const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.goto("/");
});

async function waitIdle(page) {
  await expect(page.locator("#sendBtn")).toHaveAttribute("title", "Отправить");
  await page.waitForFunction(() => !busy && currentController === null);
}
async function streamReply(page, text = "Готово") {
  await page.route("**/chat-stream", route => route.fulfill({
    contentType: "text/event-stream",
    body: 'data: {"meta":{"provider":"qwen","model":"mock"}}\n\ndata: ' + JSON.stringify({ t: text }) + '\n\ndata: {"done":true}\n\n'
  }));
}

test("optional context and history are bounded without losing the user request", async ({ page }) => {
  const metrics = await page.evaluate(() => {
    sirenaMemories = [];
    activeSkillIds = [];
    settings = { ...defaults };
    const defaultRequest = buildSirenaRequestMessage("Привет");
    settings.aiInstruction = "Соблюдай мой формат. ".repeat(150);
    settings.memoryAutoEnabled = true;
    sirenaSkills = [{ id: "long", name: "Тестовый навык", category: "Код", instructions: "Длинная инструкция. ".repeat(800) }];
    activeSkillIds = ["long"];
    sirenaMemories = Array.from({length: 30}, (_, i) => ({text:"Сведения о SIRENA: " + ("проект " + i + " ").repeat(30), updatedAt:i}));
    const user = "SIRENA " + "z".repeat(7130);
    const request = buildSirenaRequestMessage(user);
    let rejected = false;
    try { buildSirenaRequestMessage("x".repeat(8001)); } catch (_) { rejected = true; }
    chats = [{ id: "budget", title: "Budget", messages: Array.from({length:30}, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant", text: "message" + i + ":" + "x".repeat(4100), agents: [{text:"never sent"}]
    })), updatedAt:0 }];
    currentChatId = "budget";
    const history = getCurrentChatHistory();
    return {defaultRequest, requestLength:request.length, exact:request.endsWith(user), rejected, historyLength:history.length,
      historyChars:history.reduce((sum,item)=>sum+item.text.length,0), latest:history.at(-1).text.startsWith("message29:"), onlyText:history.every(item=>Object.keys(item).sort().join(",")==="role,text" && item.text.length<=3000)};
  });
  expect(metrics).toMatchObject({defaultRequest:"Привет", exact:true, rejected:true, latest:true, onlyText:true});
  expect(metrics.requestLength).toBeLessThanOrEqual(8000);
  expect(metrics.historyChars).toBeLessThanOrEqual(12000);
  expect(metrics.historyLength).toBeLessThanOrEqual(10);
});

test("memory captures durable statements, ignores unrelated and sensitive text, and honors Off", async ({ page }) => {
  const result = await page.evaluate(() => {
    sirenaMemories = [];
    const captures = [
      "Запомни: мой проект SIRENA использует Cloudflare",
      "Запомни: мой проект SIRENA использует Cloudflare",
      "Запомни: мой проект ABSURD содержит игровой уровень",
      "Не называй меня брат, пожалуйста",
      "Я хочу сегодня решить учебное задание",
      "Запомни: пароль от аккаунта secret-12345"
    ].map(captureSirenaAutomaticMemory);
    const context = getSirenaMemoryContext("Расскажи про SIRENA", 1050);
    settings.memoryAutoEnabled = false;
    renderMemories();
    const disabled = buildSirenaRequestMessage("Расскажи про SIRENA");
    const capturedWhileOff = captureSirenaAutomaticMemory("Запомни: люблю играть в шахматы");
    return {captures, context, disabled, capturedWhileOff, count:sirenaMemories.length, ui:document.querySelector("#memoryStatus").textContent};
  });
  expect(result.captures).toEqual([true,false,true,true,false,false]);
  expect(result.context).toContain("SIRENA");
  expect(result.context).toContain("Не называй меня");
  expect(result.context).not.toContain("ABSURD");
  expect(result.disabled).toBe("Расскажи про SIRENA");
  expect(result.capturedWhileOff).toBe(false);
  expect(result.count).toBe(3);
  expect(result.ui).toContain("выключена");
});

test("attachment plan matches byte limits and local bridge without converting oversized files", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const files = [
      new File([new Uint8Array(7*1024*1024)], "a.png", {type:"image/png"}),
      new File([new Uint8Array(7*1024*1024)], "b.png", {type:"image/png"}),
      new File(["ok"], "code.py"),
      new File(["bin"], "archive.zip", {type:"application/zip"}),
      new File(["aud"], "voice.mp3", {type:"audio/mpeg"})
    ];
    const plan = planSirenaChatAttachments(files);
    const local = [], encoded = []; let redraws = 0;
    window.fileToBase64 = async file => { encoded.push(file.name); return "eA=="; };
    window.sirenaLargeFileSave = async file => { local.push(file.name); return {id:file.name,name:file.name,size:file.size,mime_type:file.type}; };
    window.renderSirenaLargeFiles = async () => { redraws++; };
    const prepared = await prepareSirenaChatAttachments(files, new AbortController().signal);
    return {plan:plan.map(item => [item.file.name,item.mime,item.inline]), local, encoded, redraws,
      requiresTeam:prepared.requiresMultiAi, refs:prepared.largeAttachmentRefs.map(file=>file.id)};
  });
  expect(result.plan).toEqual([
    ["a.png","image/png",true],["b.png","image/png",false],
    ["code.py","text/plain",true],["archive.zip","application/zip",false],["voice.mp3","audio/mpeg",true]
  ]);
  expect(result.local).toEqual(["b.png","archive.zip"]);
  expect(result.encoded).toEqual(["a.png","code.py","voice.mp3"]);
  expect(result.redraws).toBe(1);
  expect(result.requiresTeam).toBe(true);
  expect(result.refs).toEqual(result.local);
});

test("text attachment history keeps metadata and repeats using original bytes while available", async ({ page }) => {
  const requests = [];
  await page.route("**/chat", route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{success:true,reply:"Файл принят",provider:"mock"}});
  });
  await page.setInputFiles("#fileInput", {name:"note.txt",mimeType:"text/plain",buffer:Buffer.from("test content")});
  await page.fill("#prompt","Читай файл");
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("Файл принят");
  await waitIdle(page);
  expect(requests).toHaveLength(1);
  expect(requests[0].attachments[0]).toMatchObject({name:"note.txt",mime_type:"text/plain",data:Buffer.from("test content").toString("base64")});
  await page.getByText("Повторить", {exact:true}).first().click();
  await waitIdle(page);
  expect(requests).toHaveLength(2);
  expect(requests[1].attachments[0].data).toBe(requests[0].attachments[0].data);
  const stored = await page.evaluate(() => chats.find(chat=>chat.id===currentChatId).messages[0]);
  expect(stored.attachments).toEqual([{name:"note.txt",size:12,type:"text/plain"}]);
  expect(JSON.stringify(stored)).not.toContain("dGVzdCBjb250ZW50");
  await page.reload();
  await expect(page.locator("#chat")).toContainText("note.txt");
  await expect(page.locator("#chat")).toContainText("Прикрепи заново");
  await expect(page.getByText("Повторить", {exact:true})).toHaveCount(0);
  await page.fill("#chatSearch", "note.txt");
  await expect(page.locator(".history-item")).toHaveCount(1);
});

test("an immediate first-turn edit keeps literal user code and does not duplicate history", async ({ page }) => {
  await streamReply(page);
  const raw = String.raw`C:\new\file.txt`;
  await page.fill("#prompt",raw);
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("Готово");
  await waitIdle(page);
  expect(await page.evaluate(()=>chats[0].messages[0].text)).toBe(raw);
  page.once("dialog", dialog => dialog.accept("исправленный запрос"));
  await page.getByText("Изменить",{exact:true}).first().click();
  await waitIdle(page);
  expect(await page.evaluate(()=>chats[0].messages.map(message=>message.text))).toEqual(["исправленный запрос","Готово"]);
});

test("rate limit errors do not send a second provider request or pollute history", async ({ page }) => {
  let stream = 0, fallback = 0;
  await page.route("**/chat-stream", route => {
    stream++;
    return route.fulfill({status:429,json:{error:"Слишком много запросов"}});
  });
  await page.route("**/chat", route => { fallback++; return route.fulfill({json:{success:true,reply:"unexpected"}}); });
  await page.fill("#prompt","Проверка лимита");
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("Слишком много запросов");
  await waitIdle(page);
  expect(stream).toBe(1);
  expect(fallback).toBe(0);
  expect(await page.evaluate(()=>chats[0].messages.map(message=>message.role))).toEqual(["user"]);
});

test("scoped malformed storage cannot hide valid history or carry guest state", async ({ page }) => {
  const result = await page.evaluate(() => {
    window.sirenaStorageKey = key => "scope-test:" + key;
    localStorage.setItem("nexus_chats", JSON.stringify([{ id:"guest", title:"guest", messages:[] }]));
    localStorage.setItem("scope-test:nexus_settings", "{bad json");
    localStorage.setItem("scope-test:nexus_chats", JSON.stringify([{ id:"account", title:"Account", messages:[{role:"user",text:"ok"}] }]));
    sirenaMemories = [{text:"prior private memory"}];
    activeSkillIds = ["prior"];
    loadStorage();
    return {chat:chats[0].id, memories:sirenaMemories.length, skills:activeSkillIds.length, theme:settings.theme,
      guest:JSON.parse(localStorage.getItem("nexus_chats"))[0].id};
  });
  expect(result).toEqual({chat:"account",memories:0,skills:0,theme:"liquid",guest:"guest"});
});

test("markdown strong delimiters are removed and inline/fenced code stays literal", async ({ page }) => {
  const path = String.raw`C:\new\reports\test.txt`;
  const code = String.raw`const line = "a\nb\t";`;
  const response = 'Первая строка\\n**жирный** __тоже жирный__ *курсив* ~~зачёркнуто~~ ' +
    '`' + path + '`\n\n```js\n' + code + '\n```\nКонец';
  await streamReply(page, response);
  await page.fill("#prompt", "Проверка Markdown");
  await page.click("#sendBtn");
  await waitIdle(page);
  expect(await page.locator("#chat .bubble > p > strong").allTextContents()).toEqual(["жирный", "тоже жирный"]);
  await expect(page.locator("#chat .bubble > p > em")).toHaveText("курсив");
  await expect(page.locator("#chat .bubble > p > del")).toHaveText("зачёркнуто");
  expect(await page.locator("#chat .bubble > p > code, #chat .bubble > pre > code").allTextContents()).toEqual([path, code + "\n"]);
  expect(await page.evaluate(() => normalizeDisplayText('a\\nb'))).toBe("a\nb");
  expect(await page.evaluate(code => normalizeDisplayText('```js\n'+code), code)).toBe('```js\n'+code);
});

test("invalid long edit preserves existing answer and does not issue a request", async ({ page }) => {
  const requests = [];
  await page.route("**/chat-stream", route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ contentType:"text/event-stream", body:'data: {"t":"Ответ"}\n\ndata: {"done":true}\n\n' });
  });
  await page.fill("#prompt","Первый вопрос");
  await page.click("#sendBtn");
  await waitIdle(page);
  const before = await page.evaluate(() => JSON.stringify(chats));
  const dialogs = [];
  page.on("dialog", async dialog => {
    dialogs.push(dialog.type());
    if (dialog.type() === "prompt") await dialog.accept("x".repeat(8001));
    else await dialog.accept();
  });
  await page.evaluate(() => editAndRepeatUserMessage(0, true));
  await expect(page.locator("#chat")).toContainText("Ответ");
  expect(await page.evaluate(() => JSON.stringify(chats))).toBe(before);
  expect(requests).toHaveLength(1);
  expect(dialogs).toEqual(["prompt", "alert"]);
});

test("reselecting the active history entry does not stop a pending request", async ({page}) => {
  let deliver;
  const pending = new Promise(resolve => { deliver = resolve; });
  await page.route("**/chat-stream", async route => {
    await pending;
    await route.fulfill({contentType:"text/event-stream", body:'data: {"t":"Дошло"}\n\ndata: {"done":true}\n\n'});
  });
  await page.fill("#prompt","Не прерывай");
  await page.click("#sendBtn");
  await expect(page.locator("#sendBtn")).toHaveAttribute("title","Остановить");
  await page.locator(".history-item.active").click();
  expect(await page.evaluate(() => busy && !currentController.signal.aborted)).toBe(true);
  deliver();
  await waitIdle(page);
  await expect(page.locator("#chat")).toContainText("Дошло");
});

test("unsupported PDF, excess images and experimental image requests keep draft before send", async ({page}) => {
  const result = await page.evaluate(() => {
    const draft = "Опиши вложение";
    const files = Array.from({length:4}, (_,i) => new File(["image"], "image"+i+".png", {type:"image/png"}));
    return [
      validateSirenaChatDraft(draft,[new File(["pdf"], "notes.pdf", {type:"application/pdf"})], {provider:"auto"}),
      validateSirenaChatDraft(draft,files,{provider:"qwen"}),
      validateSirenaChatDraft(draft,files.slice(0,1), {provider:"kimi-k31"}),
      validateSirenaChatDraft(draft,[new File(["video"],"clip.mp4",{type:"video/mp4"})],{provider:"glm53-flash"})
    ].map(result=>result.error);
  });
  expect(result[0]).toContain("PDF");
  expect(result[1]).toContain("трёх изображений");
  expect(result[2]).toContain("только текстовые");
  expect(result[3]).toContain("Multi-AI");
  await page.setInputFiles("#fileInput", {name:"notes.pdf", mimeType:"application/pdf", buffer:Buffer.from("pdf")});
  await page.fill("#prompt","Опиши PDF");
  await page.click("#sendBtn");
  expect(await page.inputValue("#prompt")).toBe("Опиши PDF");
  expect(await page.evaluate(()=>selectedAttachments.length)).toBe(1);
  expect(await page.evaluate(()=>chats.length)).toBe(0);
});

test("ordinary attachment reply keeps actual provider label across reload",async ({page}) => {
  await page.route("**/chat", route=>route.fulfill({json:{success:true,reply:"OK",provider:"qwen",provider_label:"Qwen · mock route",model:"mock-test-model"}}));
  await page.setInputFiles("#fileInput",{name:"note.txt",mimeType:"text/plain",buffer:Buffer.from("note")});
  await page.fill("#prompt","Ответь");
  await page.click("#sendBtn");
  await waitIdle(page);
  await expect(page.locator(".provider-tag")).toContainText("Qwen · mock route");
  await page.reload();
  await expect(page.locator(".provider-tag")).toContainText("Qwen · mock route");
  await expect(page.locator(".provider-tag")).toContainText("mock-test-model");
});

test("interrupted SSE keeps partial reply, labels incomplete, never retries after provider metadata", async ({page}) => {
  let fallback = 0;
  await page.route("**/chat-stream", route => route.fulfill({contentType:"text/event-stream",
    body:'data: {"meta":{"provider":"qwen","model":"mock"}}\n\ndata: {"t":"Начало ответа"}\n\n'}));
  await page.route("**/chat", route => { fallback++; return route.fulfill({json:{success:true,reply:"Неверный повтор"}}); });
  await page.fill("#prompt","Тест прерванного ответа");
  await page.click("#sendBtn");
  await waitIdle(page);
  await expect(page.locator("#chat")).toContainText("Начало ответа");
  await expect(page.locator("#chat")).toContainText("Соединение прервалось");
  await expect(page.locator(".provider-tag")).toContainText("ответ не завершён");
  expect(fallback).toBe(0);
  expect(await page.evaluate(()=>chats[0].messages.at(-1).incomplete)).toBe(true);
  await page.reload();
  await expect(page.locator(".provider-tag")).toContainText("ответ не завершён");
});
