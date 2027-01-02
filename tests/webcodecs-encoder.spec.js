const {test,expect}=require('@playwright/test');
test('native encoder stays unsupported on unavailable devices, HQ or 3D and uses no network for capability check',async({page})=>{
  await page.route('https://**',r=>r.abort());await page.goto('/');
  const r=await page.evaluate(async()=>{
    const original=window.VideoEncoder;const groups=[{mode:'2d'}],normal={width:540,height:960,fps:20,frameCount:100,highQuality:false};
    try{
      window.VideoEncoder=undefined;
      const no=await sirenaNativePrepare(normal,groups);
      window.VideoEncoder=original;
      return {no:no===null,hq:sirenaNativeEligible({...normal,highQuality:true},groups),three:sirenaNativeEligible(normal,[{mode:'3d'}]),odd:sirenaNativeEligible({...normal,width:541},groups),tooMany:sirenaNativeEligible({...normal,frameCount:193},groups)};
    }finally{window.VideoEncoder=original}
  });
  expect(r).toEqual({no:true,hq:false,three:false,odd:false,tooMany:false});
});
test('explicit local animation route generates actual silent H264 MP4 without FFmpeg CDN when native encoding is supported',async({page})=>{
  test.setTimeout(240_000);const provider=[],remote=[],failures=[];
  await page.route('https://**',r=>{const u=r.request().url();if(/\/(chat|multi-chat)(-stream)?(\?|$)/.test(u))provider.push(u);if(/ffmpeg/.test(u))remote.push(u);return r.abort();});
  await page.setViewportSize({width:390,height:844});page.on('pageerror',e=>failures.push(e.message));await page.goto('/');
  const usable=await page.evaluate(async()=>!!await sirenaNativePrepare({width:540,height:960,fps:20,frameCount:100,highQuality:false},[{mode:'2d'}]));
  test.skip(!usable,'Browser does not support AVC WebCodecs; fallback is covered separately.');
  await page.evaluate(()=>{window.__observedEncoder=null;const original=runSirenaVideoRender;window.runSirenaVideoRender=async(...args)=>{const result=await original(...args);window.__observedEncoder={encoder:result.encoder,frames:result.frames,bytes:result.bytes,duration:result.duration};return result;};});
  await page.locator('#menuBtn').click();await page.locator('[data-view="animationsView"]').click();
  await page.locator('#cfOpenStyles').click();await page.locator('#cfStyleGrid [data-style-index]').filter({hasText:'Geo Explainer'}).click();
  await page.selectOption('#cfDuration','5 секунд');await page.uncheck('#cfVoice');await page.uncheck('#cfCaptions');await page.fill('#cfPrompt','Маршрут: Кишинёв → Париж');await page.click('#cfCreate');
  await expect(page.locator('#cfStatus')).toHaveText('Карта из локальных геоданных.',{timeout:180_000});
  const r=await page.evaluate(()=>window.__observedEncoder);
  expect(r).toMatchObject({encoder:'webcodecs',frames:100,duration:5});expect(r.bytes).toBeGreaterThan(1000);
  const local=page.locator('#cfSessionOutput video').last();await expect(local).toBeVisible();
  const meta=await local.evaluate(v=>new Promise((resolve,reject)=>{const read=()=>resolve({duration:v.duration,width:v.videoWidth,height:v.videoHeight});if(v.readyState>=1)read();else{v.addEventListener('loadedmetadata',read,{once:true});v.addEventListener('error',reject,{once:true});}}));
  expect(meta).toEqual({duration:5,width:540,height:960});
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#cfSessionOutput a[download]').last().click()]);expect(download.suggestedFilename()).toBe('sirena.mp4');
  const file=await download.path();const bytes=require('fs').readFileSync(file);expect(bytes.toString('ascii',4,8)).toBe('ftyp');
  expect(provider).toEqual([]);expect(remote).toEqual([]);expect(failures).toEqual([]);
});

