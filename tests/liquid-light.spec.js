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
  cursor: document.body.dataset.liquidCursor,
  motion: document.body.dataset.liquidMotion,
  backgroundMotion: document.body.dataset.liquidBackgroundMotion,
  canvas: [$("fx").width, $("fx").height],
  pointerHidden: $("sirena-pointer-glow").hidden,
  pointerWidth: $("sirena-pointer-glow").getBoundingClientRect().width,
  washHidden: $("sirena-liquid-wash").hidden,
  drift: getComputedStyle($("sirena-liquid-wash"), "::before").animationName,
  drift2: getComputedStyle($("sirena-liquid-wash"), "::after").animationName,
  drift3: getComputedStyle(document.querySelector(".sirena-liquid-blob")).animationName,
  drift4: getComputedStyle(document.querySelector(".sirena-liquid-drop.cool")).animationName,
  drift5: getComputedStyle(document.querySelector(".sirena-liquid-drop.warm")).animationName,
  logoPaused: document.querySelector("#hero .sirena-mark").animationsPaused(),
  frames: window.__liquidFrameCount
}));

test("Liquid Light tracks pointer instantly, cycles colour and has no animation-frame loop", async ({ page }) => {
  const initial = await current(page);
  expect(initial.canvas).toEqual([0, 0]);
  expect(initial.frames).toBe(0);
  expect(initial.cursor).toBe("prism");
  expect(initial.pointerWidth).toBe(28);
  expect(initial.drift).toBe("sirena-lava-blue");
  expect(initial.drift2).toBe("sirena-lava-violet");
  expect(initial.drift3).toBe("sirena-lava-rose");
  expect(initial.drift4).toBe("sirena-drop-cool");
  expect(initial.drift5).toBe("sirena-drop-warm");
  const cursor = page.locator("#sirena-pointer-glow");
  await expect(cursor).toHaveCSS("pointer-events", "none");
  await page.mouse.move(600, 350);
  await page.mouse.move(900, 420, { steps: 4 });
  await expect(cursor).toHaveClass(/is-visible/);
  expect(await cursor.evaluate(node => node.style.transform)).toContain("900px, 420px");
  await expect(cursor).toHaveCSS("animation-name", "sirena-pointer-spectrum");
  const firstGradient = await cursor.evaluate(el=>getComputedStyle(el,"::before").backgroundImage);
  await expect.poll(()=>cursor.evaluate(el=>getComputedStyle(el,"::before").backgroundImage),{timeout:750}).not.toBe(firstGradient);
  expect((await current(page)).frames).toBe(0);
  await expect(cursor).not.toHaveClass(/is-visible/, { timeout: 3000 });
  await expect(cursor).toHaveCSS("animation-name", "none");
  const idle = (await current(page)).frames;
  await page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect((await current(page)).frames).toBe(idle);
});

test("background and cursor controls work independently and persist after reload", async ({ page }) => {
  await page.locator('[data-view="settingsView"]').click();
  await page.locator('[data-settings-tab="appearance"]').click();
  await page.locator('[data-effect="none"]').click();
  await expect.poll(() => current(page)).toMatchObject({
    effect: "none", backgroundMotion: "off", washHidden: true, cursor: "prism", pointerHidden: false, drift: "none"
  });
  await page.locator('[data-cursor-glow="pearl"]').click();
  await page.locator('#cursorGlowSize').fill("38");
  await page.locator('#cursorGlowIntensity').fill("80");
  await expect(page.locator('#appearancePreview')).toHaveAttribute("data-preview-cursor", "pearl");
  await expect(page.locator('#cursorGlowSizeValue')).toHaveText("38 px");
  await expect(page.locator('#cursorGlowIntensityValue')).toHaveText("80%");
  await page.reload();
  await expect.poll(() => current(page)).toMatchObject({
    effect: "none", cursor: "pearl", pointerWidth: 38, washHidden: true, pointerHidden: false
  });
  await page.locator('[data-view="settingsView"]').click();
  await page.locator('[data-settings-tab="appearance"]').click();
  await expect(page.locator('[data-cursor-glow="pearl"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#appearancePreview')).toHaveAttribute("data-preview-cursor", "pearl");
  await expect(page.locator('#cursorGlowIntensity')).toHaveValue("80");
  await page.locator('[data-effect="aurora"]').click();
  await page.locator('[data-cursor-glow="none"]').click();
  await expect.poll(() => current(page)).toMatchObject({
    effect:"aurora", backgroundMotion:"on", cursor:"none", pointerHidden:true, washHidden:false, drift:"sirena-lava-blue"
  });
  await page.locator('#intensity').fill("0");
  await expect.poll(() => current(page)).toMatchObject({
    effect: "none", cursor: "none", motion: "off", washHidden: true, pointerHidden: true, logoPaused: true,
    drift:"none", drift2:"none", drift3:"none", drift4:"none", drift5:"none"
  });
  await page.locator('[data-cursor-glow="prism"]').click();
  await expect.poll(() => current(page)).toMatchObject({ effect:"none", cursor:"prism", pointerHidden:false });
  await page.locator('#cursorGlowIntensity').fill("0");
  await expect.poll(() => current(page)).toMatchObject({ effect:"none", cursor:"none", pointerHidden:true, motion:"off" });
});

