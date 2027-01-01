const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const fixture=fs.readFileSync(path.join(__dirname,'fixtures/video-30s.mp4')).toString('base64');
const capture=(page,name)=>process.env.SIRENA_UI_QA_DIR?page.screenshot({path:path.join(process.env.SIRENA_UI_QA_DIR,name)}):Promise.resolve();
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9M6Z0AAAAASUVORK5CYII=','base64');

test.beforeEach(async({page})=>{
 await page.route('https://**',route=>route.abort());
 await page.route('**/chat-stream',route=>route.fulfill({contentType:'text/event-stream',body:'data: {"t":"Обычный ответ"}\n\n'}));
 await page.goto('/');
 await page.evaluate(({fixture})=>{
   settings.motion='off';
   // Simulate only the existing 30-minute temporary process-link expiry;
   // real fixture-backed video and planner paths otherwise remain unchanged.
   window.expireProcessLinks=[];
   const nativeTimeout=window.setTimeout;
   window.setTimeout=(fn,delay,...args)=>delay===30*60*1000&&typeof fn==='function'
      ?(expireProcessLinks.push(()=>fn(...args)),-1):nativeTimeout(fn,delay,...args);
   window.plans=[];window.autoPlan=false;
   window.makePlan=count=>({reply:JSON.stringify({scenes:Array.from({length:count},()=>({background:'#284557',layers:[{type:'circle',r:.1,fromX:.2,toX:.8}],caption:'Shot caption'})),continuity:'palette'})});
   const originalApi=requestSirenaChatApi;
   window.requestSirenaChatApi=request=>{
      if(!request.videoPlan)return originalApi(request);
      const item={...request};plans.push(item);
      if(window.autoPlan)return Promise.resolve(makePlan(request.videoSceneCount));
      return new Promise(resolve=>{item.resolve=resolve});
   };
   window.ensureSirenaPythonWorker=async()=>true;
   const blob=new Blob([Uint8Array.from(atob(fixture),c=>c.charCodeAt(0))],{type:'video/mp4'});
   window.runSirenaVideoRender=async args=>({name:args.filename,blob,bytes:blob.size,duration:args.scenes[0].duration,frames:args.scenes[0].duration*args.fps});
   window.runSirenaFFmpegForAgent=async()=>({name:'final.mp4',blob,bytes:blob.size,operation:'concat'});
 },{fixture});
});
async function nav(page,view){
 if((page.viewportSize()?.width||1280)<=700)await page.locator('#menuBtn').click();
 await page.locator('[data-view="'+view+'"]').click();
 await expect(page.locator('#'+view)).toBeVisible();
}
async function launch(page,idea){
 await page.locator('#cfPrompt').fill(idea);
 await page.locator('#cfCreate').click();
 await expect(page.locator('#cfCreate')).toHaveAccessibleName('Остановить');
}
async function selectOptions(page){
 await page.selectOption('#cfFormat','1:1');
 await page.selectOption('#cfDuration','30 секунд');
 await page.selectOption('#cfQuality','auto');
 await page.uncheck('#cfVoice');await page.uncheck('#cfCaptions');
}
test('separate Animations creates a new session and can reopen a previous finished result',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.locator('#prompt').fill('Мой обычный черновик');
 await nav(page,'animationsView');
 await selectOptions(page);
 await launch(page,'Первое видео');
 await page.waitForFunction(()=>plans[0]?.resolve);
 await page.evaluate(()=>{window.autoPlan=true;plans[0].resolve(makePlan(plans[0].videoSceneCount));});
 await expect(page.locator('#cfSessionOutput video')).toHaveCount(1,{timeout:30000});
 await expect(page.locator('#cfStatus')).toContainText('Задача завершена',{timeout:30000});
 await expect(page.locator('#cfSessionOutput .sirena-generated-artifact-download')).toBeVisible();
 await expect(page.locator('#cfSessionOutput .sirena-generated-artifact-name')).not.toContainText('File ID');
 await expect(page.getByRole('button',{name:'Новая анимация'})).toBeInViewport();
 await expect(page.getByRole('button',{name:'Недавние анимации'})).toBeInViewport();
 expect(await page.evaluate(()=>{
  const head=document.querySelector('#animationsView .anim-chat-head').getBoundingClientRect();
  const title=document.querySelector('#cfSessionOutput .sirena-generated-artifact-title').getBoundingClientRect();
  return title.top>=head.bottom-2;
 })).toBe(true);
 expect(await page.evaluate(()=>expireProcessLinks.length)).toBeGreaterThan(0);
 await page.evaluate(()=>expireProcessLinks.forEach(expire=>expire()));
 await capture(page,'after-result-390.png');
 // Editing next-run settings must not overwrite the previous run's outcome.
 await page.selectOption('#cfQuality','hd30');
 // Existing app has no explicit animation-new action and overwrites prior result
 // on new generation. New behavior requires distinct, bounded tab-local history.
 await expect(page.getByRole('button',{name:'Новая анимация'})).toBeVisible();
 await page.getByRole('button',{name:'Новая анимация'}).click();
 await expect(page.locator('#cfSessionOutput')).toBeHidden();
 await expect(page.locator('#cfPrompt')).toHaveValue('');
 await expect(page.locator('#chat')).toBeEmpty();
 await expect(page.locator('#prompt')).toHaveValue('Мой обычный черновик');
 await page.getByRole('button',{name:'Недавние анимации'}).click();
 const recent=page.getByRole('button',{name:/Первое видео/});
 await expect(recent).toContainText('Задача завершена');
 await recent.click();
 await expect(page.locator('#cfStatus')).toContainText('Задача завершена');
 await expect(page.locator('#cfSessionOutput video')).toHaveCount(1);
 const download=page.locator('#cfSessionOutput .sirena-generated-artifact-download');
 await expect(download).toHaveAttribute('href',/^blob:/);
 expect(await download.evaluate(async a=>(await fetch(a.href)).ok)).toBe(true);
 const fileEvent=page.waitForEvent('download');
 await download.click();
 expect((await fileEvent).suggestedFilename()).toMatch(/\.mp4$/);
 await capture(page,'after-reopened-390.png');
 await nav(page,'chatView');await expect(page.locator('#prompt')).toHaveValue('Мой обычный черновик');
 await nav(page,'animationsView');
 await expect(page.locator('#cfSessionOutput video')).toHaveCount(1);
});
for(const width of [320,390,1280])test(`Animation controls remain within viewport, separate main draft and Stop (${width})`,async({page})=>{
 await page.setViewportSize({width,height:width===320?568:844});
 await page.locator('#prompt').fill('Не отправлять в анимацию');
 await nav(page,'animationsView');
 await page.locator('#cfOpenStyles').click();
 const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 await page.locator('#cfSearch').fill('cartoon');
 await page.locator('#cfStyleGrid [data-style-index]').click();
 await expect(page.locator('#cfSelectedText')).toContainText('2D Cartoon Animation');
 await page.selectOption('#cfQuality','hd30');
 await page.selectOption('#cfDuration','5 секунд');
 await page.locator('#cfReferences').setInputFiles({name:'reference-long-name-'.repeat(6)+'.png',mimeType:'image/png',buffer:tinyPng});
 await expect(page.locator('#cfRefPreview .cf-ref-item')).toHaveCount(1);
 expect(await page.evaluate(()=>{
   const root=document.querySelector('#animationsView'), comp=root.querySelector('.anim-composer-tools'),r=comp.getBoundingClientRect();
   return document.documentElement.scrollWidth<=innerWidth+1&&root.scrollWidth<=root.clientWidth+1&&[...comp.querySelectorAll('button,select,label')].every(n=>{const q=n.getBoundingClientRect();return q.width>0&&q.left>=r.left-1&&q.right<=r.right+1;});
 })).toBe(true);
 await capture(page,`after-controls-${width}.png`);
 await launch(page,'Идея только Animations');
 await page.waitForFunction(()=>plans[0]?.resolve);
 await page.locator('#cfCreate').click();
 await expect(page.locator('#cfStatus')).toHaveText('Остановлено');
 expect(await page.evaluate(()=>plans[0].signal.aborted)).toBe(true);
 await nav(page,'chatView');await expect(page.locator('#prompt')).toHaveValue('Не отправлять в анимацию');
 await expect(page.locator('#chat')).toBeEmpty();
});

