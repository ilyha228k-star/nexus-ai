/* Optional local Russian narration pilot. Models/runtime fetched only after a user action. */
(function(){
 "use strict";
 const TOTAL_BYTES=59535990,MAX_CHARS=650,MAX_SAMPLES=24000*45;
 const SCRIPT_URL="./js/sirena-ru-tts-worker.js?v=7633b3216e";
 const PREFIXES={
  "pyodide/":"https://cdn.jsdelivr.net/npm/pyodide@0.26.4/",
  "ort/":"https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/",
  "model/":"https://huggingface.co/egnch/tiny-voca-ru/resolve/406538817cc365e55b6571c12b81ca74e4cb878c/onnx/",
  "frontend/":"https://raw.githubusercontent.com/yilbegan/tiny-voca-ru/ce5da767253437bc7dba4c1bf1d6cfc11091b865/src/"
 };
 const fail=message=>new Error(message);
 const stopped=()=>new DOMException("Остановлено","AbortError");
 function availability(){
  if(!window.isSecureContext||!window.crypto?.subtle||typeof Worker!=="function"||typeof WebAssembly!=="object"||typeof HTMLDialogElement!=="function")return "Этот браузер не поддерживает безопасный локальный синтез.";
  const memory=Number(navigator.deviceMemory),mobile=matchMedia("(pointer: coarse)").matches;
  if((memory>0&&memory<=2)||(mobile&&(!memory||memory<=4)))return "Недоступно на этом устройстве: локальному синтезу требуется запас оперативной памяти. Можно прикрепить готовый аудиофайл.";
  return "";
 }
 function validScript(text){return typeof text==="string"&&text.length>0&&text.length<=MAX_CHARS&&/[А-Яа-яЁё]/u.test(text);}
 function checkManifest(manifest){
  if(!Array.isArray(manifest)||manifest.length!==27)throw fail("Неверный список ресурсов озвучки.");
  const names=new Set();let total=0;
  for(const m of manifest){
   const prefix=typeof m.name==="string"&&Object.keys(PREFIXES).find(key=>m.name.startsWith(key));
   const suffix=prefix?m.name.slice(prefix.length):"";
   if(!prefix||!suffix||!/^[a-zA-Z0-9_./-]+$/.test(suffix)||suffix.includes("..")||names.has(m.name)||m.url!==PREFIXES[prefix]+suffix||!Number.isInteger(m.bytes)||m.bytes<1||m.bytes>22000000||!/^[0-9a-f]{64}$/.test(m.sha256))throw fail("Неверный список ресурсов озвучки.");
   names.add(m.name);total+=m.bytes;
  }
  if(total!==TOTAL_BYTES)throw fail("Неверный размер ресурсов озвучки.");
  return manifest;
 }
 function hasSafePolicy(header){
  const directives=new Map(String(header||"").split(";").map(x=>x.trim().split(/\s+/)).filter(x=>x[0]).map(([key,...values])=>[key,values.sort().join(" ")]));
  return directives.get("default-src")==="'none'"&&directives.get("connect-src")==="'none'"&&directives.get("worker-src")==="'none'"&&directives.get("script-src")==="'wasm-unsafe-eval' blob:";
 }
 async function verifiedBytes(entry,signal,progress){
  let response;
  try{response=await fetch(entry.url,{mode:"cors",credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",signal});}
  catch(error){signal.throwIfAborted();throw fail("Не удалось загрузить статические ресурсы озвучки.");}
  if(!response.ok||!response.body)throw fail("Не удалось загрузить статические ресурсы озвучки.");
  const bytes=new Uint8Array(entry.bytes);let offset=0;
  const reader=response.body.getReader();
  try{
   while(true){
    signal.throwIfAborted();
    const {done,value}=await reader.read();if(done)break;
    if(offset+value.byteLength>bytes.length)throw fail("Размер ресурса озвучки не совпадает.");
    bytes.set(value,offset);offset+=value.byteLength;progress(value.byteLength);
   }
  }finally{await reader.cancel().catch(()=>{});}
  if(offset!==bytes.length)throw fail("Размер ресурса озвучки не совпадает.");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
  signal.throwIfAborted();
  if(hash!==entry.sha256)throw fail("Ресурс озвучки не прошёл проверку целостности.");
  return bytes.buffer;
 }
 async function loadAssets(signal,report){
  // Same-origin worker policy must be present before downloading anything externally.
  const policy=await fetch(SCRIPT_URL,{method:"HEAD",credentials:"same-origin",cache:"no-store",signal});
  if(!policy.ok||!hasSafePolicy(policy.headers.get("Content-Security-Policy")))throw fail("Защитный режим локальной озвучки недоступен.");
  const meta=await fetch("./js/sirena-ru-tts-manifest.json?v=02f119e06f",{credentials:"same-origin",cache:"no-store",signal});
  if(!meta.ok)throw fail("Не удалось загрузить список ресурсов озвучки.");
  const manifest=checkManifest(await meta.json());
  const entries=new Array(manifest.length);let index=0,received=0;
  const local=new AbortController(),abort=()=>local.abort(signal.reason||stopped());
  signal.addEventListener("abort",abort,{once:true});if(signal.aborted)abort();
  try{
   const download=async()=>{
    while(index<manifest.length){
     const at=index++,entry=manifest[at];
     entries[at]=[entry.name,await verifiedBytes(entry,local.signal,delta=>{
      received+=delta;report("Загрузка ресурсов "+Math.floor(received/TOTAL_BYTES*100)+"%");
     })];
    }
   };
   try{await Promise.all([download(),download(),download()]);}
   catch(error){local.abort(error);throw error;}
   signal.throwIfAborted();return entries;
  }finally{signal.removeEventListener("abort",abort);}
 }
 function makeWav(audio,rate){
  if(!(audio instanceof Float32Array)||rate!==24000||audio.length<2400||audio.length>MAX_SAMPLES)throw fail("Синтез вернул неподдерживаемый звук.");
  const bytes=new ArrayBuffer(44+audio.length*2),view=new DataView(bytes);
  const label=(at,value)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i));};
  label(0,"RIFF");view.setUint32(4,bytes.byteLength-8,true);label(8,"WAVEfmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  label(36,"data");view.setUint32(40,audio.length*2,true);
  let peak=0;
  for(let i=0;i<audio.length;i++){
   const sample=audio[i];if(!Number.isFinite(sample))throw fail("Синтез вернул повреждённый звук.");
   peak=Math.max(peak,Math.abs(sample));
   view.setInt16(44+i*2,Math.max(-1,Math.min(1,sample))*32767,true);
  }
  if(peak<.001)throw fail("Синтез не создал слышимую речь.");
  return {file:new File([bytes],"sirena-voice-ru.wav",{type:"audio/wav"}),duration:audio.length/rate};
 }
 async function synthesize(assets,text,voice,signal,report){
  const worker=new Worker(SCRIPT_URL);
  try{
   return await new Promise((resolve,reject)=>{
    let ready=false,finished=false;
    const finish=(error,value)=>{
     if(finished)return;finished=true;
     signal.removeEventListener("abort",abort);
     worker.onmessage=null;worker.onerror=null;
     if(error)reject(error);else resolve(value);
    };
    const abort=()=>finish(signal.reason||stopped());
    signal.addEventListener("abort",abort,{once:true});
    if(signal.aborted){abort();return;}
    worker.onerror=()=>finish(fail("Локальный синтез не удалось запустить."));
    worker.onmessage=({data})=>{
     if(finished||signal.aborted)return;
     try{
      if(data?.type==="status"&&!ready)report("Подготовка локальной модели…");
      else if(data?.type==="ready"&&!ready&&data.sampleRate===24000){
       ready=true;report("Синтез речи…");
       // The worker verified isolation before we send text. No network remains.
       worker.postMessage({type:"speak",id:1,text,voice,speed:1});
      }else if(data?.type==="sentence"&&ready)report("Синтез речи…");
      else if(data?.type==="done"&&ready&&data.id===1)finish(null,makeWav(data.audio,data.sampleRate));
      else if(data?.type==="error")finish(fail("Локальный синтез не завершён. Попробуйте более короткий текст или готовый аудиофайл."));
     }catch(error){finish(error);}
    };
    // Keep verified static bytes only for this open panel; send private copies
    // so terminating the worker releases its entire runtime before video render.
    const delivered=assets.map(([name,bytes])=>[name,bytes.slice(0)]);
    worker.postMessage({type:"load",assets:delivered},delivered.map(x=>x[1]));
   });
  }finally{worker.terminate();}
 }
 function createSession(){
  let assets=null,operation=null,disposed=false;
  const cancel=()=>{operation?.abort(stopped());operation=null;assets=null;};
  return {
   cancel,
   hasAssets:()=>Boolean(assets),
   dispose(){disposed=true;cancel();},
   async generate(text,voice,report){
    if(disposed||operation)throw fail("Сначала завершите текущий синтез.");
    const unsupported=availability();if(unsupported)throw fail(unsupported);
    if(!validScript(text)||![0,1].includes(voice))throw fail("Введите текст на русском: не больше 650 символов.");
    const controller=new AbortController(),signal=controller.signal;
    operation=controller;
    const timer=setTimeout(()=>controller.abort(fail("Время локального синтеза истекло.")),180000);
    try{
     if(!assets){
      const downloaded=await loadAssets(signal,report);
      signal.throwIfAborted();assets=downloaded;
     }
     const result=await synthesize(assets,text,voice,signal,report);
     signal.throwIfAborted();return result;
    }catch(error){
     if(operation===controller)assets=null;
     throw error;
    }finally{
     clearTimeout(timer);
     if(operation===controller)operation=null;
    }
   }
  };
 }
 function createPanel({root,anchor,canGenerate,onApply,videoDuration}){
  if(!root||!anchor)return null;
  const opener=document.createElement("button");
  opener.type="button";opener.id="cfRuNarrationOpen";opener.className="anim-tool-btn";
  opener.textContent="Озвучить текст";opener.setAttribute("aria-haspopup","dialog");opener.setAttribute("aria-controls","cfRuNarrationDialog");anchor.after(opener);
  const panel=document.createElement("dialog");
  panel.id="cfRuNarrationDialog";panel.className="cf-ru-narration";panel.setAttribute("aria-labelledby","cfRuNarrationTitle");
  panel.innerHTML='<div class="cf-ru-narration-head"><h2 id="cfRuNarrationTitle">Локальная озвучка · русский</h2><button type="button" id="cfRuNarrationClose" aria-label="Закрыть">×</button></div><p>Экспериментальный синтез на устройстве, без API и кредитов. При первом запуске загрузится около 60 МБ проверенных ресурсов. Они остаются в памяти только пока окно открыто. Текст никуда не отправляется.</p><label for="cfRuNarrationText">Текст для диктора</label><textarea id="cfRuNarrationText" maxlength="650" rows="4" placeholder="Введите готовый текст на русском…" aria-describedby="cfRuNarrationHint"></textarea><small id="cfRuNarrationHint">До 650 символов и 45 секунд. Синтетический голос; возможны ошибки произношения.</small><label for="cfRuNarrationVoice">Голос</label><select id="cfRuNarrationVoice"><option value="1">Мужской</option><option value="0">Женский</option></select><div class="cf-ru-narration-actions"><button type="button" id="cfRuNarrationGenerate">Создать озвучку</button><button type="button" id="cfRuNarrationStop" hidden>Остановить</button></div><p id="cfRuNarrationStatus" role="status" aria-live="polite"></p><section id="cfRuNarrationResult" hidden><audio id="cfRuNarrationAudio" controls preload="none"></audio><div class="cf-ru-narration-actions"><button type="button" id="cfRuNarrationApply">Добавить к видео</button><a id="cfRuNarrationDownload" download="sirena-voice-ru.wav">Скачать WAV</a><button type="button" id="cfRuNarrationDiscard">Удалить черновик</button></div></section><details><summary>Лицензии и данные</summary><p>Tiny-voca-ru (Evgeniy Chetvertkov), на основе tiny-voca (Muhammed Nazeem), модель и код Apache-2.0. Обучающий набор tiny-voca-ru, CC BY 4.0; голоса созданы из текстовых описаний и не являются записями реальных людей. RUAccent и ONNX Runtime: MIT. Pyodide: исходная лицензия MPL-2.0; дополнительные сведения и ссылки в <a href="./docs/RU-NARRATION-LICENSES.md" target="_blank" rel="noopener">уведомлении о лицензиях</a>.</p></details>';
  root.append(panel);
  if(typeof panel.showModal!=="function"){opener.disabled=true;opener.title="Этот браузер не поддерживает локальный синтез.";return {close(){}};}
  const el=id=>panel.querySelector("#"+id),text=el("cfRuNarrationText"),voice=el("cfRuNarrationVoice"),generate=el("cfRuNarrationGenerate"),stop=el("cfRuNarrationStop"),status=el("cfRuNarrationStatus"),result=el("cfRuNarrationResult"),audio=el("cfRuNarrationAudio"),download=el("cfRuNarrationDownload"),apply=el("cfRuNarrationApply");
  let session=null,revision=0,busy=false,candidate=null,candidateDuration=0,url=null;
  const clearPreview=()=>{
   audio.pause();audio.removeAttribute("src");audio.load();
   if(url)URL.revokeObjectURL(url);url=null;candidate=null;candidateDuration=0;
   download.removeAttribute("href");result.hidden=true;
  };
  function update(){
   const unsupported=availability();
   generate.textContent=session?.hasAssets()?"Создать озвучку":"Загрузить и озвучить";
   generate.disabled=busy||!!unsupported||!canGenerate()||!validScript(text.value.trim());
   stop.hidden=!busy;text.disabled=busy;voice.disabled=busy;
   apply.disabled=busy||!candidate||!canGenerate();
  }
  function reset(){
   revision++;session?.dispose();session=null;busy=false;clearPreview();
   text.value="";voice.value="1";status.textContent="";update();
  }
  function close(){
   reset();if(panel.open)panel.close();
  }
  opener.addEventListener("click",()=>{
   if(panel.open||!canGenerate())return;
   reset();session=createSession();status.textContent=availability();
   panel.showModal();text.focus();
  });
  el("cfRuNarrationClose").addEventListener("click",close);
  panel.addEventListener("cancel",event=>{event.preventDefault();close();});
  panel.addEventListener("close",()=>{if(!panel.open&&session)reset();});
  text.addEventListener("input",()=>{clearPreview();status.textContent=availability();update();});
  voice.addEventListener("change",()=>{clearPreview();update();});
  generate.addEventListener("click",async()=>{
   if(!session||busy||!canGenerate()||!validScript(text.value.trim())||availability())return;
   clearPreview();busy=true;const token=++revision,ownSession=session;update();
   const report=message=>{if(revision===token&&session===ownSession&&panel.open)status.textContent=message;};
   try{
    const out=await ownSession.generate(text.value.trim(),Number(voice.value),report);
    if(revision!==token||session!==ownSession||!panel.open||!canGenerate())return;
    candidate=out.file;candidateDuration=out.duration;url=URL.createObjectURL(candidate);
    audio.src=url;download.href=url;result.hidden=false;
    const target=videoDuration?.();
    status.textContent="Готово: "+out.duration.toFixed(1)+" сек. Прослушайте перед добавлением."+(Number.isFinite(target)&&out.duration>target+.1?" Озвучка длиннее выбранного видео; выберите более длинный ролик.":"");
   }catch(error){
    if(revision===token&&session===ownSession&&panel.open)status.textContent=error?.name==="AbortError"?"Остановлено":String(error?.message||"Локальный синтез не завершён.").slice(0,180);
   }finally{
    if(revision===token&&session===ownSession){busy=false;update();}
   }
  });
  stop.addEventListener("click",()=>{revision++;session?.dispose();session=createSession();busy=false;clearPreview();status.textContent="Остановлено";update();});
  apply.addEventListener("click",()=>{
   if(busy||!candidate||!canGenerate())return;
   const error=onApply(candidate,candidateDuration);
   if(error){status.textContent=error;return;}
   close();
  });
  el("cfRuNarrationDiscard").addEventListener("click",()=>{clearPreview();status.textContent="Черновик удалён.";update();});
  new MutationObserver(()=>{if(!root.classList.contains("active")&&panel.open)close();}).observe(root,{attributes:true,attributeFilter:["class"]});
  document.addEventListener("sirena-account-changing",close);
  window.addEventListener("pagehide",close);
  update();
  return {close};
 }
 // The existing manual panel keeps its own session. Storyboard review uses
 // one explicitly initiated synthesis with the exact same verified worker,
 // and releases both worker and static bytes before handing off the WAV.
 window.sirenaStoryboardNarration=Object.freeze({
  availability,
  async generate(text,voice,signal,report){
   signal.throwIfAborted();
   const session=createSession(),abort=()=>session.dispose();
   signal.addEventListener("abort",abort,{once:true});
   try{
    signal.throwIfAborted();
    const result=await session.generate(text,voice,report);
    signal.throwIfAborted();return result;
   }finally{signal.removeEventListener("abort",abort);session.dispose();}
  }
 });
 window.createSirenaRuNarrationPanel=createPanel;
})();
