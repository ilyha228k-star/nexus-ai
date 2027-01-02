const {test,expect}=require('@playwright/test');
const fs=require('node:fs');const path=require('node:path');
const idea='Создай 2D мультфильм: пеликан едет на велосипеде, вращает колёса.';
const rig={type:'rig',rigId:'hero',x:.5,y:.5,fromX:.38,toX:.62,layers:[
 {type:'ellipse',x:0,y:0,rx:.12,ry:.07,color:'#ffffff'},
 {type:'circle',x:.1,y:-.075,r:.055,color:'#f7e9cc'},
 {type:'polygon',x:.16,y:-.068,w:.11,h:.035,points:[[0,0],[1,.45],[0,1]],color:'#f3a23a'},
 {type:'circle',x:.105,y:-.088,r:.009,color:'#222222'},
 {type:'ellipse',x:-.02,y:0,rx:.07,ry:.04,color:'#abb9c7'},
 {type:'circle',x:-.11,y:.13,r:.055,color:'#343f4a'},
 {type:'circle',x:.11,y:.13,r:.055,color:'#343f4a'},
 {type:'line',x1:-.11,y1:.13,x2:.11,y2:.13,stroke:'#e9b93f',lineWidth:.012}
]};
const trivial={background:'#95b8d9',layers:[{type:'rect',x:.5,y:.82,w:1,h:.36,color:'#9a9c8b'},{type:'circle',r:.1,x:.5,y:.5,color:'#e9bb24'},{type:'ellipse',rx:.14,ry:.06,x:.5,y:.64,color:'#f1c629'},{type:'circle',r:.01,x:.59,y:.47,color:'#999999'}]};
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});

test('actual pelican-like circle/ellipse/dot failure and frozen detailed hero cannot pass; abstract shape animation does',async({page})=>{
 const result=await page.evaluate(({rig,trivial})=>{
  const error=scene=>{try{checkSirenaCharacterQuality(scene,540,960,{motion:true});return null;}catch(e){return e.message;}};
  const frozen=structuredClone(rig);delete frozen.fromX;delete frozen.toX;
  const moving={duration:5,layers:[rig]};
  const occluded={...moving,layers:[rig,{type:'rect',x:.5,y:.5,w:1,h:1,color:'#444444'}]};
  return {dot:error({...trivial,duration:5}),frozen:error({duration:5,layers:[frozen]}),moving:error(moving),hidden:error(occluded),abstract:sirenaCharacterEvidence('Абстрактная геометрическая анимация логотипа')};
 },{rig,trivial});expect(result.dot).toContain('переиспользуемый герой');expect(result.frozen).toContain('движение не видно');expect(result.hidden).toContain('скрыт');expect(result.moving).toBeNull();expect(result.abstract).toBe(false);
});

test('artist survives director 502/empty reply; render only existing character on neutral background',async({page})=>{
 const r=await page.evaluate(async({idea,rig})=>{
  const out=document.createElement('section');document.body.appendChild(out);const status=document.createElement('div'),calls=[],renders=[];
  window.requestSirenaChatApi=async req=>{calls.push([req.requestOptions.provider,req.videoPlanRetry]);if(req.requestMessage.includes('ARTIST PASS'))return {reply:JSON.stringify({scenes:[{layers:[rig]}]})};throw Object.assign(Error('All providers failed — Nemotron 3.5 Lightning · NVIDIA: JSON-план сцен не удалось разобрать.; OpenRouter: returned an empty response'),{status:502});};
  window.checkSirenaFinalVideo=async()=>true;
  window.handleMultiAiToolRequest=async(event,ctx)=>{const args=event.arguments;renders.push(args);const result={name:args.filename,blob:new Blob(['test'],{type:'video/mp4'}),duration:5};if(await ctx.videoJob.accept(event,result,'vid',ctx.signal)){const node=document.createElement('video');node.className='sirena-generated-artifact-video';out.appendChild(node);}ctx.sendToolResult('',true,JSON.stringify({file_id:'vid'}));};
  const job=createSirenaVideoJob({idea,style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:true,narrationId:'attached',narrationDuration:2,captions:true},out,status,new AbortController().signal);
  await job.run({attachmentData:[]});return {calls,renders:renders.map(x=>({filename:x.filename,scene:x.scenes[0]})),draft:job.characterDraft,final:job.final?.name,completion:job.completionMessage,text:out.textContent};
 },{idea,rig});expect(r.calls).toEqual([['groq',false],['auto',false],['auto',true]]);expect(r.renders).toHaveLength(1);expect(r.renders[0].filename).toBe('sirena_character_draft.mp4');expect(r.renders[0].scene.background).toBe('#8d98a7');expect(r.renders[0].scene.layers).toEqual([rig]);expect(r.renders[0].scene.captions).toEqual([]);expect(r.draft).toBe(true);expect(r.final).toBe('sirena_character_draft.mp4');expect(r.completion).toContain('без готовой сцены и сюжета');expect(r.text).toContain('Прикреплённая озвучка не наложена');
});

