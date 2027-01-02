const {test,expect}=require("@playwright/test"),fs=require("node:fs");
const manifest=require("../js/sirena-ru-tts-manifest.json");
const csp="default-src 'none'; script-src blob: 'wasm-unsafe-eval'; connect-src 'none'; worker-src 'none'";
const privateEdit="Человек открыл окно. Снаружи светит солнце.";
const first="Утро начинается с малого.",second="Впереди новый день.";
async function setup(page,{real=false,weak=false,invalid=false,seconds=4,delay=false}={}){
 const origin=new URL(test.info().project.use.baseURL).origin,requests=[];
 const fixtures=real?JSON.parse(fs.readFileSync(process.env.SIRENA_RU_TTS_FIXTURES,"utf8")):null;
 await page.addInitScript(({weak})=>{
  Object.defineProperty(navigator,"deviceMemory",{configurable:true,get:()=>weak?2:8});
  window.storyWorker=[];
  const Native=window.Worker;window.Worker=class extends Native{
   constructor(url,options){super(url,options);this.isVoice=String(url).includes("sirena-ru-tts-worker.js");if(this.isVoice)storyWorker.push("create");}
   postMessage(data,...rest){if(this.isVoice)storyWorker.push(data.type);return super.postMessage(data,...rest);}
   terminate(){if(this.isVoice)storyWorker.push("terminate");return super.terminate();}
  };
 },{weak});
 await page.context().route("**/*",async route=>{
  const url=route.request().url();
  if(new URL(url).origin===origin||url.startsWith("blob:")||url.startsWith("data:"))return route.continue();
  const entry=manifest.find(x=>x.url===url);
  if(entry&&real){
   requests.push({name:entry.name,method:route.request().method(),body:route.request().postData(),headers:route.request().headers()});
   const fixture=fixtures.find(x=>x.name===entry.name&&x.sha256===entry.sha256);
   return route.fulfill({status:200,path:fixture.local,headers:{"access-control-allow-origin":"*","content-type":fixture.mime}});
  }
  return route.abort();
 });
 if(real)await page.route("**/js/sirena-ru-tts-worker.js?*",async route=>{
  const response=await route.fetch();return route.fulfill({response,headers:{...response.headers(),"content-security-policy":csp}});
 });
 await page.goto("/");
 await page.evaluate(({real,weak,invalid,seconds,delay,first,second})=>{
  settings.motion="off";showView("animationsView");
  window.qa={plans:[],tools:[],spoken:[],saved:[],wave:null,abort:false};
  window.requestSirenaChatApi=async p=>{
   const i=qa.plans.length;qa.plans.push({flag:p.videoPlanSpeech===true,request:p.requestMessage,attachments:p.attachmentData?.length||0,retry:p.videoPlanRetry});
   const scene={background:"#304561",layers:[{type:"circle",r:.1,fromX:.2,toX:.7,color:"#f0bc56"}],caption:"Подпись "+(i+1)};
   return {reply:JSON.stringify({scenes:[scene],continuity:"same palette",...(invalid&&i===1?{speech:{code:"bad"}}:{speech:i===0?first:second})}),provider:"qwen"};
  };
  if(!real)window.sirenaStoryboardNarration={
   availability:()=>weak?"Недоступно из-за памяти.":"",
   async generate(text,voice,signal){
    qa.spoken.push({text,voice});
    if(delay)await new Promise((resolve,reject)=>{const abort=()=>{qa.abort=true;reject(signal.reason);};if(signal.aborted)return abort();signal.addEventListener("abort",abort,{once:true});qa.voicePending=true;});
    signal.throwIfAborted();
    const count=24000*seconds,b=new ArrayBuffer(44+count*2),v=new DataView(b),label=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j));};
    label(0,"RIFF");v.setUint32(4,b.byteLength-8,true);label(8,"WAVEfmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);label(36,"data");v.setUint32(40,count*2,true);
    return {file:new File([b],"mock.wav",{type:"audio/wav"}),duration:seconds};
   }
  };
  window.checkSirenaFinalVideo=async(blob,seconds,signal,o)=>{o?.onDuration?.(seconds);return true;};
  const durations=new Map();
  window.sirenaLargeFileSave=async file=>{qa.saved.push(file.name);throw Error("Raw WAV must never be stored");};
  window.handleMultiAiToolRequest=async(e,c)=>{
   const a=e.arguments,index=qa.tools.length,id="test-"+index;
   qa.tools.push({name:e.name,operation:a.operation,payloadKeys:Object.keys(c.payload),scenes:a.scenes?.map(s=>({duration:s.duration,captions:s.captions,text:s.speech})),audioInput:a.audio_input,audioId:a.audio_id,workers:storyWorker.slice()});
   if(a.operation==="mux_audio"){
    const item=c.payload.attachments?.[0],d=sirenaBase64ToBytes(item.data),dv=new DataView(d.buffer);
    qa.wave={name:item.name,mime:item.mime_type,rate:dv.getUint32(24,true),size:d.byteLength,duration:(d.byteLength-44)/48000};
   }
   const duration=e.name==="video_render"?a.scenes[0].duration:a.operation==="concat"?a.inputs.reduce((n,k)=>n+durations.get(k),0):durations.get(a.video_id);
   durations.set(id,duration);const result={name:a.filename||a.output,blob:new Blob(["mock"],{type:"video/mp4"}),duration};
   if(await c.videoJob.accept(e,result,id,c.signal)){const video=document.createElement("video");video.className="sirena-generated-artifact-video";document.querySelector("#cfSessionOutput").append(video);qa.audio=c.videoJob.final.audio;}
   c.sendToolResult("",true,JSON.stringify({file_id:id}));
  };
 },{real,weak,invalid,seconds,delay,first,second});
 return requests;
}
async function begin(page,{suggest=true}={}){
 await page.locator("#cfOpenStyles").click();await page.locator("#cfStyleGrid button").filter({hasText:"2D Cartoon Animation"}).click();
 await page.selectOption("#cfDuration","15 секунд");await page.fill("#cfPrompt","Покажи обычную рисованную историю про доброе утро.");
 await page.check("#cfReviewPlan");if(suggest)await page.check("#cfSuggestSpeech");
 await page.locator("#cfCreate").click();await expect(page.locator(".cf-plan-review")).toBeVisible();
}
const state=page=>page.evaluate(()=>qa);
const savedRecords=page=>page.evaluate(()=>JSON.parse(localStorage.getItem(sirenaWorkspaceStorageKey("sirena_animation_results_v1"))||"[]"));
test("two exact suggestions reviewed, edited, approved and muxed in memory without replanning or subtitle rewrite",async({page})=>{
 await setup(page);await begin(page);
 await expect(page.locator("#cfStoryboardSpeechText")).toHaveValue(first+"\n"+second);
 expect((await state(page)).plans.map(x=>x.flag)).toEqual([true,true]);
 expect((await state(page)).tools).toEqual([]);
 await page.locator("#cfStoryboardSpeechText").fill(privateEdit);
 await page.getByRole("button",{name:"Загрузить ресурсы и озвучить"}).click();
 await expect(page.locator(".cf-storyboard-speech audio")).toBeVisible();
 expect((await state(page)).tools).toEqual([]);
 await page.getByRole("button",{name:"Рендерить с этой озвучкой"}).click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 const r=await state(page);expect(r.plans).toHaveLength(2);expect(r.spoken).toEqual([{text:privateEdit,voice:1}]);expect(r.saved).toEqual([]);
 expect(r.plans.every(p=>!p.request.includes(privateEdit)&&!p.attachments)).toBe(true);
 expect(r.tools.map(t=>t.name+":"+(t.operation||""))).toEqual(["video_render:","video_render:","ffmpeg_process:concat","ffmpeg_process:mux_audio"]);
 expect(r.tools.slice(0,3).every(t=>!t.payloadKeys.length)).toBe(true);
 expect(r.tools.slice(0,2).map(t=>t.scenes[0].captions[0].text)).toEqual(["Подпись 1","Подпись 2"]);
 expect(r.tools[3]).toMatchObject({audioInput:"sirena-reviewed-voice-ru.wav",payloadKeys:["attachments"]});
 expect(r.wave).toMatchObject({mime:"audio/wav",rate:24000,duration:4});expect(r.audio).toBe(true);
 // The completed composer is the actual history-write barrier. A trace
 // proved the correct record may be returned >5s after a slow browser RPC.
 await expect(page.locator("#cfCreate")).toHaveAttribute("aria-label","Отправить",{timeout:30000});
 expect((await savedRecords(page))[0]?.audio).toBe(true);
 expect(Object.keys((await savedRecords(page))[0]).sort()).toEqual(["audio","createdAt","fileId","label","style"]);
 expect(await page.evaluate(text=>Object.values(localStorage).every(v=>!v.includes(text)),privateEdit)).toBe(true);
 await expect(page.locator("#cfStoryboardSpeechText")).toHaveCount(0);
});
test("invalid or missing suggested speech does not request another model call; silent approval remains available",async({page})=>{
 await setup(page,{invalid:true});await begin(page);
 await expect(page.locator("#cfStoryboardSpeechText")).toHaveValue(first);
 await expect(page.locator(".cf-plan-review")).toContainText("Реплика не предложена");
 await page.getByRole("button",{name:"Рендерить без звука"}).click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 const r=await state(page);expect(r.plans).toHaveLength(2);expect(r.spoken).toEqual([]);expect(r.tools).toHaveLength(3);expect(r.audio).toBe(false);
 // The completed composer is the actual history-write barrier. A trace
 // proved the correct record may be returned >5s after a slow browser RPC.
 await expect(page.locator("#cfCreate")).toHaveAttribute("aria-label","Отправить",{timeout:30000});
 expect((await savedRecords(page))[0]?.audio).toBe(false);
});
test("overlong WAV blocks rendering with voice but keeps original validated plan for silent use",async({page})=>{
 await setup(page,{seconds:16});await begin(page);
 await page.getByRole("button",{name:"Загрузить ресурсы и озвучить"}).click();
 await expect(page.locator(".cf-storyboard-voice-status")).toContainText("длиннее видео");
 await expect(page.getByRole("button",{name:"Рендерить с этой озвучкой"})).toBeHidden();
 expect((await state(page)).tools).toEqual([]);
 await page.getByRole("button",{name:"Рендерить без звука"}).click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 expect((await state(page)).tools).toHaveLength(3);
});
test("weak device cannot start local speech; normal review defaults to OFF",async({page})=>{
 await setup(page,{weak:true});await expect(page.locator("#cfSuggestSpeech")).not.toBeChecked();
 await begin(page);await expect(page.getByRole("button",{name:"Загрузить ресурсы и озвучить"})).toBeDisabled();
 await expect(page.locator(".cf-storyboard-voice-status")).toContainText("Недоступно");
 await expect(page.getByRole("button",{name:"Рендерить без звука"})).toBeEnabled();
 expect((await state(page)).spoken).toEqual([]);
});
for(const action of ["voice-stop","account","view","job-stop"]){
 test("pending synthesis cancels safely: "+action,async({page})=>{
  await setup(page,{delay:true});await begin(page);
  await page.getByRole("button",{name:"Загрузить ресурсы и озвучить"}).click();
  await expect(page.getByRole("button",{name:"Остановить озвучку"})).toBeVisible();
  if(action==="voice-stop")await page.getByRole("button",{name:"Остановить озвучку"}).click();
  if(action==="account"){
   // Account cancellation is synchronous. Observe the installed pending
   // listener and the same-dispatch abort, avoiding a slow second predicate.
   const result=await page.evaluate(()=>{
    const pending=qa.voicePending===true&&!qa.abort;
    document.dispatchEvent(new Event("sirena-account-changing"));
    return {pending,aborted:qa.abort};
   });
   expect(result).toEqual({pending:true,aborted:true});
  }
  if(action==="view")await page.evaluate(()=>showView("settingsView"));
  if(action==="job-stop")await page.locator("#cfCreate").click();
  if(action!=="account")await expect.poll(async()=>(await state(page)).abort).toBe(true);
  expect((await state(page)).tools).toEqual([]);
  if(action==="voice-stop"){await expect(page.getByRole("button",{name:"Рендерить без звука"})).toBeEnabled();await expect(page.locator(".cf-plan-review")).toBeVisible();}
  else await expect(page.locator(".cf-plan-review")).toHaveCount(0);
 });
}
test("real pinned local TTS generated after explicit approval, worker terminated before mocked video/mux",async({page})=>{
 test.skip(!process.env.SIRENA_RU_TTS_FIXTURES,"Requires exact pinned static fixtures, no live download");
 test.setTimeout(120000);
 const requests=await setup(page,{real:true});await page.setViewportSize({width:390,height:844});await begin(page);
 expect(requests).toHaveLength(0);expect(await page.evaluate(()=>storyWorker)).toEqual([]);
 await page.locator("#cfStoryboardSpeechText").fill(privateEdit);
 await page.getByRole("button",{name:"Загрузить ресурсы и озвучить"}).click();
 await expect(page.locator(".cf-storyboard-speech audio")).toBeVisible({timeout:90000});
 expect(requests).toHaveLength(27);expect(requests.every(r=>r.method==="GET"&&!r.body&&!r.headers.referer&&!r.headers.cookie)).toBe(true);
 expect(await page.evaluate(()=>storyWorker)).toEqual(["create","load","speak","terminate"]);
 expect((await state(page)).tools).toEqual([]);
 await page.getByRole("button",{name:"Рендерить с этой озвучкой"}).click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 const r=await state(page);expect(r.wave.duration).toBeGreaterThan(1);expect(r.wave.duration).toBeLessThan(15);
 expect(r.tools.every(t=>t.workers.at(-1)==="terminate")).toBe(true);
 expect(r.saved).toEqual([]);expect(r.audio).toBe(true);console.log("Actual TTS WAV at local mux",JSON.stringify(r.wave));
});


test("switching to an experimental model clears the unsubmitted speech opt-in before Send",async({page})=>{
 await setup(page);
 await page.locator("#cfOpenStyles").click();await page.locator("#cfStyleGrid button").filter({hasText:"2D Cartoon Animation"}).click();
 await page.selectOption("#cfDuration","15 секунд");await page.fill("#cfPrompt","Покажи утреннюю сцену.");await page.check("#cfReviewPlan");await page.check("#cfSuggestSpeech");
 await page.evaluate(()=>{const el=document.getElementById("providerSelect"),option=el.querySelector('[value="kimi-k31"]');option.disabled=false;el.value=option.value;el.dispatchEvent(new Event("change"));});
 await expect(page.locator("#cfSuggestSpeech")).toBeDisabled();await expect(page.locator("#cfSuggestSpeech")).not.toBeChecked();
 expect((await state(page)).plans).toEqual([]);
});
