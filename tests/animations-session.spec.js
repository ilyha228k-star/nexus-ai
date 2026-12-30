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
  await page.uncheck("#cfVoice");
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

// A text completion alone cannot finish a video job. Supply the media bridge
// with a real, decodable 30-second MP4 before checking session ownership.
async function deliverVideo(page, file = "final.mp4") {
  const bytes = require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures/video-30s.mp4"));
  await page.evaluate(async ({ bytes, file }) => {
    const blob = new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: "video/mp4" });
    window.runSirenaVideoRender = async args => ({
      name: args.filename, blob, bytes: blob.size, duration: 7.5, frames: 180
    });
    window.runSirenaFFmpegForAgent = async () => ({ name: file, blob, bytes: blob.size, operation: "concat" });
    const inputs = [];
    for (let i = 0; i < 4; i++) {
      await sockets[0].emit({ type: "tool_request", id: String(i), name: "video_render",
        arguments: { filename: "part" + i + ".mp4" } });
      inputs.push(JSON.parse(sockets[0].sent.at(-1).result).file_id);
    }
    await sockets[0].emit({ type: "tool_request", id: "join", name: "ffmpeg_process",
      arguments: { operation: "concat", inputs, output: file } });
  }, { bytes: bytes.toString("base64"), file });
}

test("chat reset cannot cancel Animations or receive its output", async ({ page }) => {
  await animate(page);
  await page.click("#newChatBtn");
  await page.fill("#prompt", "private draft");
  await deliverVideo(page);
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
  await deliverVideo(page);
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

test("active Multi-AI can be reopened without stopping or duplicating the socket", async ({ page }) => {
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt", "Still running");
  await page.click("#sendBtn");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => { window.first = currentController; });
  await page.click('[data-view="animationsView"]');
  await page.click("#sidebarMultiAi");
  await expect(page.locator("#chatView")).toBeVisible();
  await expect(page.locator("#pageName")).toHaveText("Still running");
  expect(await page.evaluate(() => busy && currentController === first &&
    !first.signal.aborted && sockets.length === 1 && sockets[0].readyState === 1)).toBe(true);
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "same team" }));
  await expect(page.locator("#chat")).toContainText("same team");
});

for (const mode of ["text", "preview", "wrong duration"]) {
  test("Animations rejects " + mode + " as final video", async ({ page }) => {
    if (mode === "wrong duration") await page.selectOption("#cfDuration", "15 секунд", { force: true });
    await animate(page);
    if (mode !== "text") await deliverVideo(page, mode === "preview" ? "preview.mp4" : "final.mp4");
    // The video job now attempts structured scene recovery for any duration.
    // Exercise rejection with a deterministic failed planner, rather than
    // depending on live provider availability/network timing in CI.
    await page.evaluate(() => {
      window.failedRecoveryAttempts = 0;
      window.requestSirenaChatApi = async () => {
        failedRecoveryAttempts++;
        throw new Error("QA scene planner unavailable");
      };
    });
    await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "MP4 ready" }));
    await expect(page.locator("#cfStatus")).toContainText("Не удалось");
    expect(await page.evaluate(() => failedRecoveryAttempts)).toBe(1);
    await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить");
    await expect(page.locator("#cfSessionOutput .sirena-generated-artifact")).toHaveCount(0);
  });
}

test("silent 2D fallback renders 8+7 and passes local file IDs to concat", async ({ page }) => {
  await page.route("**/chat", route => route.fulfill({ json: {
    reply: JSON.stringify({ scenes: [0, 1].map(i => ({
      background: "#112233", layers: [{ type: "circle", fromX: i, toX: 1-i }]
    })) })
  } }));
  await page.click('[data-view="animationsView"]');
  await page.selectOption("#cfDuration", "15 секунд");
  await page.uncheck("#cfVoice");
  await page.evaluate(() => {
    window.calls = [];
    window.runSirenaVideoRender = async args => {
      calls.push(args.scenes[0].duration);
      return { blob: new Blob(["part"]), name: args.filename, duration: calls.at(-1), frames: 100 };
    };
    window.runSirenaFFmpegForAgent = async args => {
      calls.push(args.operation, ...args.inputs);
      return { name: args.output, operation: args.operation, blob: new Blob(["invalid"], {type:"video/mp4"}) };
    };
  });
  await page.fill("#cfPrompt", "2D sunset");
  await page.click("#cfCreate");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "No tools" }));
  await expect(page.locator("#cfStatus")).toContainText("Не удалось");
  const calls = await page.evaluate(() => window.calls);
  expect(calls.slice(0, 3)).toEqual([8, 7, "concat"]);
  expect(new Set(calls.slice(3)).size).toBe(2);
  await expect(page.locator("#cfSessionOutput video")).toHaveCount(0);
});
