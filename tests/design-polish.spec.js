const {test, expect}=require("@playwright/test");

test.beforeEach(async ({page})=>{
  await page.route("https://**", route=>route.abort());
  await page.goto("/");
});

test("provider popover stays on top, scrolls and selects at narrow and wide viewports",async({page})=>{
  for (const width of [390,768,1280]) {
    await page.setViewportSize({width,height:550});
    const menu=page.locator("#providerMenu");
    await page.locator("#providerTrigger").click();
    await expect(menu).toBeVisible();
    // The allowlist has changed over time. Stress the same CSS with inert
    // extra options to exercise the overflow of a longer provider list.
    await menu.evaluate(node=>{
      for(let i=0;i<18;i++) {
        const option=document.createElement("button");
        option.type="button"; option.className="provider-item test-extra";
        option.disabled=true; option.textContent="Тест длинного списка моделей "+i;
        node.appendChild(option);
      }
      node.scrollTop=node.scrollHeight;
    });
    const info=await menu.evaluate(node=>{
      const r=node.getBoundingClientRect(),last=node.lastElementChild.getBoundingClientRect();
      const x=(last.left+last.right)/2, y=Math.min(r.bottom-9,(last.top+last.bottom)/2);
      const hit=document.elementFromPoint(x,y);
      return {inViewport:r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
        scrollable:node.scrollHeight>node.clientHeight&&node.scrollTop>0,
        hit:node.contains(hit)};
    });
    expect(info).toEqual({inViewport:true,scrollable:true,hit:true});
    await menu.evaluate(node=>{node.querySelectorAll(".test-extra").forEach(n=>n.remove());node.scrollTop=0});
    await menu.locator('[data-provider="auto"]').click();
    await expect(menu).toBeHidden();
    await expect(page.locator("#providerSelect")).toHaveValue("auto");
  }
});

test("long recent list remains searchable, selected and keyboard accessible",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{
    chats.length=0;
    for(let i=0;i<45;i++) chats.push({id:"design-"+i,title:"Название длинной переписки "+i+" — тест длинного заголовка",messages:[],updatedAt:i});
    openChat("design-30"); renderHistory();
  });
  await page.locator("#menuBtn").click();
  const history=page.locator("#chatHistory");
  await expect(history.locator(".history-item")).toHaveCount(45);
  await expect(history.locator(".history-item.active")).toHaveAttribute("aria-current","true");
  const list=await history.evaluate(node=>({scrollable:node.scrollHeight>node.clientHeight,
    horizontalOverflow:node.scrollWidth>node.clientWidth+1}));
  expect(list).toEqual({scrollable:true,horizontalOverflow:false});
  await page.locator("#chatSearch").fill("переписки 30");
  await expect(history.locator(".history-item")).toHaveCount(1);
  await expect(history.locator(".history-item")).toHaveAccessibleName(/переписки 30/);
  await history.locator(".history-item").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#pageName")).toContainText("переписки 30");
});

test("Studio remains chat-first, keeps complete style modal and all controls",async({page})=>{
  for(const width of [390,768,1280]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>showView("animationsView"));
    const prompt=page.locator("#cfPrompt");
    await expect(prompt).toHaveAccessibleName("Идея видео");
    const layout=await page.evaluate(()=>{
      const toolbar=document.querySelector(".anim-composer-tools"),r=toolbar.getBoundingClientRect();
      const prompt=document.querySelector("#cfPrompt").getBoundingClientRect(), ribbon=document.querySelector("#cfStyleRibbon").getBoundingClientRect();
      return {controls:[...toolbar.querySelectorAll("button,select,label")].every(n=>{
        const item=n.getBoundingClientRect();return item.width>0&&item.height>0&&item.left>=r.left-1&&item.right<=r.right+1;
      }), promptFirst:prompt.bottom<ribbon.top, visibleRibbon:ribbon.top<innerHeight};
    });
    expect(layout).toEqual({controls:true,promptFirst:true,visibleRibbon:true});
    await page.locator("#cfOpenStyles").click();
    await expect(page.locator("#cfStyleGrid .cf-style-card")).toHaveCount(12);
    await page.locator("#cfCloseStyles").click();
    await expect(page.locator("#cfQuality option[value='fullhd30']")).toHaveCount(1);
    await expect(page.locator("#cfCreate")).toBeVisible();
    await page.evaluate(()=>showView("chatView"));
    await expect(page.locator("#animationsView")).toBeHidden();
  }
});
