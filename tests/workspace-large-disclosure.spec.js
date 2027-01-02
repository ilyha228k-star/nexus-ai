const {test,expect}=require('@playwright/test');
async function nav(page,view){const btn=page.locator('[data-view="'+view+'"]').first();if(!await btn.isVisible())await page.locator('#menuBtn').click();await btn.click();}
test('empty local binary storage is one compact native disclosure at 390 and 320; upload remains discoverable',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.route('https://**',r=>r.abort());await page.goto('/');await nav(page,'toolsView');
 const box=page.locator('#sirenaLargeDisclosure'),header=box.locator('summary'),status=page.locator('#sirenaLargeDisclosureStatus');
 await expect(status).toHaveText('0 · 0 Б');await expect(box).not.toHaveAttribute('open','');await expect(page.locator('#sirenaLargeUpload')).toBeHidden();
 await expect(page.locator('#workspaceNewFile')).toBeVisible();
 for(const w of [390,320]){await page.setViewportSize({width:w,height:844});
  const m=await header.evaluate(el=>({height:el.getBoundingClientRect().height,width:document.documentElement.scrollWidth,view:innerWidth}));
  expect(m.height).toBeLessThan(70);expect(m.width).toBeLessThanOrEqual(m.view+1);}
 await header.focus();await page.keyboard.press('Enter');await expect(page.locator('#sirenaLargeUpload')).toBeVisible();
 await expect(page.locator('#sirenaLargeSummary')).toContainText('не свободное место на диске');
 await page.locator('#sirenaLargeInput').setInputFiles({name:'test-upload.bin',mimeType:'application/octet-stream',buffer:Buffer.alloc(2048,21)});
 await expect(status).toHaveText('1 · 2.0 КБ');await expect(page.locator('#sirenaLargeFiles')).toContainText('test-upload.bin');
 await header.click();await expect(page.locator('#sirenaLargeFiles')).toBeHidden();
 await page.evaluate(()=>renderSirenaLargeFiles());await expect(status).toHaveText('1 · 2.0 КБ');await expect(page.locator('#sirenaLargeFiles')).toBeHidden();
 await header.click();await expect(page.locator('#sirenaLargeFiles')).toBeVisible();
});
test('newly found local media is revealed, then account change removes header count and rows',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');await nav(page,'toolsView');
 const box=page.locator('#sirenaLargeDisclosure'),status=page.locator('#sirenaLargeDisclosureStatus');
 await expect(status).toHaveText('0 · 0 Б');
 await page.evaluate(async()=>{await sirenaLargeFileSave(new File([new Uint8Array(10)],'local-only.bin'));await renderSirenaLargeFiles();});
 await expect(status).toHaveText('1 · 10 Б');await expect(page.locator('#sirenaLargeFiles')).toBeVisible();
 await page.evaluate(()=>{document.dispatchEvent(new Event('sirena-account-changing'));sirenaWorkspaceEpoch+=2;});
 await expect(status).toHaveText('Локально');await expect(status).not.toHaveAttribute('title',/.+/);await expect(page.locator('#sirenaLargeFiles')).toBeEmpty();await expect(box).not.toHaveAttribute('open','');
});
