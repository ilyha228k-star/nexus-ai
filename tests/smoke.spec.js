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