test('without valid artist, two failed plans get one compact alternate request, accepted only if quality passes',async({page})=>{
 const r=await page.evaluate(async({idea,rig,trivial})=>{
  const out=document.createElement('section');document.body.appendChild(out);const calls=[],renders=[];
  window.requestSirenaChatApi=async req=>{calls.push([req.requestOptions.provider,req.videoPlanRetry,req.requestMessage.includes('RESCUE PLAN')]);if(req.requestMessage.includes('RESCUE PLAN'))return {reply:JSON.stringify({scenes:[{layers:[rig]}]})};return {reply:JSON.stringify({scenes:[trivial]})};};
  window.checkSirenaFinalVideo=async()=>true;
  window.handleMultiAiToolRequest=async(event,ctx)=>{renders.push(event.arguments);if(await ctx.videoJob.accept(event,{name:event.arguments.filename,blob:new Blob(['x'],{type:'video/mp4'}),duration:5},'id',ctx.signal)){const node=document.createElement('video');node.className='sirena-generated-artifact-video';out.appendChild(node);}ctx.sendToolResult('',true,JSON.stringify({file_id:'id'}));};
  const job=createSirenaVideoJob({idea,style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),new AbortController().signal);await job.run({attachmentData:[]});
  return {calls,rendered:renders[0].scenes[0].layers[0].rigId,draft:job.salvageDraft,completion:job.completionMessage,file:job.final.name};
 },{idea,rig,trivial});expect(r.calls).toEqual([['groq',false,false],['auto',false,false],['auto',true,false],['groq',false,true]]);expect(r.rendered).toBe('hero');expect(r.draft).toBe(true);expect(r.completion).toContain('Упрощённый видеочерновик');expect(r.file).toBe('sirena_compact_draft.mp4');
});

test('trivial plan on every route, missing setup and rate limit without cast all stop with no MP4; Stop aborts rescue',async({page})=>{
 const r=await page.evaluate(async({idea,trivial,rig})=>{
  const run=async kind=>{const out=document.createElement('section');document.body.appendChild(out);const cancel=new AbortController(),calls=[];let renders=0;
   window.requestSirenaChatApi=async req=>{calls.push(req.requestOptions.provider);if(kind==='limited'&&calls.length===2)throw Object.assign(Error('rate limited'),{status:429});if(kind==='setup'&&calls.length===1)throw Object.assign(Error('Нет совместимой модели для плана сцен.'),{status:500});if(kind==='auth'&&calls.length===2)throw Object.assign(Error('Unauthorized'),{status:401});if(kind==='stop'&&req.requestMessage.includes('RESCUE PLAN')){cancel.abort();return {reply:JSON.stringify({scenes:[{layers:[rig]}]})};}return {reply:JSON.stringify({scenes:[trivial]})};};
   window.handleMultiAiToolRequest=async()=>{renders++;throw Error('unexpected render');};const job=createSirenaVideoJob({idea,style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),cancel.signal);const error=await job.run({attachmentData:[]}).catch(e=>e.name==='AbortError'?e.name:e.message);out.remove();return {calls,renders,error};};
  return {bad:await run('bad'),limited:await run('limited'),setup:await run('setup'),auth:await run('auth'),stop:await run('stop')};
 },{idea,trivial,rig});expect(r.bad.calls).toHaveLength(4);expect(r.bad.error).toContain('переиспользуемый герой');expect(r.limited.calls).toHaveLength(2);expect(r.limited.error).toContain('Лимит провайдера');expect(r.setup.calls).toHaveLength(1);expect(r.auth.calls).toHaveLength(2);expect(r.stop.calls).toHaveLength(4);expect(r.stop.error).toBe('AbortError');for(const x of Object.values(r))expect(x.renders).toBe(0);
});

