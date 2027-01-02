"use strict";

async function sirenaLargeFileSave(file,signal,scope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB)){
 if(!(file instanceof File))throw Error("Некорректный файл.");if(file.size>SIRENA_LARGE_MAX_FILE)throw Error("Максимальный размер одного файла — 1 ГБ.");
 const db=await sirenaLargeDb(scope),id=(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2));
 if(navigator.storage&&navigator.storage.persist){try{await navigator.storage.persist();}catch(_){}}if(navigator.storage&&navigator.storage.estimate){try{const quota=await navigator.storage.estimate();const free=Math.max(0,Number(quota.quota||0)-Number(quota.usage||0));if(quota.quota&&free<file.size)throw Error("Недостаточно свободного места браузера для файла. Доступно примерно "+formatFileSize(free)+".");}catch(e){if(String(e.message||"").includes("Недостаточно свободного места"))throw e;}}
 const meta={id,name:file.name,size:file.size,mime_type:file.type||sirenaMimeForName(file.name),created_at:new Date().toISOString(),updated_at:new Date().toISOString(),complete:true,chunk_count:0,blob:file};
 await requestSirenaLargeStore(db,"files","put",meta,signal);return{id,name:file.name,size:file.size,mime_type:meta.mime_type};
}
function requestSirenaLargeStore(db,store,method,value,signal){
 return new Promise((resolve,reject)=>{
  signal?.throwIfAborted();
  const tx=db.transaction(store,"readwrite"),r=tx.objectStore(store)[method](value);
  const cancel=()=>{try{tx.abort();}catch(_){}};
  const cleanup=()=>signal?.removeEventListener("abort",cancel);
  signal?.addEventListener("abort",cancel,{once:true});
  tx.oncomplete=()=>{cleanup();resolve(r.result);};
  tx.onerror=()=>{cleanup();reject(tx.error||r.error);};
  tx.onabort=()=>{cleanup();reject(tx.error||Error("Операция IndexedDB отменена."));};
 });
}
// Reuse one File Transfer metadata snapshot for both rows and logical size.
// A later render or account switch invalidates pending/old list actions.
let sirenaLargeListVersion=0,sirenaLargeHadFiles=false;
function sirenaLargeListedSize(file){
 return Number.isSafeInteger(file?.size)&&file.size>=0&&file.size<=SIRENA_LARGE_MAX_FILE?file.size:null;
}
function sirenaLargeListCompact(files){
 let bytes=0,unknown=0;
 for(const file of files){
  const size=sirenaLargeListedSize(file);
  if(size===null||!Number.isSafeInteger(bytes+size))unknown++;
  else bytes+=size;
 }
 return files.length+" · "+(unknown?"не менее ":"")+formatFileSize(bytes)+(unknown?" · неизвестный размер: "+unknown:"");
}
function sirenaLargeListSummary(files){
 return "Локальные файлы: "+sirenaLargeListCompact(files)+" (сумма размеров файлов, не свободное место на диске).";
}
async function renderSirenaLargeFiles(){
 const root=$("sirenaLargeFiles"),summary=$("sirenaLargeSummary"),disclosure=$("sirenaLargeDisclosure"),shortStatus=$("sirenaLargeDisclosureStatus");if(!root)return;
 const scope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB),epoch=sirenaWorkspaceSessionToken(),version=++sirenaLargeListVersion;
 const sameScope=()=>version===sirenaLargeListVersion&&scope===sirenaWorkspaceStorageKey(SIRENA_LARGE_DB)&&epoch===sirenaWorkspaceSessionToken();
 const current=()=>sameScope()&&!authInitPromise&&(sirenaAuth?.currentUser?.uid||null)===sirenaLocalWorkspaceUid&&
  !(sirenaAuth&&sirenaLocalWorkspaceUid===null&&$("accountSyncStatus")?.dataset.state==="working");
 if(summary)summary.textContent="";
 if(shortStatus){shortStatus.textContent="Обновляю…";shortStatus.removeAttribute("title");}
 root.textContent="Обновляю список локальных файлов…";
 if(!current()){
  root.textContent="Подключается аккаунт. Открой Мастерскую после подключения.";
  if(shortStatus)shortStatus.textContent="Подключение…";
  // If SDK initialization was pending, retry just once after it settles,
  // only in the same scope and only while a file panel is still open.
  const pending=authInitPromise;
  if(pending)void Promise.resolve(pending).catch(()=>{}).then(()=>{
   if(current()&&($("toolsView")?.classList.contains("active")||($("extensionsView")?.classList.contains("active")&&$("pluginsPane")?.classList.contains("active"))))void renderSirenaLargeFiles();
  });
  return;
 }
 try{
  const db=await sirenaLargeDb(scope);if(!current())return;
  const files=await new Promise((resolve,reject)=>{
   const r=db.transaction("files","readonly").objectStore("files").getAll();
   r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);
  });
  if(!current())return;
  root.replaceChildren();const full=sirenaLargeListSummary(files);if(summary)summary.textContent=full;
  if(shortStatus){shortStatus.textContent=sirenaLargeListCompact(files);shortStatus.title=full;}
  // Reveal actual existing media when first found, but keep an empty workspace
  // compact and respect manual folding during subsequent list refreshes.
  if(files.length&&!sirenaLargeHadFiles&&disclosure)disclosure.open=true;
  sirenaLargeHadFiles=files.length>0;
  if(!files.length){root.textContent="Больших локальных файлов пока нет.";return;}
  for(const f of files){
   const row=document.createElement("div");row.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px;border:1px solid var(--border);border-radius:9px";
   const label=document.createElement("span");label.style.cssText="flex:1;min-width:160px;overflow-wrap:anywhere";
   const size=sirenaLargeListedSize(f);label.textContent=f.name+" · "+(size===null?"размер неизвестен":formatFileSize(size));
   const dl=document.createElement("button");dl.className="option";dl.type="button";dl.textContent="Скачать";
   dl.onclick=()=>{if(current())sirenaLargeFileOperation({operation:"download",id:f.id}).catch(e=>{if(current())setSirenaLargeStatus(e.message,true);});};
   const del=document.createElement("button");del.className="option";del.type="button";del.textContent="Удалить";
   del.onclick=async()=>{if(!current()||!confirm("Удалить локальный файл "+f.name+"?")||!current())return;sirenaLargeFileOperation({operation:"delete",id:f.id}).catch(e=>{if(current())setSirenaLargeStatus(e.message,true);});};
   row.append(label,dl,del);root.appendChild(row);
  }
 }catch(e){if(!current())return;if(summary)summary.textContent="";if(shortStatus){shortStatus.textContent="Недоступно";shortStatus.removeAttribute("title");}if(disclosure)disclosure.open=true;root.textContent="Локальное хранилище недоступно: "+e.message;}
}
document.addEventListener("sirena-account-changing",()=>{
 sirenaLargeListVersion++;sirenaLargeHadFiles=false;
 const disclosure=$("sirenaLargeDisclosure"),shortStatus=$("sirenaLargeDisclosureStatus");
 if(disclosure)disclosure.open=false;if(shortStatus){shortStatus.textContent="Локально";shortStatus.removeAttribute("title");}
 $("sirenaLargeSummary")?.replaceChildren();
 $("sirenaLargeFiles")?.replaceChildren();
});
function setSirenaLargeStatus(message,error=false){const el=$("sirenaLargeStatus");if(el){el.textContent=message;el.style.color=error?"#ff8290":"var(--muted)";}}
function initSirenaLargeFiles(){
 const input=$("sirenaLargeInput"),button=$("sirenaLargeUpload");
 if(!input||!button||button.dataset.ready)return;
 button.dataset.ready="1";button.onclick=()=>input.click();
 let active=null;
 document.addEventListener("sirena-account-changing",()=>{
  active?.abort();active=null;button.disabled=false;input.value="";
 });
 input.onchange=async()=>{
  if(active)return;
  const files=Array.from(input.files||[]),scope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB),epoch=sirenaWorkspaceSessionToken();
  input.value="";if(!files.length)return;
  const controller=new AbortController();active=controller;button.disabled=true;
  const current=()=>active===controller&&epoch===sirenaWorkspaceSessionToken()&&scope===sirenaWorkspaceStorageKey(SIRENA_LARGE_DB);
  let saved=0;
  try{
   for(let i=0;i<files.length;i++){
    if(!current())return;
    setSirenaLargeStatus("Сохранение "+files[i].name+" · "+(i+1)+"/"+files.length);
    await sirenaLargeFileSave(files[i],controller.signal,scope);saved++;
   }
   if(current())setSirenaLargeStatus("Сохранено файлов: "+saved+" · локально на этом устройстве");
  }catch(e){if(current())setSirenaLargeStatus((saved?"Сохранено: "+saved+". ":"")+e.message,true);}
  finally{
   if(current()){active=null;button.disabled=false;await renderSirenaLargeFiles();}
  }
 };
 renderSirenaLargeFiles();
}
