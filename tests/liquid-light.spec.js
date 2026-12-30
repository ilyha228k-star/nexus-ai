const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("https://**", route => route.abort());
  await page.addInitScript(() => {
    window.__liquidFrameCount = 0;
    const nativeFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => {
      if (["movePointer", "drawBackground"].includes(callback.name)) window.__liquidFrameCount++;
      return nativeFrame(callback);
    };
  });
  await page.goto("/");
  await expect(page.locator("#sirena-liquid-wash")).toBeAttached();
});

const current = page => page.evaluate(() => ({
  effect: document.body.dataset.liquidEffect,
  motion: document.body.dataset.liquidMotion,
  canvas: [$("fx").width, $("fx").height],
  pointerHidden: $("sirena-pointer-glow").hidden,
  washHidden: $("sirena-liquid-wash").hidden,
  drift: getComputedStyle($("sirena-liquid-wash"), "::before").animationName,
  logoPaused: document.querySelector("#hero .sirena-mark").animationsPaused(),
  frames: window.__liquidFrameCount
}));

test("Liquid Light has no idle canvas loop, and cursor tracking settles", async ({ page }) => {
  const initial = await current(page);
  expect(initial.canvas).toEqual([0, 0]);
  expect(initial.frames).toBe(0);
  const cursor = page.locator("#sirena-pointer-glow");
  await expect(cursor).toHaveCSS("pointer-events", "none");
  await page.mouse.move(600, 350);
  await page.mouse.move(900, 420, { steps: 4 });
  await expect(cursor).toHaveClass(/is-visible/);
  await expect.poll(async () => (await current(page)).frames).toBeGreaterThan(0);
  await expect(cursor).not.toHaveClass(/is-visible/, { timeout: 3000 });
  const idle = (await current(page)).frames;
  // Two real browser frames verify no decorative frame scheduled itself.
  await page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect((await current(page)).frames).toBe(idle);
});

test("saved effects Off, intensity zero and motion Off stop moving layers", async ({ page }) => {
  await page.evaluate(() => { settings.effect = "none"; applyTheme(); });
  await expect.poll(() => current(page)).toMatchObject({
    effect: "none", motion: "off", washHidden: true, pointerHidden: true, logoPaused: true, drift: "none"
  });
  await page.reload();
  await expect.poll(() => current(page)).toMatchObject({ effect: "none", logoPaused: true, frames: 0 });
  await page.evaluate(() => {
    settings.effect = "aurora"; applyTheme();
    $("intensity").value = "0";
    $("intensity").dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect.poll(() => current(page)).toMatchObject({
    effect: "none", motion: "off", washHidden: true, pointerHidden: true, logoPaused: true
  });
  await page.evaluate(() => { settings.intensity = 55; settings.motion = "off"; applyTheme(); });
  await expect.poll(() => current(page)).toMatchObject({
    effect: "aurora", motion: "off", pointerHidden: true, washHidden: false, logoPaused: true, drift: "none"
  });
});

test("reduced motion, mobile viewport and hidden tab suspend decorative movement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => current(page)).toMatchObject({ motion: "off", pointerHidden: true, logoPaused: true, drift: "none" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => current(page)).toMatchObject({ motion: "on", pointerHidden: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => current(page)).toMatchObject({ motion: "off", pointerHidden: true, logoPaused: true, drift: "none" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => current(page)).toMatchObject({ motion: "on" });
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => current(page)).toMatchObject({ motion: "off", pointerHidden: true, logoPaused: true, drift: "none" });
});
