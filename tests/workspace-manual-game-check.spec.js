const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{
 test.setTimeout(90000);
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.locator('[data-view="toolsView"]').click();
 await expect(page.locator('#workspaceManualGameOpen')).toBeVisible();
});
async function save(page,path,content){
 await page.evaluate(({path,content})=>sirenaWorkspaceOperation({operation:'write',path,content}),{path,content});
 await page.getByRole('button',{name:path,exact:true}).click();
}
async function start(page,mobile=false){
 await page.locator('#workspaceManualGameOpen').click();
 if(mobile)await page.locator('#workspaceManualGameViewport').selectOption('mobile');
 await page.locator('#workspaceManualGameStart').click();
}
test('manual saved HTML runs real local JS, reports layout and errors, never sends to model or enables CDN',async({page})=>{
 const requests=[];
 await page.route('https://cdn.jsdelivr.net/**',r=>{requests.push(r.request().url());return r.abort();});
 await save(page,'game/main.js','document.querySelector("button").textContent="LOCAL_OK";console.error("BUG_FIX_ME");requestAnimationFrame(()=>{});');
 const html='<button style="position:absolute;left:440px">Before</button><canvas id="c" width="20" height="20"></canvas><img src="https://cdn.jsdelivr.net/test-image.png"><iframe src="https://cdn.jsdelivr.net/test-frame.html"></iframe><script src="main.js"></script><script src="https://cdn.jsdelivr.net/local-test-forbidden.js"></script><script>c.getContext("2d").fillRect(0,0,20,20);fetch("https://cdn.jsdelivr.net/local-test-fetch").catch(()=>{});</script>';
 await save(page,'game/index.html',html);
 await page.locator('#workspacePreviewCdn').check();
 const baseline=await page.evaluate(()=>localStorage.getItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)));
 const apiCalls=[];page.on('request',req=>{if(/\/chat(?:-stream)?(?:[/?]|$)/.test(req.url())&&req.method()==='POST')apiCalls.push(req.url());});
 await start(page,true);
 await expect(page.locator('#workspaceManualGameSummary')).toContainText('Обнаружены проблемы',{timeout:25000});
 await expect(page.locator('#workspaceManualGameSummary')).toContainText('390 × 844');
 await expect(page.locator('#workspaceManualGameResults')).toContainText('BUG_FIX_ME');
 await expect(page.locator('#workspaceManualGameResults')).toContainText('Прохождение игры не подтверждено');
 await page.getByText('Подробный отчёт',{exact:true}).click();
 const report=JSON.parse(await page.locator('#workspaceManualGameResults pre').textContent());
 expect(report.behaviorVerified).toBe(false);expect(report.consoleErrors).toContain('BUG_FIX_ME');
 expect(report.layout.offscreen.map(x=>x.label)).toContain('LOCAL_OK');
 expect(report.screenshotCaptured).toBe(true);
 expect(requests).toEqual([]);expect(apiCalls).toEqual([]);
 expect(await page.evaluate(()=>localStorage.getItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)))).toBe(baseline);
 await expect(page.locator('#workspaceFilePath')).toHaveValue('game/index.html');
 await expect(page.locator('#workspaceFileContent')).toHaveValue(html);
 await expect(page.locator('#workspacePreviewCdn')).toBeChecked();
 await expect(page.locator('iframe[title="SIRENA Game Test"]')).toHaveCount(0);
 await expect(page.locator('#workspaceGameScreenshot')).toHaveCount(0);
});
test('dirty draft or changed saved source rejected without replacing text or testing',async({page})=>{
 await save(page,'draft.html','<button>Saved</button>');
 await page.locator('#workspaceFileContent').fill('<button>Unsaved</button>');
 await start(page);
 await expect(page.locator('#workspaceManualGameSummary')).toContainText('несохранённый черновик');
 await expect(page.locator('iframe[title="SIRENA Game Test"]')).toHaveCount(0);
 await expect(page.locator('#workspaceFileContent')).toHaveValue('<button>Unsaved</button>');
 expect(await page.evaluate(()=>sirenaWorkspaceFiles[0].content)).toBe('<button>Saved</button>');
 await page.locator('#workspaceFileContent').fill('<button>Saved</button>');
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:'write',path:'draft.html',content:'<button>Cloud update</button>'}));
 await page.locator('#workspaceManualGameStart').click();
 await expect(page.locator('#workspaceManualGameSummary')).toContainText('Сохранённый файл изменился');
 await expect(page.locator('#workspaceFileContent')).toHaveValue('<button>Saved</button>');
});
test('cancel, edit, file switch, dependency change and view exit discard reports and running frame',async({page})=>{
 await save(page,'other.html','<button>Other</button>');
 await save(page,'main.html','<button>Start</button><script>requestAnimationFrame(()=>{})</script>');
 const frame=page.locator('iframe[title="SIRENA Game Test"]'),panel=page.locator('#workspaceManualGamePanel');
 await start(page);
 await expect(frame).toHaveCount(1);await page.locator('#workspaceManualGameClose').click();
 await expect(frame).toHaveCount(0);await expect(panel).toBeHidden();
 await start(page);await expect(frame).toHaveCount(1);
 await page.getByRole('button',{name:'other.html',exact:true}).click();
 await expect(frame).toHaveCount(0);await expect(panel).toBeHidden();
 await start(page);await expect(frame).toHaveCount(1);
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:'write',path:'main.html',content:'<button>Updated</button>'}));
 await expect(frame).toHaveCount(0);await expect(panel).toBeHidden();
 await start(page);await expect(frame).toHaveCount(1);
 await page.locator('[data-view="chatView"]').first().click();
 await expect(frame).toHaveCount(0);await expect(panel).toBeHidden();
 await page.locator('[data-view="toolsView"]').click();
 await start(page);await expect(frame).toHaveCount(1);
 await page.locator('#workspaceFileContent').fill('<button>Dirty</button>');
 await expect(frame).toHaveCount(0);await expect(panel).toBeHidden();
 await expect(page.locator('#workspaceManualGameResults')).toBeEmpty();
});
test('mobile view manual diagnostic results clear on same-account re-entry and fit viewport',async({page})=>{
 await save(page,'mobile.html','<button>Start</button>');
 await page.setViewportSize({width:390,height:844});
 await start(page,true);
 await expect(page.locator('#workspaceManualGameSummary')).toContainText('Основные ошибки не найдены',{timeout:25000});
 for(const width of [390,320]){
 await page.setViewportSize({width,height:844});
 const dims=await page.evaluate(()=>({width:document.documentElement.scrollWidth,view:innerWidth,panel:$("workspaceManualGamePanel").scrollWidth,client:$("workspaceManualGamePanel").clientWidth}));
 expect(dims.width).toBeLessThanOrEqual(dims.view+1);expect(dims.panel).toBeLessThanOrEqual(dims.client+1);
 }
 await page.evaluate(()=>{document.dispatchEvent(new Event("sirena-account-changing"));sirenaWorkspaceEpoch+=2;});
 await expect(page.locator('#workspaceManualGamePanel')).toBeHidden();await expect(page.locator('#workspaceManualGameResults')).toBeEmpty();
});
