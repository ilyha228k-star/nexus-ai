const { test, expect } = require("@playwright/test");

async function openApp(page) {
  const response = await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30_000 });
  expect(response && response.status(), "SIRENA should return a successful HTTP response").toBeLessThan(400);
  await expect(page.locator("#chatView")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#prompt")).toBeVisible();
  await expect(page.locator("#sendBtn")).toBeVisible();
}

test("app loads with the main chat composer", async ({ page }) => {
  await openApp(page);
  await expect(page).toHaveTitle("SIRENA AI");
  await expect(page.locator("#newChatBtn")).toBeVisible();
});

test("provider picker opens and exposes provider options", async ({ page }) => {
  await openApp(page);
  await page.locator("#providerTrigger").click();
  await expect(page.locator("#providerMenu")).toBeVisible();
  await expect(page.locator("#providerMenu .provider-item").first()).toBeAttached();
});

test("sidebar navigation switches between all primary workspaces", async ({ page }) => {
  await openApp(page);
  for (const viewId of ["toolsView", "extensionsView", "mcpHubView", "memoryView", "animationsView", "settingsView", "chatView"]) {
    const nav = page.locator('.nav-btn[data-view="' + viewId + '"]');
    await expect(nav).toBeVisible();
    await nav.click();
    await expect(page.locator("#" + viewId)).toHaveClass(/active/, { timeout: 5_000 });
    await expect(page.locator("#" + viewId)).toBeVisible();
  }
});

test("settings workspace opens and returns to chat", async ({ page }) => {
  await openApp(page);
  await page.locator('.nav-btn[data-view="settingsView"]').click();
  await expect(page.locator("#settingsView")).toBeVisible();
  await expect(page.locator("#settingsView h2")).toHaveText("Настройки");
  await page.locator('.nav-btn[data-view="chatView"]').click();
  await expect(page.locator("#chatView")).toBeVisible();
});

test("new chat resets the composer and exits Multi-AI mode", async ({ page }) => {
  test.setTimeout(30_000);
  await openApp(page);
  await page.locator("#prompt").fill("temporary text");
  await page.locator("#newChatBtn").click();
  await expect(page.locator("#prompt")).toHaveValue("");
  await expect(page.locator("#pageName")).toHaveText("Новый чат");
  await page.locator("#attachTrigger").click();
  await expect(page.locator("#attachPicker")).toHaveClass(/open/);
  await expect(page.locator("#multiAiOption")).toBeVisible();
  await page.locator("#multiAiOption").click();
  await expect(page.locator("body")).toHaveClass(/multi-ai-mode/, { timeout: 5_000 });
  await page.locator("#newChatSidebar").click();
  await expect(page.locator("body")).not.toHaveClass(/multi-ai-mode/);
  await expect(page.locator("#chatView")).toBeVisible();
  await expect(page.locator("#prompt")).toHaveValue("");
});

test("attachment menu opens and closes without leaving chat", async ({ page }) => {
  await openApp(page);
  await page.locator("#attachTrigger").click();
  await expect(page.locator("#attachPicker")).toHaveClass(/open/);
  await expect(page.locator("#addPhotoBtn")).toBeVisible();
  await expect(page.locator("#addFileBtn")).toBeVisible();
  await page.locator("#prompt").click();
  await expect(page.locator("#attachPicker")).not.toHaveClass(/open/);
});

test("Animations style library opens, filters, and selects a style", async ({ page }) => {
  await openApp(page);
  await page.locator('.nav-btn[data-view="animationsView"]').click();
  await expect(page.locator("#animationsView")).toBeVisible();
  await page.locator("#cfOpenStyles").click();
  await expect(page.locator("#cfStyleOverlay")).toBeVisible();
  await expect(page.locator("#cfStyleGrid .cf-style-card")).toHaveCount(31);
  await page.locator('#cfFilters [data-filter="3d"]').click();
  await expect(page.locator("#cfStyleGrid .cf-style-card").first()).toBeVisible();
  await page.locator("#cfStyleGrid .cf-style-card").first().click();
  await expect(page.locator("#cfStyleOverlay")).toBeHidden();
  await expect(page.locator("#cfSelected")).toBeVisible();
});

test("mobile layout keeps composer and primary controls inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  const metrics = await page.evaluate(() => {
    const composer = document.querySelector(".composer").getBoundingClientRect();
    const prompt = document.querySelector("#prompt").getBoundingClientRect();
    const attach = document.querySelector("#attachTrigger").getBoundingClientRect();
    const send = document.querySelector("#sendBtn").getBoundingClientRect();
    return {
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      composerLeft: composer.left,
      composerRight: composer.right,
      promptLeft: prompt.left,
      promptRight: prompt.right,
      attachRight: attach.right,
      sendLeft: send.left,
      composerBottom: composer.bottom,
      viewportHeight: window.innerHeight
    };
  });
  expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.composerLeft).toBeGreaterThanOrEqual(0);
  expect(metrics.composerRight).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.promptLeft).toBeGreaterThanOrEqual(metrics.attachRight - 1);
  expect(metrics.promptRight).toBeLessThanOrEqual(metrics.sendLeft + 1);
  expect(metrics.composerBottom).toBeLessThanOrEqual(metrics.viewportHeight + 1);
});

test("mobile navigation drawer opens and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await page.locator("#menuBtn").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.locator('.nav-btn[data-view="settingsView"]').click();
  await expect(page.locator("#settingsView")).toBeVisible();
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
});

test("Multi-AI live session completes and renders its final response", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    const originalWebSocket = window.WebSocket;
    const originalAddMessage = window.addMessage;
    const originalPythonWarmup = window.ensureSirenaPythonWorker;
    let capturedMessage = null;

    class MockWebSocket {
      static OPEN = 1;
      constructor() {
        this.readyState = 1;
        queueMicrotask(() => this.onopen && this.onopen());
      }
      send(raw) {
        const message = JSON.parse(raw);
        if (message.type === "start") {
          queueMicrotask(() => this.onmessage && this.onmessage({
            data: JSON.stringify({ type: "complete", reply: "Multi-AI test response", provider: "mock" })
          }));
        }
      }
      close() { this.readyState = 3; }
    }

    window.WebSocket = MockWebSocket;
    window.addMessage = (...args) => { capturedMessage = args; };
    window.ensureSirenaPythonWorker = async () => true;
    try {
      const typing = document.createElement("div");
      typing.innerHTML = "<span>Thinking</span>";
      document.querySelector("#chat").appendChild(typing);
      const completed = await tryMultiAiLive({ messages: [] }, null, typing);
      return { completed, capturedMessage, panelCount: document.querySelectorAll(".multi-live-panel").length };
    } finally {
      window.WebSocket = originalWebSocket;
      window.addMessage = originalAddMessage;
      window.ensureSirenaPythonWorker = originalPythonWarmup;
    }
  });

  expect(result.completed).toBe(true);
  expect(result.capturedMessage).not.toBeNull();
  expect(result.capturedMessage[1]).toBe("Multi-AI test response");
  expect(result.panelCount).toBe(1);
});
