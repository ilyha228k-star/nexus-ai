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