test('429 after validated artist renders draft locally without extra provider calls',async({page})=>{
 const r=await page.evaluate(async({idea,rig})=>{
  const out=document.createElement('section');document.body.appendChild(out);let calls=0,rendered=0;window.requestSirenaChatApi=async()=>{if(++calls===1)return {reply:JSON.stringify({scenes:[{layers:[rig]}]})};throw Object.assign(Error('rate limited'),{status:429});};window.checkSirenaFinalVideo=async()=>true;
  window.handleMultiAiToolRequest=async(event,ctx)=>{rendered++;if(await ctx.videoJob.accept(event,{name:event.arguments.filename,blob:new Blob(['x'],{type:'video/mp4'}),duration:5},'id',ctx.signal)){const node=document.createElement('video');node.className='sirena-generated-artifact-video';out.appendChild(node);}ctx.sendToolResult('',true,JSON.stringify({file_id:'id'}));};
  const job=createSirenaVideoJob({idea,style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),new AbortController().signal);await job.run({attachmentData:[]});return {calls,rendered,draft:job.characterDraft,text:out.textContent};
 },{idea,rig});expect(r.calls).toBe(2);expect(r.rendered).toBe(1);expect(r.draft).toBe(true);expect(r.text).toContain('Лимит провайдера');
});

test('actual composer labels the five second character-only MP4 artifact as draft',async({page})=>{
 const bytes=fs.readFileSync(path.join(__dirname,'fixtures','video-character-draft-5s.mp4')).toString('base64');
 await page.evaluate(({rig,bytes})=>{
  const blob=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'video/mp4'});window.qaCalls=0;window.qaRenders=0;
  window.requestSirenaChatApi=async()=>{if(++window.qaCalls===1)return {reply:JSON.stringify({scenes:[{layers:[rig]}]})};throw Object.assign(Error('All providers failed. Nemotron invalid JSON; OpenRouter returned an empty response'),{status:502});};
  // Preserve the real media bridge, file storage, MP4 validation and composer.
  // A known real 5s square H.264 fixture isolates codec work from this test.
  window.runSirenaVideoRender=async args=>{window.qaRenders++;return {name:args.filename,blob,bytes:blob.size,duration:args.scenes[0].duration,frames:args.scenes[0].duration*args.fps};};showView('animationsView');
 },{rig,bytes});
 await page.selectOption('#cfDuration','5 секунд');await page.selectOption('#cfFormat','1:1');await page.uncheck('#cfVoice');await page.uncheck('#cfCaptions');await page.fill('#cfPrompt','пеликан едет на велосипеде');await page.click('#cfCreate');
 await expect(page.locator('#cfStatus')).toContainText('Черновик персонажа: 5 сек, без готовой сцены и сюжета.');
 await expect(page.locator('#cfSessionOutput .sirena-generated-artifact-title')).toHaveText('Черновик персонажа');
 await expect(page.locator('#cfSessionOutput .sirena-generated-artifact-video')).toHaveCount(1);
 await expect(page.locator('#cfSessionOutput')).toContainText('sirena_character_draft.mp4');
 await expect(page.locator('#cfCreate')).toHaveAccessibleName('Отправить');
 expect(await page.evaluate(()=>[qaCalls,qaRenders])).toEqual([3,1]);
});
