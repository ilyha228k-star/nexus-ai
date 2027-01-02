const {test,expect}=require('@playwright/test');
const preview=page=>page.getByRole('button',{name:'Показать 2 кадра'});
const review=page=>page.locator('.cf-plan-review');
const canvases=page=>page.locator('.cf-plan-frame-gallery canvas');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9M6Z0AAAAASUVORK5CYII=','base64');

test.beforeEach(async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.evaluate(()=>{
  settings.motion='off';showView('animationsView');window.qa={plans:[],renders:[],tools:[],previewCalls:0,draws:0,created:[],urls:0,saves:0,codecs:0,variant:'ordinary'};
  const nativePreview=renderSirenaPlanMidpointFrames,nativeDraw=drawSirenaTwoSceneFrame,create=document.createElement.bind(document),timeout=window.setTimeout,url=URL.createObjectURL.bind(URL);
  window.renderSirenaPlanMidpointFrames=(...args)=>{qa.previewCalls++;qa.capture=true;return nativePreview(...args);};
  window.drawSirenaTwoSceneFrame=(...args)=>{qa.draws++;if(qa.failDraw)throw Error('fixture draw error');return nativeDraw(...args);};
  document.createElement=(...args)=>{const node=create(...args);if(qa.capture&&args[0]==='canvas')qa.created.push(node);return node;};
  URL.createObjectURL=blob=>{if(qa.capture)qa.urls++;return url(blob);};
  window.sirenaLargeFileSave=async()=>{qa.saves++;throw Error('unexpected storage');};
  window.ensureSirenaFFmpeg=async()=>{qa.codecs++;throw Error('unexpected codec');};
  window.setTimeout=(fn,delay,...args)=>{
   if(qa.holdSecond&&qa.draws===1&&delay===0&&!qa.pending){qa.pending=()=>fn(...args);return -1;}
   return timeout(fn,delay,...args);
  };
  window.requestSirenaChatApi=async r=>{
   const i=qa.plans.length+1;qa.plans.push({message:r.requestMessage,provider:r.requestOptions.provider});
   const three=r.requestMessage.includes('техника 3d');
   const scene=three?{objects:[{type:'box',color:'#aa7641',position:[1,1,0],scale:[1,2,1]}],environment:{terrain:false},camera:{fromPosition:[4,3,7],fromTarget:[0,1,0]}}:
    {background:i%2?'#213048':'#513924',layers:[
      {type:'rect',w:.48,h:.18,x:.5,y:.7,color:'#f0c05b',stroke:'#0e1e20',strokeWidth:9,radius:18,shadowColor:'#000000',shadowBlur:20,shadowOffsetY:11},
      {type:'circle',r:.12,fromX:.16,toX:.84,y:.35,color:i%2?'#a1e0d8':'#b1c5fa'},
      {type:'text',text:'Тест 42',fontSize:54,fontWeight:'700',x:.5,y:.18,color:'#ffffff'}
    ]};
   if(!three&&qa.variant==='svg')scene.layers.push({type:'svg',svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#ff0000"/></svg>',w:.2,h:.2,x:.3,y:.4});
   if(!three&&qa.variant==='font')scene.layers[2].fontFamily='Inter';
   scene.caption='Кадр '+i;
   return {reply:JSON.stringify({scenes:[scene],speech:'Короткая проверочная реплика.',continuity:'same palette'}),provider:'qwen'};
  };
  window.checkSirenaFinalVideo=async()=>true;
  const durations=new Map();
  window.handleMultiAiToolRequest=async(e,c)=>{
   const id='fixture-'+(qa.tools.length+1);qa.tools.push(e.name);const a=e.arguments;
   const duration=e.name==='video_render'?a.scenes[0].duration:a.inputs.reduce((n,key)=>n+durations.get(key),0);
   if(e.name==='video_render')qa.renders.push(structuredClone(a));durations.set(id,duration);
   const result={name:a.filename||a.output,blob:new Blob(['mock'],{type:'video/mp4'}),duration};
   if(await c.videoJob.accept(e,result,id,c.signal)){const el=create('video');el.className='sirena-generated-artifact-video';document.querySelector('#cfSessionOutput').append(el);}
   c.sendToolResult('',true,JSON.stringify({file_id:id}));
  };
 });
});
async function select(page,{style='2D Cartoon Animation',duration='15 секунд',quality='auto',reference=false,speech=false}={}){
 await page.locator('#cfOpenStyles').click();await page.locator('#cfStyleGrid button').filter({hasText:style}).click();
 await page.locator('#cfDuration').selectOption(duration);await page.locator('#cfQuality').selectOption(quality);
 await page.uncheck('#cfVoice');await page.fill('#cfPrompt','Тест обычной анимации: форма меняет положение.');
 if(reference)await page.locator('#cfReferences').setInputFiles({name:'reference.png',mimeType:'image/png',buffer:png});
 await page.check('#cfReviewPlan');if(speech)await page.check('#cfSuggestSpeech');
 await page.locator('#cfCreate').click();await expect(review(page)).toBeVisible();
}
const stats=page=>page.evaluate(()=>({plans:qa.plans.length,tools:qa.tools.slice(),preview:qa.previewCalls,draws:qa.draws,urls:qa.urls,saves:qa.saves,codecs:qa.codecs}));

test('320px explicit preview draws two real correctly scaled midpoint frames; no inference/video/storage and approved scenes unchanged',async({page})=>{
 await page.setViewportSize({width:320,height:740});await select(page);
 await expect(preview(page)).toBeVisible();await expect(canvases(page)).toHaveCount(0);
 expect(await stats(page)).toEqual({plans:2,tools:[],preview:0,draws:0,urls:0,saves:0,codecs:0});
 // Synthetic clicks cannot start work; the user must explicitly request it.
 await preview(page).evaluate(el=>el.click());await expect(canvases(page)).toHaveCount(0);
 await preview(page).click();await expect(canvases(page)).toHaveCount(2);
 expect(await stats(page)).toEqual({plans:2,tools:[],preview:1,draws:2,urls:0,saves:0,codecs:0});
 expect(await canvases(page).evaluateAll(nodes=>nodes.map(n=>[n.width,n.height]))).toEqual([[270,480],[270,480]]);
 expect(await page.evaluate(()=>qa.created.map(n=>[n.width,n.height]))).toEqual([[1,1],[270,480],[270,480]]);
 await expect(review(page)).toContainText('Сцена 1 · 4 сек внутри сцены');await expect(review(page)).toContainText('Сцена 2 · 3,5 сек внутри сцены');
 expect(await review(page).evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
 const actual=await canvases(page).evaluateAll(nodes=>nodes.map(n=>n.toDataURL()));expect(actual[0]).not.toBe(actual[1]);
 await expect(preview(page)).toBeDisabled();await page.getByRole('button',{name:'Рендерить этот план'}).click();
 await expect(page.locator('.sirena-generated-artifact-video')).toHaveCount(1);await expect(review(page)).toHaveCount(0);
 expect(await stats(page)).toEqual({plans:2,tools:['video_render','video_render','ffmpeg_process'],preview:1,draws:2,urls:0,saves:0,codecs:0});
 expect(await page.evaluate(()=>qa.created.map(n=>[n.width,n.height]))).toEqual([[1,1],[1,1],[1,1]]);
 // Independently sample the exact later render arguments using the original
 // primitives, at final resolution before downsizing. Fixed-pixel text, shadow
 // and strokes would disagree if preview drew directly at thumbnail size.
 const expected=await page.evaluate(()=>{
  qa.capture=false;
  return qa.renders.map(args=>{
   const n=normalizeSirenaVideoRenderArgs(args),group=groupSirenaVideoShots(n.scenes,n.fps)[0],scene=group.scenes[0];
   const t=Math.floor(group.frames/2)/n.fps,full=document.createElement('canvas');full.width=n.width;full.height=n.height;
   const ctx=full.getContext('2d',{alpha:false});drawSirenaSceneBackground(ctx,scene,n.width,n.height);
   for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,t/scene.duration,n.width,n.height,t);
   drawSirenaSceneCaptions(ctx,scene.captions,t,n.width,n.height);
   const thumb=document.createElement('canvas');thumb.width=270;thumb.height=480;thumb.getContext('2d',{alpha:false}).drawImage(full,0,0,270,480);
   const result=thumb.toDataURL();full.width=full.height=thumb.width=thumb.height=1;return result;
  });
 });
 expect(actual).toEqual(expected);
});

for(const [name,options,variant] of [
 ['30-second plan',{duration:'30 секунд'},'ordinary'],
 ['3D plan',{style:'3D Render Animation'},'ordinary'],
 ['reference',{reference:true},'ordinary'],
 ['speech',{speech:true},'ordinary'],
 ['SVG',{ },'svg'],
 ['custom font',{ },'font'],
 ['high quality',{quality:'hd30'},'ordinary']
])test('no frame action for '+name,async({page})=>{
 await page.evaluate(v=>qa.variant=v,variant);await select(page,options);
 await expect(preview(page)).toHaveCount(0);expect((await stats(page)).preview).toBe(0);
 await review(page).getByRole('button',{name:'Отменить'}).click();await expect(review(page)).toHaveCount(0);
 expect((await stats(page)).tools).toEqual([]);
});

for(const action of ['stop','view','account'])test('cancel active frame request on '+action+' releases partial raster and preserves review semantics',async({page})=>{
 await select(page);await page.evaluate(()=>qa.holdSecond=true);await preview(page).click();
 await page.waitForFunction(()=>typeof qa.pending==='function');await expect(page.getByRole('button',{name:'Рендерить этот план'})).toBeDisabled();
 if(action==='stop')await page.locator('#cfCreate').click();
 if(action==='view')await page.evaluate(()=>showView('settingsView'));
 if(action==='account')await page.evaluate(()=>document.dispatchEvent(new Event('sirena-account-changing')));
 await expect(review(page)).toHaveCount(0);await page.evaluate(()=>qa.pending());
 await expect.poll(()=>page.evaluate(()=>qa.created.map(n=>[n.width,n.height]))).toEqual([[1,1],[1,1]]);
 expect(await stats(page)).toEqual({plans:2,tools:[],preview:1,draws:1,urls:0,saves:0,codecs:0});
 if(action==='view')await page.evaluate(()=>showView('animationsView'));
 await expect(page.locator('#cfCreate')).toHaveAccessibleName('Отправить');
 await expect(page.locator('#cfPrompt')).toHaveValue(action==='account'?'':'Тест обычной анимации: форма меняет положение.');
});

test('failed preview does not replan or prevent approving the original validated plan',async({page})=>{
 await select(page);await page.evaluate(()=>qa.failDraw=true);await preview(page).click();
 await expect(review(page)).toContainText('Кадры недоступны. План не изменён');await expect(canvases(page)).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Рендерить этот план'})).toBeEnabled();
 expect(await page.evaluate(()=>qa.created.map(n=>[n.width,n.height]))).toEqual([[1,1]]);
 expect(await stats(page)).toEqual({plans:2,tools:[],preview:1,draws:1,urls:0,saves:0,codecs:0});
 await page.getByRole('button',{name:'Рендерить этот план'}).click();await expect(page.locator('.sirena-generated-artifact-video')).toHaveCount(1);
 expect((await stats(page)).plans).toBe(2);expect((await stats(page)).tools).toEqual(['video_render','video_render','ffmpeg_process']);
});
