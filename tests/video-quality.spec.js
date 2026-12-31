const {test,expect}=require("@playwright/test");

test.beforeEach(async({page})=>{
 await page.route("https://**",route=>route.abort());
 await page.goto("/");
});

test("Full HD 30 FPS is opt-in; Auto defaults remain and malformed presets are refused",async({page})=>{
 const result=await page.evaluate(()=>{
  Object.defineProperty(navigator,"deviceMemory",{configurable:true,value:8});
  const landscape=sirenaVideoQualitySettings("16:9","fullhd30",true);
  const portrait=sirenaVideoQualitySettings("9:16","fullhd30",true);
  const square=sirenaVideoQualitySettings("1:1","fullhd30");
  const auto=sirenaVideoQualitySettings("9:16","auto",true);
  const hd=sirenaVideoQualitySettings("16:9","hd30",false);
  const args=normalizeSirenaVideoRenderArgs({...portrait,scenes:[{duration:8,layers:[{type:"circle",r:.1}]}]});
  const rejects=[{width:1920,height:1080,fps:30},{width:1920,height:1920,fps:30,quality:"fullhd30"},{width:1080,height:1920,fps:29,quality:"fullhd30"},{width:720,height:1280,fps:24,quality:"fullhd30"},{width:1080,height:1920,fps:60,quality:"fullhd30"}].every(a=>{try{normalizeSirenaVideoRenderArgs({...a,scenes:[{duration:1}]});return false;}catch(_){return true;}});
  Object.defineProperty(navigator,"deviceMemory",{configurable:true,value:2});
  let lowMemory=false;try{sirenaVideoQualitySettings("9:16","fullhd30");}catch(_){lowMemory=true;}
  return {landscape,portrait,square,auto,hd,frameCount:args.frameCount,highQuality:args.highQuality,rejects,lowMemory};
 });
 expect(result.landscape).toEqual({width:1920,height:1080,fps:30,quality:"fullhd30"});
 expect(result.portrait).toEqual({width:1080,height:1920,fps:30,quality:"fullhd30"});
 expect(result.square).toEqual({width:1080,height:1080,fps:30,quality:"fullhd30"});
 expect(result.hd).toEqual({width:1280,height:720,fps:30,quality:"hd30"});
 expect(result.auto).toEqual({width:540,height:960,fps:20,quality:"auto"});
 expect(result).toMatchObject({frameCount:240,highQuality:true,rejects:true,lowMemory:true});
});

test("High quality encoder preserves a frame-exact timeline, bounded batches and one codec",async({page})=>{
 const result=await page.evaluate(async()=>{
   Object.defineProperty(navigator,"deviceMemory",{configurable:true,value:8});
   const files=new Map(),calls=[],progress=[];let maxJpegs=0;
   window.ensureSirenaFFmpeg=async()=>({
     on(){},off(){},async writeFile(n,b){files.set(n,b);maxJpegs=Math.max(maxJpegs,[...files.keys()].filter(x=>x.endsWith(".jpg")).length);},
     async exec(args){calls.push(args);files.set(args.at(-1),new Uint8Array([1,2,3]));return 0;},
     async readFile(n){return files.get(n);},async deleteFile(n){files.delete(n);}
   });
   window.renderSirenaTwoSceneFrames=async(scenes,w,h,fps,onFrame)=>{for(let i=0;i<Math.round(scenes.reduce((n,x)=>n+x.duration,0)*fps);i++)await onFrame(i,new Blob(["jpg"]));};
   const output=await runSirenaVideoRender({width:1080,height:1920,fps:30,quality:"fullhd30",scenes:[{duration:2.5,layers:[{type:"circle",r:.2}]}]},v=>progress.push(v),new AbortController().signal);
   return {frames:output.frames,duration:output.duration,maxJpegs,left:files.size,
    frameBatches:calls.filter(a=>a.includes("-frames:v")).map(a=>Number(a[a.indexOf("-frames:v")+1])),
    codec:calls.filter(a=>a.includes("-frames:v")).map(a=>a[a.indexOf("-c:v")+1]),
    concat:calls.at(-1).includes("copy"),monotonic:progress.every((v,i)=>i===0||v>=progress[i-1]),final:progress.at(-1)};
 });
 expect(result).toEqual({frames:75,duration:2.5,maxJpegs:30,left:0,frameBatches:[30,30,15],codec:["libx264","libx264","libx264"],concat:true,monotonic:true,final:1});
});

test("High quality encoder stops in-flight encoding and discards current temporary files",async({page})=>{
 const result=await page.evaluate(async()=>{
  Object.defineProperty(navigator,"deviceMemory",{configurable:true,value:8});
  const controller=new AbortController(),files=new Map();let terminated=0,rendered=0,execs=0;
  const engine={on(){},off(){},async writeFile(n,b){files.set(n,b);},exec(){execs++;setTimeout(()=>controller.abort(),0);return new Promise(()=>{});},terminate(){terminated++;},async deleteFile(n){files.delete(n);}};
  window.ensureSirenaFFmpeg=async()=>engine;sirenaFFmpeg=engine;sirenaFFmpegInit=Promise.resolve(engine);
  window.renderSirenaTwoSceneFrames=async(_scenes,_w,_h,_fps,onFrame)=>{for(let i=0;i<60;i++){rendered++;await onFrame(i,new Blob(["jpg"]));}};
  let aborted=false;try{await runSirenaVideoRender({width:1080,height:1920,fps:30,quality:"fullhd30",scenes:[{duration:2}]},null,controller.signal);}catch(e){aborted=e.name==="AbortError";}
  return {aborted,rendered,execs,terminated,left:files.size,reset:sirenaFFmpeg===null};
 });
 expect(result).toEqual({aborted:true,rendered:30,execs:1,terminated:1,left:0,reset:true});
});

test("Actual mobile UI quality selection reaches local Animations job and wraps controls",async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>showView("animationsView"));
 const quality=page.locator("#cfQuality");
 await expect(quality).toHaveValue("auto");
 await page.evaluate(()=>{
  const option=document.querySelector('#cfQuality [value="fullhd30"]');option.disabled=false;
  window.createSirenaVideoJob=(options)=>({run:async()=>{window.hdTestOptions=options;},completionMessage:"Тест завершён."});
 });
 await quality.selectOption("fullhd30");
 await expect(page.locator("#cfStatus")).toContainText("Full HD 30 FPS");
 const layout=await page.locator(".anim-composer-tools").evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,visible:[...el.querySelectorAll("button,select")].every(n=>n.getBoundingClientRect().left>=el.getBoundingClientRect().left-.5&&n.getBoundingClientRect().right<=el.getBoundingClientRect().right+.5)}));
 expect(layout.visible).toBe(true);expect(layout.scroll).toBeLessThanOrEqual(layout.width+1);
 await page.fill("#cfPrompt","Короткая тестовая анимация");
 await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.hdTestOptions);
 expect(await page.evaluate(()=>window.hdTestOptions.quality)).toBe("fullhd30");
});
