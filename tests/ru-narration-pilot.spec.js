const {test,expect}=require("@playwright/test");
const fs=require("node:fs");
const manifest=require("../js/sirena-ru-tts-manifest.json");
const strictCsp="default-src 'none'; script-src blob: 'wasm-unsafe-eval'; connect-src 'none'; worker-src 'none'";
const script="Сегодня на выставке появился маленький макет города. Посетители увидели мост, зелёный парк и новую станцию, а потом узнали, как работает железная дорога.";
async function prepare(page,{weak=false,policy=true,getPolicy=true,staticHandler}={}){
 const assets=[];
 const origin=new URL(test.info().project.use.baseURL).origin;
 await page.addInitScript(({weak})=>{
  Object.defineProperty(navigator,"deviceMemory",{configurable:true,get:()=>weak?2:8});
  window.ttsWorkerEvents=[];
  const Native=window.Worker;
  window.Worker=class extends Native{
   constructor(url,options){super(url,options);this.isTts=String(url).includes("sirena-ru-tts-worker.js");if(this.isTts)ttsWorkerEvents.push("create");}
   postMessage(data,...rest){if(this.isTts)ttsWorkerEvents.push(data?.type);return super.postMessage(data,...rest);}
   terminate(){if(this.isTts)ttsWorkerEvents.push("terminate");return super.terminate();}
  };
 },{weak});
 await page.context().route("**/*",async route=>{
  const url=route.request().url();
  if(new URL(url).origin===origin||url.startsWith("blob:")||url.startsWith("data:"))return route.continue();
  const entry=manifest.find(x=>x.url===route.request().url());
  if(!entry){if(url.includes("pyodide@0.26.4")||url.includes("egnch/tiny-voca-ru")||url.includes("onnxruntime-web@1.20.1"))console.log("unmatched static",url);return route.abort();}
  assets.push({name:entry.name,method:route.request().method(),body:route.request().postData(),headers:route.request().headers()});
  if(staticHandler)return staticHandler(route,entry);
  return route.abort();
 });
 await page.route("**/js/sirena-ru-tts-worker.js?*",async route=>{
  if(!policy||(!getPolicy&&route.request().method()==="GET"))return route.continue();
  const response=await route.fetch();
  return route.fulfill({response,headers:{...response.headers(),"content-security-policy":strictCsp}});
 });
 await page.goto("/");
 await page.evaluate(()=>showView("animationsView"));
 return assets;
}
async function open(page){await page.locator("#cfRuNarrationOpen").click();await expect(page.locator("#cfRuNarrationDialog")).toBeVisible();}
async function fillAndGenerate(page){
 await page.locator("#cfRuNarrationText").fill(script);
 await page.locator("#cfRuNarrationGenerate").click();
}
test("no eager asset load, low-memory guard, no script persistence, account and view scope",async({page})=>{
 const requests=await prepare(page,{weak:true});
 await expect(page.locator("#cfRuNarrationOpen")).toBeVisible();
 await open(page);
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("Недоступно");
 await page.locator("#cfRuNarrationText").fill(script);
 await expect(page.locator("#cfRuNarrationGenerate")).toBeDisabled();
 expect(requests).toHaveLength(0);
 expect(await page.evaluate(()=>ttsWorkerEvents)).toEqual([]);
 await page.evaluate(()=>document.dispatchEvent(new Event("sirena-account-changing")));
 await expect(page.locator("#cfRuNarrationDialog")).toBeHidden();
 expect(await page.locator("#cfRuNarrationText").inputValue()).toBe("");
 await open(page);await page.locator("#cfRuNarrationText").fill(script);
 await page.evaluate(()=>showView("settingsView"));
 await expect(page.locator("#cfRuNarrationDialog")).toBeHidden();
 expect(await page.locator("#cfRuNarrationText").inputValue()).toBe("");
 expect(requests).toHaveLength(0);
});
test("missing worker CSP refuses before any static download",async({page})=>{
 const requests=await prepare(page,{policy:false});await open(page);
 await fillAndGenerate(page);
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("Защитный режим");
 await expect(page.locator("#cfRuNarrationResult")).toBeHidden();
 expect(requests).toHaveLength(0);
});
test("corrupt executable asset rejected, no preview or attachment; clean Stop and retry state",async({page})=>{
 const requests=await prepare(page,{staticHandler:async(route,entry)=>{
  if(entry===manifest[0])return route.fulfill({status:200,body:Buffer.alloc(entry.bytes),headers:{"access-control-allow-origin":"*"}});
  await new Promise(resolve=>setTimeout(resolve,1000));return route.abort().catch(()=>{});
 }});
 await open(page);await fillAndGenerate(page);
 await expect(page.locator("#cfRuNarrationGenerate")).toBeEnabled({timeout:15000});
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("целостности");
 await expect(page.locator("#cfRuNarrationResult")).toBeHidden();
 await expect(page.locator("#cfRefPreview .cf-ref-item")).toHaveCount(0);
 expect(requests.length).toBeGreaterThan(0);
 expect(requests.every(r=>r.method==="GET"&&!r.body&&!r.headers.referer&&!r.headers.cookie)).toBe(true);
 await page.locator("#cfRuNarrationClose").click();
 await expect(page.locator("#cfRuNarrationDialog")).toBeHidden();
});
test("Stop cancels pending static resource reads and discards private script on close",async({page})=>{
 let release;const hold=new Promise(r=>release=r);
 const requests=await prepare(page,{staticHandler:async(route)=>{await hold;await route.abort().catch(()=>{});}});
 await open(page);await fillAndGenerate(page);
 await expect(page.locator("#cfRuNarrationStop")).toBeVisible();
 await expect.poll(()=>requests.length).toBeGreaterThan(0);
 await page.locator("#cfRuNarrationStop").click();
 await expect(page.locator("#cfRuNarrationStatus")).toHaveText("Остановлено");
 release();
 await expect(page.locator("#cfRuNarrationResult")).toBeHidden();
 await page.locator("#cfRuNarrationClose").click();
 expect(await page.locator("#cfRuNarrationText").inputValue()).toBe("");
 await expect(page.locator("#cfRefPreview .cf-ref-item")).toHaveCount(0);
});
test("real pinned CPU-WASM assets: preview, explicit WAV attachment, no replacement, no private text request",async({page})=>{
 const fixturePath=process.env.SIRENA_RU_TTS_FIXTURES;
 test.skip(!fixturePath,"Requires the independently downloaded, hash-verified public assets (not vendored).");
 test.setTimeout(120000);
 const fixtures=JSON.parse(fs.readFileSync(fixturePath,"utf8"));
 const requests=await prepare(page,{staticHandler:async(route,entry)=>{
  const fixture=fixtures.find(i=>i.name===entry.name&&i.sha256===entry.sha256);
  if(!fixture)throw Error("Missing exact local fixture");
  return route.fulfill({status:200,path:fixture.local,headers:{"access-control-allow-origin":"*","content-type":fixture.mime}});
 }});
 await page.setViewportSize({width:390,height:844});
 await page.selectOption("#cfDuration","5 секунд",{force:true});
 await open(page);
 expect(requests).toHaveLength(0);
 await expect(page.locator("#cfRuNarrationDialog")).toContainText("60 МБ");
 await page.locator("#cfPrompt").evaluate(el=>el.value="Идея для анимации");
 await fillAndGenerate(page);
 await expect.poll(()=>page.locator("#cfRuNarrationStatus").innerText(),{timeout:90000}).toMatch(/Готово|не удалось|Не удалось|не завершён|не прошёл|не совпадает|недоступен|истекло/);
 await expect(page.locator("#cfRuNarrationResult")).toBeVisible({timeout:2000});
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("Готово");
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("длиннее выбранного видео");
 expect(requests).toHaveLength(27);
 expect(await page.evaluate(()=>ttsWorkerEvents)).toEqual(["create","load","speak","terminate"]);
 expect(requests.every(r=>r.method==="GET"&&!r.body&&!r.headers.referer&&!r.headers.cookie)).toBe(true);
 await expect(page.locator("#cfRefPreview .cf-ref-item")).toHaveCount(0);
 const wave=await page.locator("#cfRuNarrationAudio").evaluate(async audio=>{
  const b=await(await fetch(audio.src)).arrayBuffer(),d=new DataView(b);
  return {size:b.byteLength,magic:new TextDecoder().decode(b.slice(0,4)),rate:d.getUint32(24,true),channels:d.getUint16(22,true),bits:d.getUint16(34,true),duration:(b.byteLength-44)/48000};
 });
 expect(wave).toMatchObject({magic:"RIFF",rate:24000,channels:1,bits:16});
 expect(wave.duration).toBeGreaterThan(5);expect(wave.duration).toBeLessThan(45);
 console.log("Actual candidate WAV",JSON.stringify(wave));
 await expect(page.locator("#cfRuNarrationDownload")).toHaveAttribute("download","sirena-voice-ru.wav");
 // Simulate an existing attachment appearing before Apply; it must not be overwritten.
 await page.locator("#cfReferences").setInputFiles({name:"existing.wav",mimeType:"audio/wav",buffer:Buffer.alloc(44)});
 await page.locator("#cfRuNarrationApply").click();
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("Уже есть озвучка");
 await expect(page.locator("#cfRefPreview")).toContainText("existing.wav");
 await page.locator("#cfRefPreview .cf-ref-item button").evaluate(button=>button.click());
 await page.locator("#cfRuNarrationApply").click();
 await expect(page.locator("#cfRuNarrationDialog")).toBeHidden();
 await expect(page.locator("#cfRefPreview")).toContainText("sirena-voice-ru.wav");
 await expect(page.locator("#cfVoice")).toBeChecked();
 await expect(page.locator("#cfDuration")).toHaveValue("5 секунд");
 await expect(page.locator("#cfStatus")).toContainText("длиннее выбранного видео");
 await page.selectOption("#cfDuration","30 секунд",{force:true});
 expect(await page.locator("#cfPrompt").inputValue()).toBe("Идея для анимации");
 expect(await page.locator("#cfRuNarrationText").inputValue()).toBe("");
 expect(await page.evaluate(()=>Object.values(localStorage).some(x=>String(x).includes("Сегодня на выставке появился")))).toBe(false);
 // Inspect the actual video entry point with a mocked job, no provider calls or rendering.
 await page.evaluate(()=>{
  window.narrationSave=null;window.narrationJob=null;
  window.sirenaLargeFileSave=async file=>{window.narrationSave={name:file.name,size:file.size,type:file.type};return{id:"test_local_ru"};};
  window.createSirenaVideoJob=(options)=>{window.narrationJob=options;return{run:async()=>{},completionMessage:"Тест"};};
 });
 await page.locator("#cfCreate").click();
 await expect.poll(()=>page.evaluate(()=>window.narrationJob?.narrationId)).toBe("test_local_ru");
 const saved=await page.evaluate(()=>({saved:window.narrationSave,options:window.narrationJob}));
 expect(saved.saved).toEqual({name:"sirena-voice-ru.wav",size:wave.size,type:"audio/wav"});
 expect(saved.options.references).toEqual([]);
 expect(saved.options.idea).toBe("Идея для анимации");
 expect(JSON.stringify(saved)).not.toContain(script);
});

test("HEAD policy false positive: worker with missing GET CSP refuses script before speaking",async({page})=>{
 const fixturePath=process.env.SIRENA_RU_TTS_FIXTURES;
 test.skip(!fixturePath,"Requires independently downloaded, verified public assets.");
 test.setTimeout(120000);
 const fixtures=JSON.parse(fs.readFileSync(fixturePath,"utf8"));
 const requests=await prepare(page,{getPolicy:false,staticHandler:async(route,entry)=>{
  const fixture=fixtures.find(i=>i.name===entry.name&&i.sha256===entry.sha256);
  if(!fixture)throw Error("Missing exact asset");
  return route.fulfill({status:200,path:fixture.local,headers:{"access-control-allow-origin":"*","content-type":fixture.mime}});
 }});
 await open(page);await fillAndGenerate(page);
 await expect(page.locator("#cfRuNarrationStatus")).toContainText("не завершён",{timeout:90000});
 await expect(page.locator("#cfRuNarrationResult")).toBeHidden();
 expect(await page.evaluate(()=>ttsWorkerEvents)).toEqual(["create","load","terminate"]);
 expect(requests).toHaveLength(27);
 expect(requests.every(r=>r.method==="GET"&&!r.body)).toBe(true);
});
