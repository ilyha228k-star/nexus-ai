const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.goto("/");
});

async function send(page, text) {
  await page.fill("#prompt", text);
  await page.click("#sendBtn");
}

async function idle(page) {
  await expect(page.locator("#sendBtn")).toHaveAttribute("title", "Отправить");
  expect(await page.evaluate(() => !busy && currentController === null)).toBe(true);
}

test("stream, search, reopen, retry and edit preserve a single exchange", async ({ page }) => {
  await page.route("**/chat-stream", route => route.fulfill({
    contentType: "text/event-stream", body: 'data: {"t":"one"}\n\ndata: {"t":" two"}\n\ndata: {"done":true}\n\n'
  }));
  await send(page, "initial");
  await expect(page.locator("#chat")).toContainText("one two");
  await page.click("#newChatBtn");
  await page.fill("#chatSearch", "absent");
  await expect(page.locator(".history-item")).toHaveCount(0);
  await page.fill("#chatSearch", "one two");
  await page.click(".history-item");
  await page.getByText("Повторить", { exact: true }).first().click();
  await idle(page);
  page.once("dialog", dialog => dialog.accept("edited"));
  await page.getByText("Изменить", { exact: true }).first().click();
  await idle(page);
  expect(await page.evaluate(() => chats[0].messages.map(m => m.text))).toEqual(["edited", "one two"]);
});

test("Stop, new chat and synchronous setup failure release the composer", async ({ page }) => {
  await page.route("**/chat-stream", route => new Promise(resolve => {
    page.once("close", resolve);
  }));
  await send(page, "waiting");
  await page.click("#sendBtn");
  await idle(page);
  await send(page, "discard");
  await page.click("#newChatBtn");
  await idle(page);
  await expect(page.locator("#chat")).toBeEmpty();
  await page.evaluate(() => { window.createThinking = () => { throw Error("mock setup"); }; });
  await send(page, "error");
  await idle(page);
  await expect(page.locator("#chat")).toContainText("mock setup");
});

test("Multi-AI and Animations isolate requests, errors and cancellation", async ({ page }) => {
  await page.evaluate(() => {
    settings.motion = "off";
    window.ensureSirenaPythonWorker = async () => true;
    window.requests = [];
    window.WebSocket = class {
      constructor() { queueMicrotask(() => this.onopen()); }
      send(raw) { window.requests.push(JSON.parse(raw).payload); window.socket = this; }
      close() {}
    };
  });
  await page.click("#sidebarMultiAi");
  await send(page, "team");
  await page.waitForFunction(() => window.requests.length === 1);
  await page.click("#sendBtn");
  await idle(page);
  await page.click('[data-view="chatView"]');
  await expect(page.locator("#chat")).toBeEmpty();
  await page.fill("#prompt", "draft");
  const before = await page.evaluate(() => JSON.stringify(chats));
  await page.click('[data-view="animationsView"]');
  await page.selectOption("#cfFormat", "16:9");
  await page.selectOption("#cfDuration", "15 секунд");
  await page.setInputFiles("#cfReferences", {name:"ref.png",mimeType:"image/png",buffer:Buffer.from("mock")});
  await page.evaluate(()=>{
    window.failedRecoveryAttempts=0;
    window.requestSirenaChatApi=async input=>{
      failedRecoveryAttempts++;
      window.animationPayload=input;
      throw Error("QA scene planner unavailable");
    };
  });
  await page.fill("#cfPrompt", "animation");
  await page.click("#cfCreate");
  await page.waitForFunction(()=>Boolean(window.animationPayload));
  const payload=await page.evaluate(()=>({history:animationPayload.history,message:animationPayload.requestMessage,attachments:animationPayload.attachmentData,videoPlan:animationPayload.videoPlan,videoSceneCount:animationPayload.videoSceneCount,sockets:requests.length}));
  expect(payload.history).toEqual([]);
  expect(payload.message).toContain("16:9");
  expect(payload.message).toContain("15 сек");
  expect(payload.attachments[0].name).toBe("ref.png");
  expect(payload.videoPlan).toBe(true);
  expect(payload.videoSceneCount).toBe(1);
  expect(payload.sockets).toBe(1);
  await idle(page);
  await expect(page.locator("#cfStatus")).toContainText("Не удалось");
  expect(await page.evaluate(() => failedRecoveryAttempts)).toBe(2);
  await expect(page.locator("#prompt")).toHaveValue("draft");
  await expect(page.locator("#chat")).toBeEmpty();
  expect(await page.evaluate(() => JSON.stringify(chats))).toBe(before);
});

test("attachment reaches chat API and is cleared after sending", async ({ page }) => {
  let body;
  await page.route("**/chat", route => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { success: true, reply: "received", provider: "mock" } });
  });
  await page.setInputFiles("#fileInput", {name:"test.txt",mimeType:"text/plain",buffer:Buffer.from("test")});
  await expect(page.locator("#attachmentPreview")).toContainText("test.txt");
  await send(page, "file");
  await expect(page.locator("#chat")).toContainText("received");
  expect(body.attachments[0].name).toBe("test.txt");
  await expect(page.locator("#attachmentPreview")).toBeEmpty();
});

test("workspace, skills, MCP guest access and account overlay at tablet width", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await page.click('[data-view="extensionsView"]');
  await page.fill("#skillsSearch", "Roblox");
  await expect(page.locator("#skillsGrid")).toContainText("Roblox");
  await page.click("#createSkillBtn");
  await expect(page.locator("#skillForm")).toBeVisible();
  await page.click("#cancelSkillBtn");
  await page.click('[data-extension-tab="plugins"]');
  await page.fill("#workspaceFilePath", "check.txt");
  await page.fill("#workspaceFileContent", "workspace test");
  await page.click("#workspaceSaveFile");
  await expect(page.locator("#workspaceFileList")).toContainText("check.txt");
  await page.click("#openMcpFromPlugins");
  await page.fill("#mcpServerName", "mock");
  await page.fill("#mcpServerUrl", "https://example.com/mcp");
  await page.click("#mcpConnectBtn");
  await expect(page.locator("#mcpStatus")).toContainText("войд");
  await page.click('[data-view="memoryView"]');
  await expect(page.locator("#memoryList")).toBeVisible();
  await page.click('[data-settings-tab="account"]');
  await page.click("#accountSignIn");
  await expect(page.locator("#authOverlay")).toBeVisible();
  expect(await page.evaluate(() => !!document.elementFromPoint(40, 300).closest("#authOverlay"))).toBe(true);
  await page.click("#authClose");
});

test("only the selected workspace is visible across responsive breakpoints", async ({ page }) => {
  for (const width of [390, 634, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const id of ["toolsView", "extensionsView", "settingsView", "mcpHubView", "animationsView", "chatView"]) {
      await page.evaluate(id => showView(id), id);
      await expect(page.locator(".view:visible")).toHaveCount(1);
      await expect(page.locator("#" + id)).toBeVisible();
      await expect(page.locator("#prompt:visible")).toHaveCount(Number(id === "chatView"));
      await expect(page.locator("#cfPrompt:visible")).toHaveCount(Number(id === "animationsView"));
    }
    const box = await page.locator(".composer").boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(width > 700 ? (await page.locator("#sidebar").boundingBox()).width : 0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(800);
  }
});