test('tab-local run history retains five only; switching and account changes revoke old artifact URLs',async({page})=>{
 await page.setViewportSize({width:1280,height:844});
 await nav(page,'animationsView');
 // For the history-specific limit test use a mocked local renderer. The
 // previous test exercises the real video-job path with a decodable MP4.
 await page.evaluate(({fixture})=>{
   const blob=new Blob([Uint8Array.from(atob(fixture),c=>c.charCodeAt(0))],{type:'video/mp4'});
   window.historyUrls=[];
   window.createSirenaVideoJob=(options,output)=>({
     run: async()=>{const url=URL.createObjectURL(blob);historyUrls.push(url);
       const vid=document.createElement('video');vid.src=url;vid.preload='metadata';
       const link=document.createElement('a');link.href=url;link.download='demo.mp4';link.textContent='Download';
       output.append(vid,link);
     },
     completionMessage:'Готово'
   });
 },{fixture});
 for(let i=0;i<6;i++){
   await page.locator('#cfPrompt').fill('Запуск '+i);
   await page.locator('#cfCreate').click();await expect(page.locator('#cfStatus')).toHaveText('Готово');
 }
 await page.getByRole('button',{name:'Недавние анимации'}).click();
 await expect(page.locator('#cfRecentRuns .cf-recent-run')).toHaveCount(5);
 await expect(page.locator('#cfRecentRuns')).not.toContainText('Запуск 0');
 await page.getByRole('button',{name:/Запуск 1/}).click();
 await expect(page.locator('#cfSessionOutput')).toContainText('Запуск 1');
 expect(await page.evaluate(async()=>{const result=[];for(const url of historyUrls){try{result.push((await fetch(url)).ok)}catch{result.push(false)}}return result})).toEqual([false,true,true,true,true,true]);
 // Ordinary chat/history never receives an animation title or generated video.
 await expect(page.locator('#chat')).toBeEmpty();
 await expect(page.locator('#chatHistory')).not.toContainText('Запуск');
 await page.evaluate(()=>document.dispatchEvent(new Event('sirena-account-changing')));
 await expect(page.locator('#cfSessionOutput')).toBeHidden();
 await page.getByRole('button',{name:'Недавние анимации'}).click();
 await expect(page.locator('#cfRecentRuns .cf-recent-run')).toHaveCount(0);
 expect(await page.evaluate(async()=>{for(const url of historyUrls){try{await fetch(url);return false}catch{}}return true})).toBe(true);
});
