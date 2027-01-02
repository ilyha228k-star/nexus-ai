const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});
test('rig transforms preserve child geometry, cycle and cast identity across shots',async({page})=>{
  const result=await page.evaluate(()=>{
    const rig={type:'rig',rigId:'hero',x:.45,y:.5,layers:[{type:'ellipse',x:0,y:0,rx:.08,ry:.05,color:'#66ccff'},{type:'rig',x:.12,y:0,cycle:1,keys:[{t:0,rotation:0},{t:.5,rotation:180},{t:1,rotation:360}],layers:[{type:'circle',r:.025,x:0,y:0,color:'#fff'},{type:'line',x:0,y:0,x1:0,y1:0,x2:.055,y2:0,color:'#ff0000'}]}]};
    const first=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[rig]}]}),[5],{},'2d',540,960);
    const second=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[{type:'actor',rigId:'hero',x:.65,y:.5,scale:.8}]}]}),[4],{},'2d',540,960,first.registry,5.25);
    const a=first.scenes[0].layers[0],b=second.scenes[0].layers[0];
    checkSirenaRigPreview(first.scenes[0],540,960);checkSirenaRigPreview(second.scenes[0],540,960);
    // This readback comparison needs one stable raster backend. Packaged
    // Chromium can switch the default context after repeated getImageData;
    // preserve exact pixel equality rather than tolerating a raster change.
    const canvas=document.createElement('canvas');canvas.width=540;canvas.height=960;const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const frame=t=>{ctx.clearRect(0,0,540,960);drawSirena2DLayer(ctx,a,t/5,540,960,t);return [...ctx.getImageData(0,0,540,960).data];};
    const p=frame(0),q=frame(.5),r=frame(1);let diff=0,same=true;for(let i=0;i<p.length;i++){if(p[i]!==q[i])diff++;if(p[i]!==r[i])same=false;}
    let bad=false,missing=false,offscreen=false;try{parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[{type:'actor',rigId:'bad'}]}]}),[4],{},'2d',540,960,first.registry);}catch(e){bad=true;}
    try{parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[{type:'circle'}]}]}),[4],{},'2d',540,960,first.registry);}catch(e){missing=true;}
    try{checkSirenaRigPreview({duration:4,layers:[{...a,x:3}]},540,960);}catch(e){offscreen=true;}
    return {diff,same,bad,missing,offscreen,registry:second.registry.size,position:b.x,scale:b.scale,phase:b.layers[1].phase,originalPhase:a.layers[1].phase??0,originalX:a.x};
  });
  expect(result).toMatchObject({same:true,bad:true,missing:true,offscreen:true,registry:1,position:.65,scale:.8,phase:.25,originalPhase:0,originalX:.45});expect(result.diff).toBeGreaterThan(100);
});
test('single five-second shot publishes its real named MP4 without concat',async({page})=>{
  const result=await page.evaluate(async()=>{
    const output=document.createElement('section');document.body.appendChild(output);let calls=0;
    window.requestSirenaChatApi=async()=>({reply:JSON.stringify({scenes:[{layers:[{type:'circle',x:.5,y:.5,r:.1}]}]})});
    window.checkSirenaFinalVideo=async()=>true;
    window.handleMultiAiToolRequest=async(event,context)=>{calls++;const args=event.arguments;const result={name:args.filename,blob:new Blob(['test'],{type:'video/mp4'}),duration:5};if(await context.videoJob.accept(event,result,'vid',context.signal)){const video=document.createElement('video');video.className='sirena-generated-artifact-video';output.appendChild(video);}context.sendToolResult('',true,JSON.stringify({file_id:'vid'}));};
    const job=createSirenaVideoJob({idea:'2D',style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16'},output,document.createElement('div'),new AbortController().signal);
    await job.run({});return {calls,name:job.final?.name};
  });expect(result).toEqual({calls:1,name:'sirena.mp4'});
});
test('rich SVG artwork is decoded and drawn; code, external URLs and oversized trees are rejected',async({page})=>{
 const result=await page.evaluate(async()=>{
   const svg="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path d='M5 50 Q50 0 95 50 Q50 100 5 50Z' fill='#eca21b' stroke='#123456'/></svg>";
   const scene={duration:1,layers:[{type:'rig',rigId:'hero',x:.5,y:.5,layers:[{type:'svg',svg,x:0,y:0,w:.5,h:.5}]}]};
   normalizeSirenaVideoRenderArgs({width:320,height:320,fps:12,scenes:[scene]});await prepareSirenaVectorArt(scene);checkSirenaRigPreview(scene,320,320);
   const c=document.createElement('canvas');c.width=c.height=320;let ctx=c.getContext('2d');drawSirena2DLayer(ctx,scene.layers[0],.5,320,320,.5);
   const visible=ctx.getImageData(160,160,1,1).data[3]>0;
   const bad=["<script>alert(1)</script>","<image href='https://example.com/a.png'/>","<rect onclick='alert(1)'/>","<path fill='url(https://example.com)'/>","<foreignObject/>","<use href='#a'/>","<g>".repeat(10)+"</g>".repeat(10)];
   const rejected=bad.every(v=>{try{sanitizeSirenaVectorArt("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'>"+v+"</svg>");return false;}catch(_){return true;}});
   return {visible,rejected};
 });expect(result).toEqual({visible:true,rejected:true});
});
test('five second character pilot uses an artist pass and reuses its exact artwork in the director pass',async({page})=>{
 const result=await page.evaluate(async()=>{
   const out=document.createElement('section');document.body.appendChild(out);const reqs=[];let rendered;
   const rig={type:'rig',rigId:'hero',x:.5,y:.55,layers:[{type:'svg',svg:"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><ellipse cx='50' cy='60' rx='30' ry='20' fill='#ff5500'/><circle cx='50' cy='30' r='20' fill='#ffd560'/><circle cx='43' cy='28' r='4' fill='#222222'/><circle cx='57' cy='28' r='4' fill='#222222'/><path d='M43 39 Q50 47 57 39' fill='none' stroke='#222222' stroke-width='3'/><line x1='32' y1='74' x2='24' y2='90' stroke='#222222' stroke-width='5'/><line x1='68' y1='74' x2='76' y2='90' stroke='#222222' stroke-width='5'/></svg>",w:.3,h:.2,x:0,y:0}]};
   window.requestSirenaChatApi=async r=>{reqs.push([r.requestMessage.includes('ARTIST PASS'),r.attachmentData?.length]);if(r.videoReview)return {reply:JSON.stringify({verdict:"pass",issue:""}),provider:"qwen"};return {reply:JSON.stringify({scenes:[{layers:r.requestMessage.includes('ARTIST PASS')?[rig]:[{type:'rect',w:1,h:1,color:'#303030'},{type:'actor',rigId:'hero',x:.6,y:.5}]}]})};};
   window.checkSirenaFinalVideo=async()=>true;
   window.handleMultiAiToolRequest=async(event,c)=>{rendered=event.arguments.scenes[0];const result={name:event.arguments.filename,blob:new Blob(['x'],{type:'video/mp4'}),duration:5};if(await c.videoJob.accept(event,result,'id',c.signal)){const node=document.createElement('video');node.className='sirena-generated-artifact-video';out.appendChild(node);}c.sendToolResult('',true,JSON.stringify({file_id:'id'}));};
   const job=createSirenaVideoJob({idea:'2D cartoon character',style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),new AbortController().signal);
   await job.run({attachmentData:[{name:'ref.png'}]});return {reqs,reused:rendered.layers[1].layers[0].svg===rig.layers[0].svg,x:rendered.layers[1].x,final:job.final.name};
 });expect(result).toEqual({reqs:[[true,1],[false,0],[false,1]],reused:true,x:.6,final:'sirena.mp4'});
});
test('SVG group tracks rotate pixels around the authored hub and preserve static art',async({page})=>{
 const result=await page.evaluate(async()=>{
   const art={type:'svg',svg:"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='#102030'/><g id='wheel'><circle cx='50' cy='50' r='20' fill='#ffffff'/><path d='M50 50L68 50' stroke='#ff0000' stroke-width='5'/></g><circle cx='15' cy='15' r='5' fill='#00ff00'/></svg>",x:.5,y:.5,w:1,h:1,tracks:[{id:'wheel',pivot:[50,50],cycle:1,keys:[{t:0,rotation:0},{t:1,rotation:360}]}]};
   const scene={duration:5,layers:[art]};normalizeSirenaVideoRenderArgs({width:320,height:320,fps:12,scenes:[scene]});await prepareSirenaVectorArt(scene);
   const c=document.createElement('canvas');c.width=c.height=320;let ctx=c.getContext('2d');
   const sample=(t,x,y)=>{ctx.clearRect(0,0,320,320);drawSirena2DLayer(ctx,art,t/5,320,320,t);return [...ctx.getImageData(x,y,1,1).data];};
   const red=(p)=>p[0]>200&&p[1]<70,green=(p)=>p[1]>200&&p[0]<70;
   const motion=red(sample(0,205,160))&&red(sample(.25,160,205))&&!red(sample(.25,205,160))&&red(sample(1,205,160));
   let invalid=false;try{validateSirenaSvgTracks({...art,tracks:[{...art.tracks[0],id:'unknown'}]});}catch(_){invalid=true;}
   return {motion,static:green(sample(.5,48,48)),invalid};
 });expect(result).toEqual({motion:true,static:true,invalid:true});
});
test('explicit floor anchor places the same drawn actor on the ground without moving the cast definition',async({page})=>{
 const result=await page.evaluate(()=>{
  const rig={type:'rig',rigId:'hero',x:.5,y:.4,groundY:.8,layers:[{type:'circle',x:0,y:0,r:.07,color:'#ff3300'}]},scene={duration:5,layers:[rig]};
  alignSirenaGroundedRigs(scene,540,960);const b=measureSirenaRigBounds(rig,.5,2.5,540,960);
  return {y:rig.y,bottom:b.bottom,valid:b.visible};
 });expect(result.valid).toBe(true);expect(result.y).toBeGreaterThan(.6);expect(result.bottom).toBeCloseTo(.8,2);
});
test('floor anchoring ignores translucent SVG shadow and accepts local gradient only',async({page})=>{
 const result=await page.evaluate(async()=>{
  const svg="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='paint'><stop offset='0' stop-color='#fff'/><stop offset='1' stop-color='#aaa'/></linearGradient></defs><circle cx='50' cy='40' r='20' fill='url(#paint)'/><ellipse cx='50' cy='85' rx='20' ry='5' opacity='0.2' fill='#000'/></svg>";
  const rig={type:'rig',rigId:'hero',x:.5,y:.5,groundY:.75,layers:[{type:'svg',svg,w:.4,h:.4,x:0,y:0}]},scene={duration:5,layers:[rig]};
  await prepareSirenaVectorArt(scene);alignSirenaGroundedRigs(scene,540,960);const b=measureSirenaRigBounds(rig,.5,2.5,540,960);let bad=false;try{sanitizeSirenaVectorArt(svg.replace('url(#paint)','url(#missing)'));}catch(_){bad=true;}
  return {y:rig.y,bottom:b.bottom,bad};
 });expect(result.bottom).toBeCloseTo(.75,2);expect(result.y).toBeGreaterThan(.65);expect(result.bad).toBe(true);
});
test('actual provider SVG with local gradient and wheel tracks renders repeatable frame pixels',async({page})=>{
 const actual=require('node:fs').readFileSync(require('node:path').join(__dirname,'fixtures','video-rig-real-svg.json'),'utf8');
 const r=await page.evaluate(async actual=>{
  const scene=parseSirenaShotPlan(actual,[5],{},'2d',540,960).scenes[0];await prepareSirenaVectorArt(scene);
  const c=document.createElement('canvas');c.width=270;c.height=480;const ctx=c.getContext('2d');
  const frame=t=>{drawSirenaSceneBackground(ctx,scene,270,480);for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,t/5,270,480,t);return c.toDataURL();};
  const a=frame(0),b=frame(.25),last=frame(1);return {tracks:scene.layers[0].tracks.length,movement:a!==b,repeat:a===last};
 },actual);expect(r).toEqual({tracks:2,movement:true,repeat:true});
});

test('rig bounds measure exported stroke geometry rather than oversize thumbnail strokes',async({page})=>{
 const r=await page.evaluate(()=>{
  const rig={type:'rig',rigId:'hero',x:.5,y:.5,layers:[{type:'circle',x:0,y:0,r:.1,color:'#fff',stroke:'#fff',strokeWidth:60}]};
  return {small:measureSirenaRigBounds(rig,.5,2.5,320,320),full:measureSirenaRigBounds(rig,.5,2.5,1080,1080)};
 });
 expect(r.small.right-r.small.left).toBeGreaterThan(.35);
 expect(r.full.right-r.full.left).toBeLessThan(.28);
});
