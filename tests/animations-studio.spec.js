const {test,expect}=require("@playwright/test");

test.beforeEach(async({page})=>{
 await page.route("https://**",route=>route.abort());
 await page.goto("/");
 await page.evaluate(()=>showView("animationsView"));
});

test("Studio carousel keeps all 12 selected styles in order, filters and chooses without altering the prompt",async({page})=>{
 await page.emulateMedia({reducedMotion:"reduce"});
 const cards=page.locator("#cfStyleRibbon [data-ribbon-style]");
 await expect(cards).toHaveCount(12);
 expect(await cards.evaluateAll(nodes=>nodes.map(n=>+n.dataset.ribbonStyle))).toEqual(Array.from({length:12},(_,i)=>i));
 await page.fill("#cfPrompt","Моя собственная история");
 await page.locator('#cfRibbonFilters [data-ribbon-filter="2d"]').click();
 await expect(cards).toHaveCount(1);
 expect(await cards.evaluateAll(nodes=>nodes.map(n=>+n.dataset.ribbonStyle))).toEqual([2]);
 await cards.first().focus();await page.keyboard.press("Enter");
 await expect(page.locator("#cfSelectedText")).toHaveText("Стиль: 2D Cartoon Animation");
 await expect(cards.first()).toHaveAttribute("aria-pressed","true");
 await expect(page.locator("#cfPrompt")).toHaveValue("Моя собственная история");
 await page.locator("#cfClear").click();
 await expect(cards.first()).toHaveAttribute("aria-pressed","false");
 await page.locator('#cfRibbonFilters [data-ribbon-filter="all"]').click();
 await page.locator("#cfStyleRibbon").focus();await page.keyboard.press("ArrowRight");
 await expect.poll(()=>page.locator("#cfStyleRibbon").evaluate(n=>n.scrollLeft)).toBeGreaterThan(0);
});

test("Complete catalog opens from carousel, search and keyboard focus restoration work",async({page})=>{
 await page.locator('#cfRibbonFilters [data-ribbon-filter="3d"]').click();
 await page.locator("#cfBrowseStyles").click();
 const modal=page.locator("#cfStyleOverlay"),cards=page.locator("#cfStyleGrid [data-style-index]");
 await expect(modal).toBeVisible();await expect(cards).toHaveCount(12);
 await expect(page.locator("#cfSearch")).toBeFocused();
 await page.locator('#cfFilters [data-filter="2d"]').click();
 await expect(cards).toHaveCount(1);
 await page.fill("#cfSearch","cartoon");
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText("2D Cartoon Animation");
 await page.fill("#cfSearch","несуществующий стиль 123");
 await expect(cards).toHaveCount(0);await expect(page.locator("#cfEmpty")).toBeVisible();
 await page.fill("#cfSearch","cartoon");
 await cards.first().focus();await page.keyboard.press("Enter");
 await expect(modal).toBeHidden();await expect(page.locator("#cfBrowseStyles")).toBeFocused();
 await expect(page.locator("#cfSelectedText")).toContainText("2D Cartoon Animation");
 await page.locator("#cfBrowseStyles").click();
 await expect(cards).toHaveCount(12);await expect(page.locator("#cfSearch")).toHaveValue("");
 await page.keyboard.press("Escape");
 await expect(modal).toBeHidden();await expect(page.locator("#cfBrowseStyles")).toBeFocused();
});

test("Artwork loads local WebP with a same-catalog SVG fallback and no broken source retry loop",async({page})=>{
 // Force a primary image failure, never contact another service.
 await page.route("**/assets/animations/cover-03.webp",route=>route.abort());
 await page.reload();await page.evaluate(()=>showView("animationsView"));
 const valid=page.locator('#cfStyleRibbon [data-ribbon-style="0"] img');
 const fallback=page.locator('#cfStyleRibbon [data-ribbon-style="2"] img');
 await expect(valid).toHaveAttribute("src",/cover-01\.webp$/);
 await fallback.scrollIntoViewIfNeeded();
 await expect(fallback).toHaveAttribute("src",/style-03\.svg$/);
 await expect.poll(()=>fallback.evaluate(n=>n.complete&&n.naturalWidth>0)).toBe(true);
 await expect(fallback).toHaveAttribute("data-fallback","1");
 await page.locator("#cfOpenStyles").click();
 const modalImg=page.locator('#cfStyleGrid [data-style-index="2"] img');
 await expect(modalImg).toHaveAttribute("src",/style-03\.svg$/);
 await expect.poll(()=>modalImg.evaluate(n=>n.complete&&n.naturalWidth>0)).toBe(true);
});