test('native capability and worker waits settle immediately on Stop without waiting for a hanging operation',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const r=await page.evaluate(async()=>{const ac=new AbortController();const started=performance.now(),pending=sirenaNativeWait(new Promise(()=>{}),ac.signal,12000);ac.abort(new DOMException('User Stop','AbortError'));let name;try{await pending}catch(e){name=e.name};return {name,elapsed:performance.now()-started};});
 expect(r.name).toBe('AbortError');expect(r.elapsed).toBeLessThan(1000);
});
test('native Stop closes the video sample/bitmap and confirms encoder cancellation before another render',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const r=await page.evaluate(async()=>{
  const realRender=window.renderSirenaTwoSceneFrames, realBitmap=window.createImageBitmap, ac=new AbortController();
  let sampleClosed=0,bitmapClosed=0,canceled=0,addStarted=0;
  class Target{on(){return ()=>{}}}
  class Output{state='pending';addVideoTrack(){}async start(){this.state='started'}async cancel(){canceled++;this.state='canceled'}}
  class Source{add(){addStarted++;setTimeout(()=>ac.abort(new DOMException('User stop','AbortError')),10);return new Promise(()=>{});}}
  class Sample{close(){sampleClosed++;}}
  let name='';
  window.createImageBitmap=async()=>({close(){bitmapClosed++;}});
  window.renderSirenaTwoSceneFrames=async(_s,_w,_h,_f,onFrame)=>onFrame(0,new Blob(['test']));
  try{await runSirenaNativeVideoRender({width:2,height:2,fps:1,frameCount:1,filename:'test.mp4'},[{mode:'2d',scenes:[]}],{lib:{BufferTarget:Target,Output,Mp4OutputFormat:class{},VideoSampleSource:Source,VideoSample:Sample},bitrate:1000000},null,ac.signal);}catch(e){name=e.name}
  finally{window.renderSirenaTwoSceneFrames=realRender;window.createImageBitmap=realBitmap}
  return {name,sampleClosed,bitmapClosed,canceled,addStarted,needsReload:sirenaNativeNeedsReload};
 });
 expect(r).toEqual({name:'AbortError',sampleClosed:1,bitmapClosed:1,canceled:1,addStarted:1,needsReload:false});
});
test('native codec is never mixed with ordinary, partial, draft, high-quality or multi-shot jobs',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const flags=await page.evaluate(async()=>{const original=window.runSirenaVideoRender,flags=[];
 window.runSirenaVideoRender=async(_a,_p,_s,runtime)=>{flags.push(runtime.preferNative);throw Error('test-only renderer interception');};
 const context={payload:{},feed:document.createElement('div'),state:document.createElement('div'),addEvent:()=>{},addArtifact:()=>{},sendToolResult:()=>{},signal:new AbortController().signal,gateId:'native-scope-test'};
 const complete={preferNative:true},args={filename:'sirena.mp4',quality:'auto',scenes:[{duration:5,layers:[{type:'circle',r:.1}]}]};
 const variants=[
  [undefined,args],[{preferNative:false},args],[{preferNative:true,partial:true},args],
  [{preferNative:true,templateDraft:true},args],[{preferNative:true,reviewState:"unavailable"},args],
  [complete,{...args,filename:'segment_1.mp4'}],[complete,{...args,quality:'fullhd30'}],
  [complete,{...args,scenes:[...args.scenes,...args.scenes]}],
  [complete,{...args,scenes:[{...args.scenes[0],objects:[{type:'box'}]}]}],
  [complete,args],[{geoRoute:true,preferNative:true},args]
 ];
 try{for(const [videoJob,arguments_] of variants)await handleMultiAiMediaTool({type:'tool_request',name:'video_render',arguments:arguments_,agent:'test'},{...context,videoJob});}finally{window.runSirenaVideoRender=original;}
 return flags;});expect(flags).toEqual([false,false,false,false,false,false,false,false,false,true,true]);
});
test('standalone plan eligibility requires complete exact duration, silent Auto and validated non-draft flags',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const r=await page.evaluate(()=>{
  const scene={duration:5,layers:[{type:"circle",r:.1}]},base={voice:false,narrationId:null};
  const check=(o=base,s=5,p=[5],q="auto",scenes=[scene],job={recoveredScenes:[]},visualDraft=false)=>sirenaNativeStandalonePlanEligible(o,s,p,q,scenes,job,visualDraft);
  return {ok:check(),voice:check({...base,voice:true}),audio:check({...base,narrationId:"audio"}),unspecified:check({}),
    long:check(base,15,[8,7]),mismatch:check(base,5,[5],"auto",[{...scene,duration:4}]),
    hq:check(base,5,[5],"hd30"),draft:check(base,5,[5],"auto",[scene],{salvageDraft:true}),
    template:check(base,5,[5],"auto",[scene],{templateDraft:true}),
    character:check(base,5,[5],"auto",[scene],{characterDraft:true}),
    recovered:check(base,5,[5],"auto",[scene],{recoveredScenes:[1]}),
    unreviewed:check(base,5,[5],"auto",[scene],{reviewState:"unavailable"}),
    visualDraft:check(base,5,[5],"auto",[scene],{},true),
    max:check(base,8,[8],"auto",[{...scene,duration:8}]),three:check(base,5,[5],"auto",[{...scene,objects:[{type:"box"}]}]),
    multi:check(base,5,[5],"auto",[scene,scene]),short:check(base,1,[1],"auto",[{...scene,duration:1}])};
 });
 expect(r.ok).toBe(true);expect(r.max).toBe(true);expect(Object.entries(r).filter(([key])=>key!=="ok"&&key!=="max").every(([,value])=>!value)).toBe(true);
});
test('unsupported AVC capability uses the existing FFmpeg renderer rather than native or extra planning',async({page})=>{
 await page.route('https://**',r=>r.abort());await page.goto('/');
 const r=await page.evaluate(async()=>{
  const original=window.VideoEncoder,originalEnsure=window.ensureSirenaFFmpeg;
  const actualRender=window.renderSirenaTwoSceneFrames;let ffmpeg=0,frames=0,native=0;
  window.VideoEncoder=undefined;
  window.ensureSirenaFFmpeg=async()=>{ffmpeg++;return{on(){},off(){},async writeFile(){frames++},async exec(){return 0},async readFile(){return new Uint8Array([0,1,2])},async deleteFile(){}}};
  window.renderSirenaTwoSceneFrames=async(_s,_w,_h,_f,onFrame)=>{await onFrame(0,new Blob(["fixture"]));await onFrame(1,new Blob(["fixture"]));};
  try{
   const result=await runSirenaVideoRender({width:2,height:2,fps:1,quality:"auto",filename:"sirena.mp4",scenes:[{duration:2,layers:[{type:"circle",r:.1}]}]},null,new AbortController().signal,{preferNative:true});
   native=result.encoder==="webcodecs"?1:0;
   return {ffmpeg,frames,native};
  }finally{window.VideoEncoder=original;window.ensureSirenaFFmpeg=originalEnsure;window.renderSirenaTwoSceneFrames=actualRender;}
 });
 expect(r).toEqual({ffmpeg:1,frames:2,native:0});
});
test('Stop during noninterruptible native finalization blocks new encodes until reload',async({page})=>{
 test.setTimeout(30000);await page.route('https://**',r=>r.abort());await page.goto('/');
 const r=await page.evaluate(async()=>{
  const realRender=window.renderSirenaTwoSceneFrames,realBitmap=window.createImageBitmap,ac=new AbortController();
  let canceled=0,finalizing=0;
  class Target{on(){return ()=>{}}} class Output{state='pending';addVideoTrack(){}async start(){this.state='started'}finalize(){this.state='finalizing';finalizing++;setTimeout(()=>ac.abort(new DOMException('User Stop','AbortError')),10);return new Promise(()=>{})}cancel(){canceled++;return new Promise(()=>{})}}
  class Source{async add(){}} class Sample{close(){}}
  window.renderSirenaTwoSceneFrames=async(_s,_w,_h,_f,onFrame)=>onFrame(0,new Blob(['test']));
  window.createImageBitmap=async()=>({close(){}});
  let name='',next='';
  try{await runSirenaNativeVideoRender({width:2,height:2,fps:1,frameCount:1,filename:'test.mp4'},[{mode:'2d',scenes:[]}],{lib:{BufferTarget:Target,Output,Mp4OutputFormat:class{},VideoSampleSource:Source,VideoSample:Sample},bitrate:1000000},null,ac.signal);}catch(e){name=e.name}
  finally{window.renderSirenaTwoSceneFrames=realRender;window.createImageBitmap=realBitmap}
  try{await runSirenaVideoRender({},null);}catch(e){next=e.message}
  return {name,canceled,finalizing,needsReload:sirenaNativeNeedsReload,next};
 });
 expect(r).toMatchObject({name:'AbortError',canceled:1,finalizing:1,needsReload:true});expect(r.next).toContain('Перезагрузи вкладку');
});
