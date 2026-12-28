const { test, expect } = require("@playwright/test");

async function openProduction(page) {
  let lastError;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const response = await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45_000 });
      if (response && response.status() < 500 && response.status() !== 404) return response;
      lastError = new Error("Production returned HTTP " + (response && response.status()));
    } catch (error) {
      lastError = error;
    }
    await page.waitForTimeout(10_000);
  }
  throw lastError || new Error("SIRENA production did not become available");
}

test("production app loads and exposes the chat composer", async ({ page }) => {
  const response = await openProduction(page);
  expect(response.status(), "SIRENA should return a successful HTTP response").toBeLessThan(400);
  await expect(page).toHaveTitle("SIRENA AI");
  await expect(page.locator("#chatView")).toBeVisible();
  await expect(page.locator("#newChatBtn")).toBeVisible();
  await expect(page.locator("#sendBtn")).toBeVisible();
  await expect(page.locator("#chat")).toBeAttached();
});

test("provider selector opens and shows provider choices", async ({ page }) => {
  await openProduction(page);
  const trigger = page.locator("#providerTrigger");
  const menu = page.locator("#providerMenu");
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(menu).toBeVisible();
  await expect(menu.locator(".provider-item").first()).toBeAttached();
});


test("settings navigation opens and returns to chat", async ({ page }) => {
  await openProduction(page);
  const settingsNav = page.locator('.nav-btn[data-view="settingsView"]');
  await settingsNav.click();
  await expect(page.locator("#settingsView")).toBeVisible();
  await expect(page.locator("#settingsView h2")).toHaveText("Настройки");
  await page.locator('.nav-btn[data-view="chatView"]').click();
  await expect(page.locator("#chatView")).toBeVisible();
});

test("all main sidebar destinations remain clickable", async ({ page }) => {
  await openProduction(page);
  for (const viewId of ["toolsView", "extensionsView", "mcpHubView", "memoryView", "settingsView", "chatView"]) {
    await page.locator('.nav-btn[data-view="' + viewId + '"]').click();
    await expect(page.locator("#" + viewId)).toBeVisible();
  }
});

test("both new chat buttons reset the chat and exit Multi-AI mode", async ({ page }) => {
  await openProduction(page);
  await page.locator("#prompt").fill("temporary text");
  await page.locator("#newChatBtn").click();
  await expect(page.locator("#prompt")).toHaveValue("");
  await expect(page.locator("#pageName")).toHaveText("Новый чат");
  await page.locator("#attachTrigger").click();
  await page.locator("#multiAiOption").click();
  await expect(page.locator("body")).toHaveClass(/multi-ai-mode/, { timeout: 8_000 });
  await page.locator("#newChatSidebar").click();
  await expect(page.locator("body")).not.toHaveClass(/multi-ai-mode/);
  await expect(page.locator("#chatView")).toBeVisible();
  await page.locator("#newChatBtn").click();
  await expect(page.locator("#prompt")).toHaveValue("");
});

test("escaped newline variants render as actual line breaks", async ({ page }) => {
  await openProduction(page);
  const values = await page.evaluate(() => [
    normalizeDisplayText("one\\\\ntwo"),
    normalizeDisplayText("one/n/ntwo"),
    normalizeDisplayText("one/ n / ntwo")
  ]);
  expect(values).toEqual(["one\ntwo", "one\n\ntwo", "one\n \ntwo"]);
});
test("Multi-AI mode can be enabled and disabled from the attachment menu", async ({ page }) => {
  await openProduction(page);
  await page.locator("#attachTrigger").click();
  await expect(page.locator("#attachMenu")).toBeVisible();
  await page.locator("#multiAiOption").click();
  await expect(page.locator("body")).toHaveClass(/multi-ai-mode/, { timeout: 8_000 });
  await page.locator("#attachTrigger").click();
  await page.locator("#multiAiOption").click();
  await expect(page.locator("body")).not.toHaveClass(/multi-ai-mode/);
});

test("FFmpeg.wasm processes an attached audio sample locally", async ({ page }) => {
  test.setTimeout(180_000);
  await openProduction(page);
  const result = await page.evaluate(async () => {
    const sampleRate = 8000;
    const dataBytes = 1600 * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);
    const write = (offset, value) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    write(0, "RIFF"); view.setUint32(4, 36 + dataBytes, true); write(8, "WAVE");
    write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true);
    view.setUint16(34, 16, true); write(36, "data"); view.setUint32(40, dataBytes, true);
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const output = await window.runSirenaFFmpegForAgent(
      { operation: "extract_audio", input: "sirena-ci.wav", start: 0, duration: 1 },
      { attachments: [{ name: "sirena-ci.wav", mime_type: "audio/wav", data: btoa(binary) }] }
    );
    return { name: output.name, size: output.bytes, type: output.blob.type };
  });
  expect(result.name).toBe("audio.m4a");
  expect(result.size).toBeGreaterThan(0);
  expect(result.type).toBe("audio/mp4");
});

test("Game Test runs an HTML game and reports browser diagnostics", async ({ page }) => {
  test.setTimeout(45_000);
  const files = [{
    path: "game/index.html",
    content: "<!doctype html><html><head><title>Game Test Fixture</title></head><body><button id='start'>Start</button><p id='status'>idle</p><canvas id='game' width='64' height='64'></canvas><script>document.querySelector('#start').addEventListener('click',()=>document.querySelector('#status').textContent='running');function loop(){requestAnimationFrame(loop)}requestAnimationFrame(loop)</script></body></html>"
  }];
  await page.addInitScript(value => {
    localStorage.setItem("sirena_file_workspace_v1", JSON.stringify(value));
  }, files);
  await openProduction(page);
  const result = await page.evaluate(async () => window.sirenaWorkspaceTestGame(
    "game/index.html",
    [{ type: "click", selector: "#start" }, { type: "press", key: "ArrowUp" }],
    700
  ));
  console.log("GAME_TEST_REPORT", JSON.stringify(result));
  expect(result.success).toBe(true);
  expect(result.errors).toEqual([]);
  expect(result.canvasCount).toBe(1);
  expect(result.bodyText).toContain("running");
});

