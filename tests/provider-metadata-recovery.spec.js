const {test,expect}=require('@playwright/test');
const ids=['qwen','kimi-k31','glm53-flash','glm53-free'];
async function open(page,mode='success'){
 await page.addInitScript(({ids,mode})=>{
  const original=fetch.bind(window);
  localStorage.setItem('nexus_provider','kimi-k31');
  let queue=Array.isArray(mode)?mode.slice():mode==='success'?['success']:[mode,mode];let calls=0;let pending;
  window.fetch=(url,...args)=>{
   if(!String(url).endsWith('/providers'))return original(url,...args);
   calls++;const outcome=queue.shift()||'success';
   if(outcome==='network')return Promise.reject(new TypeError('Failed to fetch'));
   if(outcome==='defer')return new Promise(resolve=>pending=()=>resolve(new Response(JSON.stringify({providers:ids.map(id=>({id,configured:false}))}))));
   if(typeof outcome==='number')return Promise.resolve(new Response('{}',{status:outcome}));
   if(outcome==='malformed')return Promise.resolve(new Response('{}'));
   if(outcome==='retry-after')return Promise.resolve(new Response('{}',{status:503,headers:{'Retry-After':'10'}}));
   if(outcome==='partial')return Promise.resolve(new Response(JSON.stringify({providers:[{id:'qwen',configured:true},{id:'kimi-k31',configured:false},{id:'glm53-free',configured:true,key_valid:false}]})));
   return Promise.resolve(new Response(JSON.stringify({providers:ids.map(id=>({id,configured:true,experimental:id!=='qwen'}))})));
  };
  window.providerMock={count:()=>calls,set:(...values)=>{queue=values},release:()=>pending?.()};
 },{ids,mode});
 await page.route('https://**',r=>r.abort());
 await page.goto('/');
}
test('startup transient failure recovers once and restores saved desired provider',async({page})=>{
 await open(page,['network','success']);
 await expect.poll(()=>page.evaluate(()=>getSelectedProvider())).toBe('kimi-k31');
 expect(await page.evaluate(()=>providerMock.count())).toBe(2);
 await expect(page.locator('#providerCurrent')).toContainText('доступность не проверена');
});
test('persistent network outage explains unknown status and manual retry restores saved preference',async({page})=>{
 await open(page,'network');
 await expect.poll(()=>page.evaluate(()=>providerMock.count())).toBe(2);
 await page.locator('#providerTrigger').click();
 await expect(page.locator('#providerMetadataStatus')).toContainText('Не удалось');
 await expect(page.locator('[data-provider="kimi-k31"]')).toContainText('статус неизвестен');
 expect(await page.evaluate(()=>[getSelectedProvider(),settings.preferredProvider])).toEqual(['auto','kimi-k31']);
 await page.evaluate(()=>providerMock.set('success'));
 await page.locator('#providerMetadataRefresh').click();
 await expect.poll(()=>page.evaluate(()=>getSelectedProvider())).toBe('kimi-k31');
 expect(await page.evaluate(()=>providerMock.count())).toBe(3);
 await expect(page.locator('#providerMetadataStatus')).toBeHidden();
});
test('rate limit and malformed metadata fail closed without misleading key or health claims',async({page})=>{
 await open(page,429);
 await page.locator('#providerTrigger').click();
 await expect(page.locator('#providerMetadataStatus')).toContainText('Не удалось');
 expect(await page.evaluate(()=>providerMock.count())).toBe(1);
 await page.evaluate(()=>providerMock.set('malformed'));
 await page.locator('#providerMetadataRefresh').click();
 await expect.poll(()=>page.evaluate(()=>providerMock.count())).toBe(2);
 await expect(page.locator('#providerMetadataRefresh')).toBeEnabled();
 await expect(page.locator('[data-provider="kimi-k31"]')).toContainText('статус неизвестен');
 expect(await page.evaluate(()=>settings.preferredProvider)).toBe('kimi-k31');
});
test('stale deferred request cannot invalidate newer successful recovery',async({page})=>{
 await open(page);
 await expect.poll(()=>page.evaluate(()=>getSelectedProvider())).toBe('kimi-k31');
 await page.evaluate(()=>{providerMock.set('defer');window.oldLoad=loadProviders()});
 await expect.poll(()=>page.evaluate(()=>providerMock.count())).toBe(2);
 await page.evaluate(async()=>{providerMock.set('success');await loadProviders();providerMock.release();await oldLoad;});
 expect(await page.evaluate(()=>[getSelectedProvider(),settings.preferredProvider])).toEqual(['kimi-k31','kimi-k31']);
});

test('unresponsive fetch aborts at deadline and retries metadata once',async({page})=>{
 await open(page,['defer','success']);
 await expect.poll(()=>page.evaluate(()=>getSelectedProvider()),{timeout:10000}).toBe('kimi-k31');
 expect(await page.evaluate(()=>providerMock.count())).toBe(2);
});

test('Settings Models refresh is accessible and states metadata is not inference health',async({page})=>{
 await open(page,'network');
 await expect.poll(()=>page.evaluate(()=>providerMock.count())).toBe(2);
 await page.evaluate(()=>showView('settingsView'));
 await page.locator('[data-settings-tab="models"], [data-settings-target="models"], [data-settings-page="models"]').first().click();
 await expect(page.locator('#settingsProviderMetadataStatus')).toContainText('Не удалось');
 await page.evaluate(()=>providerMock.set('success'));
 await page.locator('#settingsProviderMetadataRefresh').click();
 await expect(page.locator('#settingsProviderMetadataStatus')).toContainText('не проверка ответа ИИ');
 expect(await page.evaluate(()=>getSelectedProvider())).toBe('kimi-k31');
});

test('explicit missing key, invalid key and absent metadata remain distinct; Retry-After suppresses automatic retry',async({page})=>{
 await open(page,['retry-after','partial']);
 await page.locator('#providerTrigger').click();
 await expect(page.locator('#providerMetadataStatus')).toContainText('Не удалось');
 expect(await page.evaluate(()=>providerMock.count())).toBe(1);
 await page.locator('#providerMetadataRefresh').click();
 await expect(page.locator('#providerMetadataStatus')).toContainText('не все сведения');
 await expect(page.locator('[data-provider="kimi-k31"]')).toContainText('нет ключа');
 await expect(page.locator('[data-provider="glm53-free"]')).toContainText('ключ недействителен');
 await expect(page.locator('[data-provider="glm53-flash"]')).toContainText('статус неизвестен');
 expect(await page.evaluate(()=>[getSelectedProvider(),settings.preferredProvider])).toEqual(['auto','kimi-k31']);
});
