const {test,expect}=require("@playwright/test");

test.beforeEach(async({page})=>{
  await page.route("https://**",route=>route.abort());
  await page.goto("/");
});

for(const [width,height] of [[320,568],[390,844],[768,1024],[844,390],[1280,800]]){
  test(`chat popovers fit the real viewport and controls stay reachable (${width}×${height})`,async({page})=>{
    await page.setViewportSize({width,height});
    const rect=async id=>await page.locator(id).boundingBox();
    const composer=await rect(".composer"), prompt=await rect("#prompt");
    expect(prompt.width).toBeGreaterThan(width<=370?230:130);
    expect(prompt.x).toBeGreaterThanOrEqual(composer.x);
    expect(prompt.x+prompt.width).toBeLessThanOrEqual(composer.x+composer.width+1);
    await expect(page.locator("#prompt")).toHaveAccessibleName("Сообщение");
    await page.locator("#attachTrigger").click();
    await expect(page.locator("#attachMenu")).toBeVisible();
    await page.waitForTimeout(200);
    const anchor=await rect(".composer"), pop=await rect("#attachMenu");
    expect(pop.y).toBeGreaterThanOrEqual(54);
    expect(pop.y+pop.height).toBeLessThanOrEqual(anchor.y+1);
    expect(pop.x).toBeGreaterThanOrEqual(0);
    expect(pop.x+pop.width).toBeLessThanOrEqual(width+1);
    await expect(page.locator("#addPhotoBtn")).toBeInViewport();
    // The lowest setting is reachable by natural menu scroll, not another page.
    const last=page.locator("#multiAiSubagents");
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await last.evaluate(n=>{let r=n.getBoundingClientRect();return document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)===n})).toBe(true);
    await page.locator("#attachTrigger").click();
    await expect(page.locator("#attachPicker")).not.toHaveClass(/open/);
    await page.locator("#thinkingTrigger").click();
    await expect(page.locator("#thinkingMenu")).toBeVisible();
    await page.locator('#thinkingMenu [data-level="high"]').click();
    await expect(page.locator("#thinkingLevel")).toHaveValue("high");
  });
}
test("offscreen mobile drawer is not keyboard-focusable and scrim blocks the underlying app", async({page})=>{
  await page.setViewportSize({width:390,height:844});
  expect(await page.locator("#sidebar").evaluate(n=>getComputedStyle(n).visibility)).toBe("hidden");
  await page.locator("#menuBtn").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  expect(await page.locator("#sidebar").evaluate(n=>getComputedStyle(n).visibility)).toBe("visible");
  const trigger=await page.locator("#providerTrigger").boundingBox();
  await page.mouse.click(trigger.x+trigger.width/2,trigger.y+trigger.height/2);
  await expect(page.locator("#sidebar")).not.toHaveClass(/open/);
  await expect(page.locator("#providerMenu")).toBeHidden();
});
test("workshop safety checkbox and settings switch align; controls remain functional",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.locator("#menuBtn").click();
  await page.locator('[data-view="toolsView"]').click();
  await page.locator("#workspaceFilePath").fill("index.html");
  await page.locator("#workspaceFileContent").fill("<h1>Test</h1>");
  await page.locator("#workspaceSaveFile").click();
  await expect(page.locator("#workspaceFileList")).toContainText("index.html");
  const box=page.locator("#workspacePreviewCdn");
  await expect(box).not.toBeChecked();
  await box.check(); await expect(box).toBeChecked();
  await box.uncheck(); await expect(box).not.toBeChecked();
  const display=await box.evaluate(n=>getComputedStyle(n.parentElement).display);
  expect(display).toBe("grid");
  await page.locator("#menuBtn").click();
  await page.locator('[data-view="settingsView"]').click();
  const setting=page.locator('#settingsView .setting-control').filter({has:page.locator('.switch')}).first();
  expect(await setting.evaluate(n=>getComputedStyle(n).flexDirection)).toBe("row");
});
