const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.goto("/");
  await page.evaluate(() => {
    settings.motion = "off";
    window.ensureSirenaPythonWorker = async () => true;
    window.sockets = [];
    window.WebSocket = class {
      static OPEN = 1;
      readyState = 1;
      sent = [];
      constructor() {
        sockets.push(this);
        queueMicrotask(() => this.onopen());
      }
      send(raw) { this.sent.push(JSON.parse(raw)); }
      emit(data) { return this.onmessage({ data: JSON.stringify(data) }); }
      close() { this.readyState = 3; }
    };
  });
});

async function animate(page, index = 0) {
  await page.click('[data-view="animationsView"]');
  await page.fill("#cfPrompt", "animation " + index);
  await page.click("#cfCreate");
  await page.waitForFunction(i => window.sockets[i]?.sent.length, index);
  await expect(page.locator("#cfCreate")).toHaveAccessibleName("Остановить");
}

test("Animations Stop leaves active team controller, history and title intact", async ({ page }) => {
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt", "Original title");
  await page.click("#sendBtn");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => { window.team = currentController; });
  const before = await page.evaluate(() => JSON.stringify(chats));
  await animate(page, 1);
  await page.click("#cfCreate");
  await expect(page.locator("#cfStatus")).toHaveText("Остановлено");
  await expect(page.locator("#cfSessionOutput .typing")).toHaveCount(0);
  expect(await page.evaluate(() => busy && team === currentController && !team.signal.aborted)).toBe(true);
  await page.evaluate(() => sockets[1].emit({ type: "complete", reply: "discard me" }));
  expect(await page.evaluate(() => JSON.stringify(chats))).toBe(before);
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "team reply" }));
  await page.click('[data-view="settingsView"]');
  await page.click("#sidebarMultiAi");
  await expect(page.locator("#pageName")).toHaveText("Original title");
  await expect(page.locator("#chat")).toContainText("team reply");
  await expect(page.locator("#chat")).not.toContainText("discard me");
});

test("chat reset cannot cancel Animations or receive its output", async ({ page }) => {
  await animate(page);
  await page.click("#newChatBtn");
  await page.fill("#prompt", "private draft");
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "animation result" }));
  await expect(page.locator("#cfStatus")).toHaveText("Задача завершена.");
  await expect(page.locator("#cfSessionOutput")).toContainText("animation result");
  await expect(page.locator("#chat")).toBeEmpty();
  await expect(page.locator("#prompt")).toHaveValue("private draft");
  await expect(page.locator("#pageName")).toHaveText("Новый чат");
});

for (const name of ["video_render", "ffmpeg_process", "python_execute"]) {
  test("late " + name + " cannot publish after Stop and restart", async ({ page }) => {
    await animate(page);
    await page.evaluate(name => {
      window.saves = 0;
      window.sirenaLargeFileSave = async () => { saves++; return { id: "late" }; };
      window.runSirenaVideoRender = window.runSirenaFFmpegForAgent = window.runSirenaPythonForAgent =
        () => new Promise(resolve => { window.finishTool = resolve; });
      window.pending = sockets[0].emit({ type: "tool_request", name, id: "old", arguments: {} });
    }, name);
    await page.waitForFunction(() => !!window.finishTool);
    await page.click("#cfCreate");
    await animate(page, 1);
    await page.evaluate(async () => {
      finishTool({ name: "late.mp4", blob: new Blob(["late"]), bytes: 4 });
      await window.pending;
    });
    expect(await page.evaluate(() => [saves, sockets[0].sent.length])).toEqual([0, 1]);
    await expect(page.locator(".sirena-generated-artifact")).toHaveCount(0);
    await expect(page.locator("#chat")).toBeEmpty();
    await expect(page.locator("#cfSessionOutput")).not.toContainText("late.mp4");
    await expect(page.locator("#cfCreate")).toHaveAccessibleName("Остановить");
    await page.click("#cfCreate");
  });
}

test("ordinary chat recovers title after switching workspaces and reopening history", async ({ page }) => {
  await page.route("**/chat-stream", route => route.fulfill({
    contentType: "text/event-stream", body: 'data: {"t":"answer"}\n'
  }));
  await page.fill("#prompt", "My chat");
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("answer");
  await page.click("#newChatBtn");
  await page.click(".history-item");
  for (const tab of ["animationsView", "toolsView", "memoryView"]) {
    await page.click('[data-view="' + tab + '"]');
    await page.click('[data-view="chatView"]');
    await expect(page.locator("#pageName")).toHaveText("My chat");
  }
});

test("Stop during reference preparation cannot start a stale socket", async ({ page }) => {
  await page.click('[data-view="animationsView"]');
  await page.evaluate(() => {
    const prepare = prepareSirenaChatAttachments;
    window.prepareSirenaChatAttachments = (...args) => {
      window.prepareSirenaChatAttachments = prepare;
      return new Promise(resolve => { window.resumePreparation = () => resolve(prepare(...args)); });
    };
  });
  await page.fill("#cfPrompt", "old");
  await page.click("#cfCreate");
  await page.click("#cfCreate");
  await animate(page);
  await page.evaluate(() => window.resumePreparation());
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "fresh" }));
  await expect(page.locator("#cfSessionOutput")).toContainText("fresh");
  expect(await page.evaluate(() => sockets.length)).toBe(1);
  await expect(page.locator("#cfStatus")).toHaveText("Задача завершена.");
});

test("late team video after switching history cannot appear in another chat", async ({ page }) => {
  await page.route("**/chat-stream", route => route.fulfill({
    contentType: "text/event-stream", body: 'data: {"t":"initial reply"}\n'
  }));
  await page.fill("#prompt", "saved chat");
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("initial reply");
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt", "team video");
  await page.click("#sendBtn");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => {
    window.runSirenaVideoRender = () => new Promise(resolve => { window.finishVideo = resolve; });
    window.pending = sockets[0].emit({ type: "tool_request", name: "video_render", id: "old", arguments: {} });
  });
  await page.waitForFunction(() => !!window.finishVideo);
  await page.locator(".history-item").filter({ hasText: "saved chat" }).click();
  await page.evaluate(async () => {
    finishVideo({ name: "late.mp4", blob: new Blob(["test"]), bytes: 4 });
    await pending;
    await sockets[0].emit({ type: "complete", reply: "stale reply" });
  });
  await expect(page.locator("#pageName")).toHaveText("saved chat");
  await expect(page.locator("#chat")).toContainText("initial reply");
  await expect(page.locator("#chat")).not.toContainText("stale reply");
  await expect(page.locator(".sirena-generated-artifact")).toHaveCount(0);
  await expect(page.locator("#sendBtn")).toHaveAccessibleName("Отправить");
});
