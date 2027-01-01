const {test,expect}=require('@playwright/test');
test('Geo route user flow compiles distinct named places locally, loads data only when used and never calls provider',async({page})=>{
 // First local route can load a JS module and two lazy datasets; each fetch has a 15s bounded timeout.
 test.setTimeout(90_000);
 const geoRequests=[],aiRequests=[];
 await page.route('https://**',request=>{
  if(/\/chat(?:-stream)?(?:\?|$)|\/multi-chat(?:-stream)?(?:\?|$)/.test(request.request().url()))aiRequests.push(request.request().url());
  return request.abort();
 });
 page.on('request',request=>{if(/sirena-geo-map\.js|assets\/geo\//.test(request.url()))geoRequests.push(request.url());});
 await page.goto('/');
 expect(geoRequests).toEqual([]);
 await page.evaluate(()=>{
  window.__routeCalls=[];window.__plannerCalls=0;
  window.requestSirenaChatApi=async()=>{window.__plannerCalls++;throw Error("Unexpected model call")};
  window.checkSirenaFinalVideo=async()=>true; // codec/container gate is stubbed, not the scene planner
  window.reportSirenaFinalDiagnostics=async()=>{};
  window.sirenaLargeFileSave=async()=>({id:'test-local-route'});
  window.runSirenaVideoRender=async args=>{
   const scene=args.scenes[0],c=document.createElement('canvas');c.width=args.width;c.height=args.height;const ctx=c.getContext('2d');
   const render=t=>{drawSirenaSceneBackground(ctx,scene,c.width,c.height);for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,t,c.width,c.height,t*5);return c.toDataURL();};
   const first=render(0),last=render(.95);
   window.__routeCalls.push({text:scene.layers.filter(x=>x.type==='text').map(x=>x.text),duration:scene.duration,width:args.width,height:args.height,frameCount:args.frameCount,realPixelsChanged:first!==last,first:first.slice(-500),last:last.slice(-500)});
   return {name:args.filename,blob:new Blob(['test-only codec stub'],{type:'video/mp4'}),bytes:20,frames:args.frameCount,duration:scene.duration};
  };
  showView('animationsView');
 });
 expect(geoRequests).toEqual([]);
 await page.locator('#cfOpenStyles').click();
 await page.locator('#cfStyleGrid [data-style-index]').filter({hasText:'Geo Explainer'}).click();
 await expect(page.locator('#cfStatus')).toContainText('Маршрут: Кишинёв → Париж');
 await expect(page.locator('#cfPrompt')).toHaveValue('');
 expect(geoRequests).toEqual([]);
 await page.selectOption('#cfDuration','5 секунд');await page.uncheck('#cfVoice');
 await page.fill('#cfPrompt','Маршрут: Кишинёв → Париж');await page.click('#cfCreate');
 await expect(page.locator('#cfStatus')).toHaveText('Карта из локальных геоданных.',{timeout:35_000});
 await expect(page.locator('#cfSessionOutput')).toContainText('AI-провайдер не используется.');
 await expect(page.locator('#cfSessionOutput')).toContainText('1975 км');
 expect(await page.evaluate(()=>window.__plannerCalls)).toBe(0);
 expect(geoRequests.filter(x=>x.includes('110m'))).toHaveLength(1);
 expect(geoRequests.filter(x=>x.includes('50m'))).toHaveLength(0);
 await page.fill('#cfPrompt','Route: London → Paris');await page.click('#cfCreate');
 await expect(page.locator('#cfStatus')).toHaveText('Карта из локальных геоданных.',{timeout:35_000});
 await expect(page.locator('#cfSessionOutput')).toContainText('343 км');
 const result=await page.evaluate(()=>window.__routeCalls);
 expect(result).toHaveLength(2);
 expect(result[0].text).toContain('Кишинёв → Париж');expect(result[1].text).toContain('London → Paris');
 expect(result[0].realPixelsChanged&&result[1].realPixelsChanged).toBe(true);
 expect(result.every(r=>r.duration===5&&r.frameCount>0)).toBe(true);
 expect(geoRequests.filter(x=>x.includes('110m'))).toHaveLength(1);
 expect(geoRequests.filter(x=>x.includes('50m'))).toHaveLength(1);
 await page.fill('#cfPrompt','Route: Atlantis → Paris');await page.click('#cfCreate');
 await expect(page.locator('#cfStatus')).toContainText('не найден');
 expect(await page.evaluate(()=>window.__routeCalls.length)).toBe(2);
 expect(await page.evaluate(()=>window.__plannerCalls)).toBe(0);expect(aiRequests).toEqual([]);
 await page.fill('#cfPrompt','Объясни, почему бывают землетрясения');await page.click('#cfCreate');
 await expect.poll(()=>page.evaluate(()=>window.__plannerCalls)).toBeGreaterThan(0);
});
test('Geo opt-in only for an explicit 5 second route; malformed route stays local error and no other style hijacked',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const states=await page.evaluate(()=>{
   const route='Маршрут: Кишинёв → Париж';
   return [sirenaLocalGeoRouteRequested({style:'Geo Explainer',idea:route},5),
     sirenaLocalGeoRouteRequested({style:'Geo Explainer',idea:route},15),
     sirenaLocalGeoRouteRequested({style:'2D Cartoon Animation',idea:route},5),
     sirenaLocalGeoRouteRequested({style:'Geo Explainer',idea:'Нарисуй карту мира'},5),
     sirenaLocalGeoRouteRequested({style:'Geo Explainer',idea:'Маршрут: Кишинёв -> Париж'},5)];
 });
 expect(states).toEqual([true,false,false,false,true]);
});
