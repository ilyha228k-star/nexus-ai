const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.goto("/");
});

test("empty composer stays beside the greeting and messages stay compact", async ({ page }) => {
  await page.setViewportSize({width:1280,height:900});
  const initial = await page.evaluate(() => {
    const rect = id => document.getElementById(id).getBoundingClientRect();
    return { hero: rect("hero").bottom, composer: document.querySelector(".composer").getBoundingClientRect().top,
      prompt: rect("prompt").left, thinking: rect("thinkingTrigger").left, send:rect("sendBtn").left };
  });
  expect(initial.composer - initial.hero).toBeLessThan(90);
  expect(initial.composer - initial.hero).toBeGreaterThanOrEqual(-1);
  expect(initial.prompt).toBeLessThan(initial.thinking);
  expect(initial.thinking).toBeLessThan(initial.send);
  await page.route("**/chat-stream", route => route.fulfill({ contentType:"text/event-stream",body:'data: {"t":"Ответ"}\n\ndata: {"done":true}\n\n' }));
  await page.locator("#prompt").fill("Проверка");
  await page.locator("#sendBtn").click();
  await expect(page.locator("#chat .assistant")).toHaveCount(1);
  await expect(page.locator("#chat .assistant")).toContainText("Ответ");
  await expect(page.locator("#chat .assistant")).not.toContainText("Ответ не завершён");
  const after = await page.evaluate(() => {
    const user=document.querySelector("#chat .message.user .bubble").getBoundingClientRect();
    const assistant=document.querySelector("#chat .message.assistant .bubble").getBoundingClientRect();
    const comp=document.querySelector(".composer").getBoundingClientRect();
    return {userHeight:user.height,userLeft:user.left,assistantLeft:assistant.left,composerBottom:comp.bottom};
  });
  expect(after.userHeight).toBeLessThan(85);
  expect(after.userLeft).toBeGreaterThan(after.assistantLeft);
  expect(after.composerBottom).toBeGreaterThan(800);
});

test("appearance controls persist and the actual workshop opens directly", async ({ page }) => {
  await page.locator('[data-view="settingsView"]').click();
  await page.locator('[data-settings-tab="appearance"]').click();
  await expect(page.locator("#appearancePreview")).toBeVisible();
  await page.locator('[data-effect="none"]').click();
  await page.reload();
  await page.locator('[data-view="settingsView"]').click();
  await page.locator('[data-settings-tab="appearance"]').click();
  await expect(page.locator('[data-effect="none"]')).toHaveClass(/selected/);
  await expect(page.locator("#appearancePreview")).toBeVisible();
  await page.locator('[data-view="toolsView"]').click();
  await expect(page.locator("#workspaceFilePath")).toBeVisible();
  await expect(page.locator("#workspaceSaveFile")).toBeVisible();
});

test("style catalog has distinct artwork and non-overlapping rows at desktop and mobile width", async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({width,height:844});
    if (width < 701) await page.locator("#menuBtn").click();
    await page.locator('[data-view="animationsView"]').click();
    await page.locator("#cfOpenStyles").click();
    await expect(page.locator("#cfStyleGrid .cf-style-card")).toHaveCount(12);
    const layout=await page.locator("#cfStyleGrid .cf-style-card").evaluateAll(cards=>{
      const rects=cards.map(c=>c.getBoundingClientRect());
      return {rowOverlap:rects.some((a,i)=>rects.slice(i+1).some(b=>
        Math.min(a.right,b.right)-Math.max(a.left,b.left)>5 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>5)),
        imageCount: new Set(cards.map(c=>c.querySelector("img")?.getAttribute("src")).filter(Boolean)).size};
    });
    expect(layout.rowOverlap).toBe(false);
    expect(layout.imageCount).toBe(12);
    await page.locator("#cfCloseStyles").click();
  }
});