test("Reduced motion and pause are respected; all mobile composer controls remain usable",async({page})=>{
 await page.emulateMedia({reducedMotion:"reduce"});
 await expect(page.locator("#cfRibbonPause")).toBeHidden();
 expect(await page.locator("#cfStyleRibbon .cf-ribbon-caption").first().evaluate(n=>getComputedStyle(n).animationName)).toBe("none");
 await page.emulateMedia({reducedMotion:"no-preference"});
 await expect(page.locator("#cfRibbonPause")).toBeVisible();
 await page.locator("#cfRibbonPause").click();
 await expect(page.locator("#cfRibbonPause")).toHaveAttribute("aria-pressed","true");
 await expect(page.locator(".cf-ribbon-section")).not.toHaveClass(/ribbon-motion/);
 for(const width of [1280,768,390,320]){
  await page.setViewportSize({width,height:844});
  const layout=await page.evaluate(()=>{
   const body=document.documentElement,root=document.querySelector("#animationsView"),tools=document.querySelector(".anim-composer-tools"),bounds=tools.getBoundingClientRect();
   return {overflow:body.scrollWidth>body.clientWidth+1||root.scrollWidth>root.clientWidth+1||tools.scrollWidth>tools.clientWidth+1,
    controls:[...tools.querySelectorAll("button,select,label")].every(node=>{const r=node.getBoundingClientRect();return r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.width>0;})};
  });
  expect(layout).toEqual({overflow:false,controls:true});
 }
 await expect(page.locator("#cfDuration option[value='5 секунд']")).toHaveCount(1);
 await expect(page.locator("#cfQuality option[value='fullhd30']")).toHaveCount(1);
 await expect(page.locator("#cfReferences")).toHaveAttribute("accept",/audio\/\*/);
 await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить");
});

test("catalog preserves approved order, correct original artwork, merged search aliases, and selected style reaches composer",async({page})=>{
 const names=["Roblox Story Shorts","POV Story Shorts","2D Cartoon Animation","Toon Stories","Motivational Stick Figures","3D Explainer","3D Render Animation","Geo Explainer","Ricks Clips Style","Kinetic Typography","SaaS / Keynote Motion","App Promos"];
 const ids=[1,2,3,10,11,13,15,18,19,32,33,35].map(i=>String(i).padStart(2,"0"));
 const cards=page.locator("#cfStyleRibbon [data-ribbon-style]");
 expect(await cards.evaluateAll(nodes=>nodes.map(n=>n.getAttribute("aria-label")))).toEqual(names);
 expect(await cards.evaluateAll(nodes=>nodes.map(n=>n.querySelector("img").getAttribute("src").match(/cover-(\d\d)/)[1]))).toEqual(ids);
 await expect(page.locator("#cfBrowseStyles")).toContainText("Все 12");
 await expect(page.locator('#cfRibbonFilters [data-ribbon-filter="cinema"]')).toHaveCount(0);
 await page.locator("#cfBrowseStyles").click();
 await expect(page.locator("#cfCatalogCount")).toHaveText("12 / 12 стилей");
 await expect(page.locator('#cfFilters [data-filter="cinema"]')).toHaveCount(0);
 await page.locator("#cfSearch").fill("Viral Explainer V2");
 await expect(page.locator("#cfStyleGrid [data-style-index]")).toHaveCount(1);
 await expect(page.locator("#cfStyleGrid [data-style-index]")).toContainText("Ricks Clips Style");
 await page.locator("#cfStyleGrid [data-style-index]").click();
 await expect(page.locator("#cfSelectedText")).toHaveText("Стиль: Ricks Clips Style");
 await page.evaluate(()=>{
  window.createSirenaVideoJob=(options)=>({run:async()=>{window.__submittedStyle=options.style;window.__submittedMode=sirenaContentMode(options);},completionMessage:"Mock test"});
 });
 await page.locator("#cfPrompt").fill("Объясни простую загадку по шагам");
 await page.locator("#cfCreate").click();
 await expect.poll(()=>page.evaluate(()=>window.__submittedStyle)).toBe("Ricks Clips Style");
 expect(await page.evaluate(()=>window.__submittedMode)).toBe("mixed");
 await expect(page.locator("#cfStatus")).toHaveText("Mock test");
});
