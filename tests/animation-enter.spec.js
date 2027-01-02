const {test,expect}=require('@playwright/test');
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9M6Z0AAAAASUVORK5CYII=','base64');

test('Animations preserves mobile IME composition, Shift+Enter and Enter preference, while explicit Send works',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 // No external traffic or real model call; exercise the actual app listeners.
 const outboundPosts=[];
 page.on('request',request=>{if(request.method()==='POST')outboundPosts.push(request.url());});
 await page.route('https://**',route=>route.abort());
 await page.goto('/');
 await page.evaluate(()=>{
   settings.motion='off';settings.enterToSend=true;
   window.animationJobs=[];
   window.createSirenaVideoJob=(options,output,status,signal)=>{
     const job={options,signal,runs:0};window.animationJobs.push(job);
     return {run:()=>{job.runs++;return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));}};
   };
 });
 await page.locator('#menuBtn').click();
 await page.locator('[data-view="animationsView"]').click();
 const prompt=page.locator('#cfPrompt'),refs=page.locator('#cfRefPreview .cf-ref-item'),send=page.locator('#cfCreate');
 await prompt.fill('Мой черновик');
 await page.locator('#cfReferences').setInputFiles({name:'ref.png',mimeType:'image/png',buffer:tinyPng});
 await expect(refs).toHaveCount(1);
 const keydown=async init=>prompt.evaluate((el,init)=>{
   const event=new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true,...init});
   // Chromium supports construction of legacy keyCode in this test; verify
   // actual event fields so a browser silently ignoring the init cannot pass.
   return {dispatched:el.dispatchEvent(event),prevented:event.defaultPrevented,composing:event.isComposing,keyCode:event.keyCode};
 },init);
 const assertRetained=async value=>{
   await expect(prompt).toHaveValue(value);await expect(refs).toHaveCount(1);
   await expect(send).toHaveAccessibleName('Отправить');
   await expect(page.locator('#cfSessionOutput')).toBeHidden();
   expect(await page.evaluate(()=>animationJobs.length)).toBe(0);
   expect(outboundPosts).toEqual([]);
 };
 // Dispatch actual browser keyboard events, not an extracted handler.
 expect(await keydown({isComposing:true})).toMatchObject({dispatched:true,prevented:false,composing:true});
 await assertRetained('Мой черновик');
 expect(await keydown({keyCode:229})).toMatchObject({dispatched:true,prevented:false,keyCode:229});
 await assertRetained('Мой черновик');
 await prompt.press('End');await prompt.press('Shift+Enter');
 await assertRetained('Мой черновик\n');
 await page.evaluate(()=>settings.enterToSend=false);
 await prompt.press('Enter');
 await assertRetained('Мой черновик\n\n');
 await send.click(); // preference disables keyboard send only
 await expect.poll(()=>page.evaluate(()=>animationJobs.length)).toBe(1);
 await expect(send).toHaveAccessibleName('Остановить');
 await expect(prompt).toHaveValue('');await expect(refs).toHaveCount(0);
 expect(await page.evaluate(()=>animationJobs[0].options.references)).toEqual(['ref.png']);
 // A composition/normal Enter while active must never trigger Stop or a second run.
 await prompt.fill('Следующий черновик');
 await keydown({isComposing:true});await prompt.press('Enter');
 expect(await page.evaluate(()=>animationJobs[0].signal.aborted)).toBe(false);
 expect(await page.evaluate(()=>animationJobs.length)).toBe(1);
 await send.click();await expect(page.locator('#cfStatus')).toHaveText('Остановлено');
 // Restore ordinary Enter preference and prove exactly one keyboard launch.
 await page.evaluate(()=>settings.enterToSend=true);
 expect(await keydown({})).toMatchObject({dispatched:false,prevented:true});
 await expect.poll(()=>page.evaluate(()=>animationJobs.length)).toBe(2);
 expect(await page.evaluate(()=>animationJobs.map(job=>[job.options.idea,job.runs]))).toEqual([['Мой черновик',1],['Следующий черновик',1]]);
 await send.click();await expect(page.locator('#cfStatus')).toHaveText('Остановлено');
 expect(outboundPosts).toEqual([]);
});