test("Game Test captures a visual snapshot and validates gameplay collision hooks", async ({ page }) => {
  test.setTimeout(45_000);
  const files = [{
    path: "game/index.html",
    content: "<!doctype html><html><head><title>Collision Fixture</title><style>body{font-family:Arial}button{padding:12px}</style></head><body><button id='start'>Start</button><p id='status'>idle</p><canvas id='game' width='64' height='64'></canvas><script>const ctx=document.querySelector('#game').getContext('2d');ctx.fillStyle='#f00';ctx.fillRect(0,0,64,64);let started=false;document.querySelector('#start').addEventListener('click',()=>{started=true;document.querySelector('#status').textContent='running'});window.__SIRENA_GAME_TEST_HOOKS__={snapshot:()=>({entities:[{id:'player',x:0,y:0,width:10,height:10,collidable:true},{id:'wall',x:5,y:5,width:10,height:10,collidable:true}],expectedCollisions:[['player','wall']]}),runChecks:()=>[{name:'start button activates game',passed:started,details:'Start action should set running state'}]};function loop(){requestAnimationFrame(loop)}requestAnimationFrame(loop)</script></body></html>"
  }];
  await page.addInitScript(value => {
    localStorage.setItem("sirena_file_workspace_v1", JSON.stringify(value));
  }, files);
  await openProduction(page);
  const result = await page.evaluate(async () => window.sirenaWorkspaceTestGame(
    "game/index.html",
    [{ type: "click", selector: "#start" }],
    700
  ));
  expect(result.success).toBe(true);
  expect(result.screenshotCaptured).toBe(true);
  expect(result.errors).toEqual([]);
  expect(result.collisions.available).toBe(true);
  expect(result.collisions.entityCount).toBe(2);
  expect(result.collisions.unexpected).toEqual([]);
  expect(result.collisions.missing).toEqual([]);
  expect(result.checks).toEqual([{ name: "start button activates game", passed: true, details: "Start action should set running state" }]);
  expect(result.layout.interactiveElements).toBeGreaterThan(0);
});

test("Workspace writes, downloads and ZIP-packages binary files as raw bytes", async ({ page }) => {
  await openProduction(page);
  const result = await page.evaluate(async () => {
    const write = sirenaWorkspaceOperation({
      operation: "write",
      path: "assets/sample.png",
      content: "AP8Q",
      encoding: "base64",
      mime_type: "image/png"
    });
    const bytes = sirenaBase64ToBytes("AP8Q");
    const zip = await sirenaZipBlob([{
      name: "assets/sample.png",
      source: "AP8Q",
      encoding: "base64",
      mime_type: "image/png"
    }]).arrayBuffer();
    const zipBytes = new Uint8Array(zip);
    const view = new DataView(zip);
    const nameLength = view.getUint16(26, true);
    const dataOffset = 30 + nameLength;
    return {
      write,
      decoded: Array.from(bytes),
      zipSignature: view.getUint32(0, true),
      zipEntryBytes: Array.from(zipBytes.slice(dataOffset, dataOffset + 3)),
      extracted: sirenaExtractArtifacts("```base64 assets/sample.png\nAP8Q\n```").map(f => ({
        name: f.name, encoding: f.encoding, mime_type: f.mime_type
      }))
    };
  });
  expect(result.write.success).toBe(true);
  expect(result.write.encoding).toBe("base64");
  expect(result.decoded).toEqual([0, 255, 16]);
  expect(result.zipSignature).toBe(0x04034b50);
  expect(result.zipEntryBytes).toEqual([0, 255, 16]);
  expect(result.extracted).toEqual([{ name: "assets/sample.png", encoding: "base64", mime_type: "image/png" }]);
});


test("older aborted request cannot reset a newer request", async ({ page }) => {
  await openProduction(page);
  await page.evaluate(() => {
    const originalFetch = window.fetch.bind(window);
    window.__sirenaRace = { calls: 0 };
    window.fetch = (input, init = {}) => {
      if (String(input).includes("/chat")) {
        const call = ++window.__sirenaRace.calls;
        return new Promise((resolve, reject) => {
          if (init.signal) {
            init.signal.addEventListener("abort", () => {
              // Delay the first abort rejection to reproduce the overlap deterministically.
              window.setTimeout(() => {
                const error = new Error("Request aborted");
                error.name = "AbortError";
                reject(error);
              }, call === 1 ? 250 : 30);
            }, { once: true });
          }
        });
      }
      return originalFetch(input, init);
    };

    addAttachments([new File(["first"], "first.txt", { type: "text/plain" })]);
    document.querySelector("#prompt").value = "first request";
    sendMessage();
  });

  await page.waitForFunction(() => window.__sirenaRace?.calls === 1);
  await page.evaluate(() => window.sirenaStartNewChat());
  await page.evaluate(() => {
    addAttachments([new File(["second"], "second.txt", { type: "text/plain" })]);
    document.querySelector("#prompt").value = "second request";
    sendMessage();
  });
  await page.waitForFunction(() => window.__sirenaRace?.calls === 2);
  await page.waitForTimeout(350);

  // The first request's finally block must not clear the second request's busy state.
  await expect(page.locator("#sendBtn")).toHaveAttribute("title", "Остановить");
  await page.evaluate(() => stopGeneration());
  await page.waitForTimeout(80);
});