test("reduced motion, motion Off and hidden tab suspend both effects and logo", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => current(page)).toMatchObject({
    motion: "off", backgroundMotion:"off", pointerHidden: true, logoPaused: true, drift: "none", drift2:"none", drift3:"none", drift4:"none", drift5:"none"
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => current(page)).toMatchObject({ motion: "on", pointerHidden: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => current(page)).toMatchObject({ motion:"on", pointerHidden:false });
  expect((await current(page)).pointerWidth).toBeLessThanOrEqual(44);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { settings.motion = "off"; applyTheme(); });
  await expect.poll(() => current(page)).toMatchObject({ motion:"off", pointerHidden:true, washHidden:false, drift:"none" });
  await page.evaluate(() => { settings.motion = "on"; applyTheme(); });
  await expect.poll(() => current(page)).toMatchObject({ motion:"on", pointerHidden:false });
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => current(page)).toMatchObject({ motion:"off", pointerHidden:true, logoPaused:true, drift:"none", drift2:"none", drift3:"none", drift4:"none", drift5:"none" });
});

test("touch device receives a static background and no cursor halo", async ({ browser }) => {
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const mobile = await context.newPage();
  await mobile.route("https://**", route => route.abort());
  try {
    await mobile.goto("/");
    await expect.poll(() => current(mobile)).toMatchObject({
      effect:"aurora", cursor:"prism", motion:"off", backgroundMotion:"off", pointerHidden:true, washHidden:false,
      logoPaused:true, drift:"none", drift2:"none", drift3:"none", drift4:"none", drift5:"none"
    });
  } finally {
    await context.close();
  }
});

test("legacy disabled effects migrate to disabled cursor before independent changes", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("nexus_settings", JSON.stringify({effect:"none",intensity:55})));
  await page.reload();
  await expect.poll(() => current(page)).toMatchObject({effect:"none",cursor:"none",washHidden:true,pointerHidden:true});
  await page.evaluate(() => { settings.effect = "aurora"; applyTheme(); });
  await expect.poll(() => current(page)).toMatchObject({effect:"aurora",cursor:"none",washHidden:false,pointerHidden:true});
});


test("old cloud size migrates to the compact ring and the new size persists", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("nexus_settings", JSON.stringify({effect:"aurora",cursorGlow:"prism",cursorGlowSize:88,cursorGlowIntensity:70})));
  await page.reload();
  await expect.poll(() => current(page)).toMatchObject({cursor:"prism",pointerWidth:32});
  await page.reload();
  await expect.poll(() => current(page)).toMatchObject({cursor:"prism",pointerWidth:32});
});


test("native cursor stays unchanged while the light follows immediately", async ({page}) => {
  const glow=page.locator("#sirena-pointer-glow");
  await page.locator("#prompt").hover();
  await expect(page.locator("#prompt")).toHaveCSS("cursor","text");
  await page.mouse.move(1050, 350);
  expect(await glow.evaluate(el=>el.style.transform)).toContain("1050px, 350px");
  await expect(glow).toHaveCSS("pointer-events","none");
  expect(await glow.evaluate(el=>getComputedStyle(el,"::before").maskImage)).toContain("radial-gradient");
});
