"use strict";

function sirenaWorkspaceText(file){
 return file.encoding==="base64"?new TextDecoder("utf-8",{fatal:true}).decode(sirenaBase64ToBytes(file.content)):file.content;
}
function sirenaWorkspaceTextFile(path,mime=""){
 return /^(text\/|application\/(json|javascript|xml))/.test(mime)||/\.(html?|css|m?js|ts|tsx|jsx|json|md|txt|csv|xml|svg|py|lua|luau|sql|yml|yaml|toml|ini|sh|ps1|c|cpp|h|java|rs|go)$/i.test(path);
}
let sirenaWorkspaceEditorBaseline={path:"",content:"",record:null};
function sirenaWorkspaceEditorHasChanges(){
 const path=$("workspaceFilePath"), editor=$("workspaceFileContent");
 return !!path&&!!editor&&!editor.readOnly&&(path.value.trim()!==sirenaWorkspaceEditorBaseline.path||editor.value!==sirenaWorkspaceEditorBaseline.content);
}
function sirenaWorkspaceCanLeaveEditor(){
 return !sirenaWorkspaceEditorHasChanges()||confirm("Есть несохранённые изменения. Продолжить без сохранения?");
}
function sirenaWorkspaceEditorSelect(file,path=file?.path||""){
 if(typeof clearSirenaWorkspaceDiff==="function")clearSirenaWorkspaceDiff();
 if(typeof clearSirenaManualGameCheck==="function")clearSirenaManualGameCheck();
 if(typeof clearSirenaWorkspacePatchUndo==="function")clearSirenaWorkspacePatchUndo();
 if(typeof resetSirenaWorkspacePatch==="function")resetSirenaWorkspacePatch();
 sirenaWorkspaceSelected=path;
 $("workspaceFilePath").value=path;
 const editor=$("workspaceFileContent");
 editor.readOnly=false;
 try{editor.value=file?sirenaWorkspaceTextFile(file.path,file.mime_type)||file.encoding!=="base64"?sirenaWorkspaceText(file):file.content:"";}
 catch(_){editor.value=file.content;editor.readOnly=true;}
 if(file?.encoding==="base64"&&!sirenaWorkspaceTextFile(file.path,file.mime_type))editor.readOnly=true;
 $("workspaceSaveFile").disabled=editor.readOnly;
 sirenaWorkspaceEditorBaseline={path,content:editor.value,record:file?JSON.stringify(file):null};
 renderSirenaWorkspace();
 if(editor.readOnly)setSirenaWorkspaceStatus("Бинарный файл: доступен для скачивания; редактирование отключено.");
}
function renderSirenaWorkspace(){
 if(typeof refreshSirenaWorkspaceDiff==="function")refreshSirenaWorkspaceDiff();
 if(typeof refreshSirenaManualGameCheck==="function")refreshSirenaManualGameCheck();
 if(typeof refreshSirenaWorkspacePatchUndo==="function")refreshSirenaWorkspacePatchUndo();
 const projectZip=$("workspaceDownloadProjectZip");if(projectZip)projectZip.disabled=!sirenaWorkspaceProjectRoot(sirenaWorkspaceSelected);
 renderSirenaWorkspaceTree();
}
function sirenaWorkspacePathQuery(value){
 return String(value||"").trim().replace(/\\/g,"/").toLowerCase();
}
let sirenaWorkspaceTreeRetry=null;
function sirenaWorkspaceTreeAuthPending(){
 return !!authInitPromise||!!(sirenaAuth&&sirenaLocalWorkspaceUid===null&&$("accountSyncStatus")?.dataset.state==="working");
}
function cancelSirenaWorkspaceTreeRetry(){
 sirenaWorkspaceTreeRetry?.observer?.disconnect();sirenaWorkspaceTreeRetry=null;
}
function deferSirenaWorkspaceTree(scope,epoch){
 if(sirenaWorkspaceTreeRetry?.scope===scope&&sirenaWorkspaceTreeRetry?.epoch===epoch)return;
 cancelSirenaWorkspaceTreeRetry();
 const pending={scope,epoch,observer:null};sirenaWorkspaceTreeRetry=pending;
 const settled=()=>{
  if(sirenaWorkspaceTreeRetry!==pending)return;
  if(scope!==sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)||epoch!==sirenaWorkspaceSessionToken()){cancelSirenaWorkspaceTreeRetry();return;}
  if(sirenaWorkspaceTreeAuthPending())return;
  cancelSirenaWorkspaceTreeRetry();renderSirenaWorkspaceTree();
 };
 const status=$("accountSyncStatus");
 if(status){pending.observer=new MutationObserver(settled);pending.observer.observe(status,{attributes:true,attributeFilter:["data-state"]});}
 if(authInitPromise)void Promise.resolve(authInitPromise).catch(()=>{}).then(settled);
}
// A search only rebuilds visible path rows. Never select or read an editor
// file, modify the draft, invoke project tools, or persist the search query.
function renderSirenaWorkspaceTree(resetScroll=false){
 const list=$("workspaceFileList");if(!list)return;
 const scope=sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch=sirenaWorkspaceSessionToken();
 const current=()=>scope===sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)&&epoch===sirenaWorkspaceSessionToken()&&
  !sirenaWorkspaceTreeAuthPending()&&(sirenaAuth?.currentUser?.uid||null)===sirenaLocalWorkspaceUid;
 if(!current()){
  list.replaceChildren();if($("workspaceFileCount"))$("workspaceFileCount").textContent="Подключается аккаунт…";
  if(sirenaWorkspaceTreeAuthPending())deferSirenaWorkspaceTree(scope,epoch);
  return;
 }
 cancelSirenaWorkspaceTreeRetry();
 const query=sirenaWorkspacePathQuery($("workspaceFileSearch")?.value);
 const files=query?sirenaWorkspaceFiles.filter(file=>file.path.toLowerCase().includes(query)):sirenaWorkspaceFiles;
 const focusPath=document.activeElement?.dataset.workspacePath,previousScroll=list.scrollTop;
 list.replaceChildren();
 const count=$("workspaceFileCount"),total=sirenaWorkspaceFiles.length,last=total%10,teens=total%100>=11&&total%100<=14;
 if(count)count.textContent=query?"Показано "+files.length+" из "+total+(!teens&&last===1?" файла":" файлов"):total+" "+(!teens&&last===1?"файл":!teens&&last>=2&&last<=4?"файла":"файлов");
 if(!files.length){
  const empty=document.createElement("p");empty.className="settings-help";empty.textContent=query?"Файлы по этому запросу не найдены.":"Пока нет файлов проекта.";list.appendChild(empty);return;
 }
 const tree={folders:new Map(),files:[]};
 files.slice().sort((a,b)=>a.path.localeCompare(b.path)).forEach(file=>{
  const parts=file.path.split("/");let node=tree;
  parts.forEach((part,index)=>{if(index===parts.length-1)node.files.push({name:part,path:file.path,file});else{if(!node.folders.has(part))node.folders.set(part,{folders:new Map(),files:[]});node=node.folders.get(part);}});
 });
 const draw=(node,depth)=>{
  for(const [folder,child] of node.folders){const heading=document.createElement("div");heading.textContent="▸ "+folder+"/";heading.style.cssText="padding:6px 8px 3px "+(depth*12+4)+"px;color:var(--muted);font-size:12px;font-weight:650;overflow-wrap:anywhere";list.appendChild(heading);draw(child,depth+1);}
  for(const entry of node.files){
   const button=document.createElement("button");button.type="button";button.className="option";button.style.cssText="text-align:left;overflow-wrap:anywhere;padding-left:"+(depth*12+12)+"px";
   button.textContent=(entry.path===sirenaWorkspaceSelected?"▸ ":"  ")+entry.name;button.title=entry.path;button.dataset.workspacePath=entry.path;
   button.setAttribute("aria-label",entry.path);button.setAttribute("aria-pressed",String(entry.path===sirenaWorkspaceSelected));
   button.onclick=()=>{if(!button.isConnected||!current()||!sirenaWorkspaceCanLeaveEditor()||!current())return;sirenaWorkspaceEditorSelect(entry.file);};
   list.appendChild(button);if(focusPath===entry.path)button.focus({preventScroll:true});
  }
 };
 draw(tree,0);list.scrollTop=resetScroll?0:previousScroll;
}
function setSirenaWorkspaceStatus(m,err=false){const e=$("workspaceStatus");if(e){e.textContent=m;e.style.color=err?"#ff8290":"var(--muted)";}}
function sirenaWorkspaceResolveAsset(path,reference,files=sirenaWorkspaceFiles){
 if(!reference||/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(reference))return null;
 const parts=path.split("/");parts.pop();
 for(const raw of reference.split(/[?#]/,1)[0].split("/")){
  let segment;try{segment=decodeURIComponent(raw);}catch(_){return null;}
  if(/[\\/\x00-\x1f\x7f]/.test(segment))return null;
  if(segment==="."||!segment)continue;if(segment===".."){if(!parts.length)return null;parts.pop();}else parts.push(segment);
 }
 const resolved=parts.join("/");return files.find(f=>f.path===resolved)||null;
}
function sirenaWorkspaceAssetUrl(file,mime){
 const bytes=file.encoding==="base64"?sirenaBase64ToBytes(file.content):new TextEncoder().encode(file.content);
 let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return "data:"+mime+";base64,"+btoa(binary);
}
// Inline local images/fonts referenced relative to their stylesheet, not the HTML.
 // Leave remote URLs unchanged so the sandbox CSP controls them, and never fetch them.
function sirenaWorkspaceCssText(file,files=sirenaWorkspaceFiles){
 const css=sirenaWorkspaceText(file);
 return css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)'"]+))\s*\)/gi,(match,a,b,c)=>{
  const local=sirenaWorkspaceResolveAsset(file.path,a??b??c,files);
  if(!local)return match;
  const mime=sirenaMimeForName(local.path);
  if(!/^(image\/|font\/)/.test(mime)&&!/[.](woff2?|ttf|otf)$/i.test(local.path))return match;
  const type=/[.]woff2$/i.test(local.path)?"font/woff2":/[.]woff$/i.test(local.path)?"font/woff":/[.]ttf$/i.test(local.path)?"font/ttf":/[.]otf$/i.test(local.path)?"font/otf":mime;
  return 'url("'+sirenaWorkspaceAssetUrl(local,type)+'")';
 });
}
function sirenaWorkspaceStylesheetUrl(file,files=sirenaWorkspaceFiles){
 return sirenaWorkspaceAssetUrl({content:sirenaWorkspaceCssText(file,files),encoding:"utf8"},"text/css");
}
function sirenaWorkspacePreviewDocument(file,bootstrap="",options={}){
 // A reopened whole-workspace ZIP can contain an older imported project.
 // Use its deepest named boundary so reopening does not expose old siblings.
 const importedRoot=sirenaWorkspaceProjectRoot(file.path);
 const files=options.files||(importedRoot?sirenaWorkspaceFiles.filter(asset=>asset.path.startsWith(importedRoot)):sirenaWorkspaceFiles);
 const cdn=!options.artifact&&!options.localOnly&&$("workspacePreviewCdn")?.checked?" https://cdn.jsdelivr.net https://unpkg.com":"";
 const doc=new DOMParser().parseFromString(sirenaWorkspaceText(file),"text/html");
 for(const el of doc.querySelectorAll("base,iframe,object,embed,meta[http-equiv]"))el.remove();
 // Sandbox isolates the parent, but an iframe can still navigate itself.
 // Disable ordinary page links and pings (CSP connect-src does not cover navigation).
 // Generated JS is not trusted; do not treat this preview as a network firewall.
 for(const el of doc.querySelectorAll("a,area")){
  const href=el.getAttribute("href");
  el.removeAttribute("ping");el.removeAttribute("target");
  if(href&&!href.startsWith("#")){el.removeAttribute("href");el.setAttribute("aria-disabled","true");el.setAttribute("title","Переход на другую страницу отключён в предпросмотре.");}
 }
 for(const el of doc.querySelectorAll("[ping]"))el.removeAttribute("ping");
 for(const el of doc.querySelectorAll("link"))if(!el.relList.contains("stylesheet"))el.remove();
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";
 policy.content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline' data:"+cdn+"; script-src 'unsafe-inline' data:"+cdn+"; connect-src 'none'; worker-src "+(options.artifact||options.localOnly?"'none'":"blob:")+"; font-src data:"+cdn+"; form-action 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'";
 doc.head.prepend(policy);
 if(bootstrap){const script=doc.createElement("script");script.textContent=bootstrap;policy.after(script);}
 for(const el of doc.querySelectorAll("style,[style]")){
  if(el.tagName==="STYLE")el.textContent=sirenaWorkspaceCssText({path:file.path,content:el.textContent,encoding:"utf8"},files);
  if(el.hasAttribute("style"))el.setAttribute("style",sirenaWorkspaceCssText({path:file.path,content:el.getAttribute("style"),encoding:"utf8"},files));
 }
 const used=new Set(),counts={css:0,js:0},explicitCss=!!doc.querySelector("link[rel~='stylesheet'][href]"),explicitJs=!!doc.querySelector("script[src]");
 for(const el of doc.querySelectorAll("script[src],link[rel~='stylesheet'][href],img[src],audio[src],video[src],source[src]")){
  const attr=el.tagName==="LINK"?"href":"src",value=el.getAttribute(attr),local=sirenaWorkspaceResolveAsset(file.path,value,files);
  if(!local)continue;
  const kind=el.tagName==="LINK"?"css":el.tagName==="SCRIPT"?"js":"";
  const mime=kind==="css"?"text/css":kind==="js"?"text/javascript":sirenaMimeForName(local.path);
  el.setAttribute(attr,kind==="css"?sirenaWorkspaceStylesheetUrl(local,files):sirenaWorkspaceAssetUrl(local,mime));used.add(local.path);if(kind)counts[kind]++;
 }
 // Legacy workspace pages may not explicitly reference their sibling CSS/JS.
 const dir=file.path.includes("/")?file.path.slice(0,file.path.lastIndexOf("/")+1):"";
 for(const asset of files){
  if(asset.path===file.path||used.has(asset.path)||!asset.path.startsWith(dir)||asset.path.slice(dir.length).includes("/"))continue;
  if(/\.css$/i.test(asset.path)&&!explicitCss){const el=doc.createElement("link");el.rel="stylesheet";el.href=sirenaWorkspaceStylesheetUrl(asset,files);doc.head.appendChild(el);counts.css++;}
  else if(/\.js$/i.test(asset.path)&&!explicitJs){const el=doc.createElement("script");el.src=sirenaWorkspaceAssetUrl(asset,"text/javascript");doc.body.appendChild(el);counts.js++;}
 }
 return{html:"<!doctype html>"+doc.documentElement.outerHTML,...counts};
}
function sirenaWorkspacePreview(path,draft){
 const p=String(path||"").trim(),isDraft=typeof draft==="string";
 if(isDraft&&(!sirenaWorkspaceValidPath(p)||!/\.html?$/i.test(p)||draft.length>SIRENA_WORKSPACE_MAX_TOTAL))throw Error("Для предпросмотра черновика нужен корректный HTML-путь и текст до 300 000 символов.");
 const f=isDraft?{path:p,content:draft,encoding:"utf8"}:sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw Error("HTML-файл не найден в Workspace: "+p);
 const preview=sirenaWorkspacePreviewDocument(f);
 $("workspacePreviewFrame")?.remove();
 const frame=document.createElement("iframe");frame.id="workspacePreviewFrame";
 frame.title="SIRENA HTML Preview";frame.setAttribute("sandbox","allow-scripts");frame.setAttribute("referrerpolicy","no-referrer");frame.style.cssText="width:100%;height:420px;border:1px solid var(--border);border-radius:12px;margin-top:12px;background:#fff";
 let firstLoad=true;
 frame.addEventListener("load",()=>{if(firstLoad){firstLoad=false;return;}if(frame.isConnected){frame.remove();setSirenaWorkspaceStatus("Предпросмотр закрылся: код попытался открыть другую страницу.",true);}});
 frame.srcdoc=preview.html;$("sirenaFileWorkspace").appendChild(frame);
 setSirenaWorkspaceStatus("Предпросмотр: "+p+(isDraft?" · черновик, не сохранён":"")+($("workspacePreviewCdn")?.checked?" · CDN jsDelivr/unpkg разрешены.":" · локальные ресурсы; CDN отключены."));
 return{success:true,path:p,css_files:preview.css,js_files:preview.js,isolated:true,draft:isDraft};
}
function initSirenaWorkspaceUI(){
 const root=$("sirenaFileWorkspace");if(!root||root.dataset.ready)return;root.dataset.ready="1";
 const path=$("workspaceFilePath"),editor=$("workspaceFileContent"),status=$("workspaceStatus");
 const search=$("workspaceFileSearch");
 search?.addEventListener("input",()=>renderSirenaWorkspaceTree(true));
 document.addEventListener("sirena-account-changing",()=>{
  // Do not rebuild from the old account's records during the transition.
  cancelSirenaWorkspaceTreeRetry();
  if(search)search.value="";
  $("workspaceFileList")?.replaceChildren();
  if($("workspaceFileCount"))$("workspaceFileCount").textContent="0 файлов";
 });
 const cdnLabel=document.createElement("label");cdnLabel.className="settings-help";cdnLabel.style.cssText="display:flex;gap:8px;align-items:center;flex-wrap:wrap";const cdnInput=document.createElement("input");cdnInput.type="checkbox";cdnInput.id="workspacePreviewCdn";cdnInput.addEventListener("change",()=>{if(!cdnInput.checked){$("workspacePreviewFrame")?.remove();setSirenaWorkspaceStatus("CDN отключены. Открой предпросмотр заново.");}});cdnLabel.append(cdnInput,document.createTextNode("Разрешить CDN jsDelivr/unpkg (только доверенный код). Предпросмотр изолирован от SIRENA, но не является сетевой песочницей; не запускай чужой код с секретами."));status.before(cdnLabel);
 path.setAttribute("aria-label","Путь файла");editor.setAttribute("aria-label","Содержимое файла");status.setAttribute("aria-live","polite");
 $("workspaceNewFile").onclick=()=>{
  const p=prompt("Путь нового файла, например src/main.js");if(!p)return;
  if(!sirenaWorkspaceValidPath(p))return setSirenaWorkspaceStatus("Некорректный путь.",true);
  if(!sirenaWorkspaceCanLeaveEditor())return;
  sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(x=>x.path===p),p);editor.focus();
 };
 $("workspaceSaveFile").onclick=()=>{
  try{const p=path.value.trim();if(editor.readOnly)throw Error("Бинарный файл нельзя редактировать.");
   const existing=sirenaWorkspaceFiles.find(x=>x.path===p);
   // A different device or an agent may have updated this record since opening it.
   if(existing&&(p!==sirenaWorkspaceEditorBaseline.path||JSON.stringify(existing)!==sirenaWorkspaceEditorBaseline.record)&&!confirm("Файл "+p+" уже существует или изменён после открытия. Заменить его текущим текстом?"))return;
   const r=sirenaWorkspaceOperation({operation:"write",path:p,content:editor.value,encoding:"utf8",mime_type:sirenaMimeForName(p)},{ui:true});
   sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(x=>x.path===p));setSirenaWorkspaceStatus("Сохранено "+p+" ("+r.size+" символов)");
  }catch(e){setSirenaWorkspaceStatus(e.message,true);}
 };
 editor.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();$("workspaceSaveFile").click();}});
 $("workspaceDeleteFile").onclick=()=>{const p=path.value.trim();if(!p||!sirenaWorkspaceCanLeaveEditor()||!confirm("Удалить "+p+"?"))return;try{sirenaWorkspaceOperation({operation:"delete",path:p});sirenaWorkspaceEditorSelect(null);setSirenaWorkspaceStatus("Удалено.");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 $("workspaceDownloadFile").onclick=()=>{
  try{const p=path.value.trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p);if(!f)throw Error("Файл не найден. Сначала сохрани его.");
   if(sirenaWorkspaceEditorHasChanges()&&!confirm("Есть несохранённый черновик. Скачать сохранённую версию?"))return;
   const bytes=f.encoding==="base64"?sirenaBase64ToBytes(f.content):new TextEncoder().encode(f.content),u=URL.createObjectURL(new Blob([bytes],{type:f.mime_type||sirenaMimeForName(p)})),a=document.createElement("a");a.href=u;a.download=p.split("/").pop();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
   setSirenaWorkspaceStatus("Скачивание: "+p);
  }catch(e){setSirenaWorkspaceStatus(e.message,true);}
 };
 $("workspacePreviewFile").onclick=()=>{try{sirenaWorkspacePreview(path.value.trim(),sirenaWorkspaceEditorHasChanges()&&!editor.readOnly?editor.value:undefined);}catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 $("workspaceDownloadZip").onclick=()=>{try{if(sirenaWorkspaceEditorHasChanges()&&!confirm("Есть несохранённый черновик. Собрать ZIP из сохранённых файлов?"))return;sirenaWorkspaceBuildZip("sirena-workspace.zip");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 const attachText=document.createElement("button");attachText.type="button";attachText.className="option";attachText.id="workspaceAttachText";attachText.textContent="В чат текст";
 attachText.title="Прикрепить видимый текст или выделенный фрагмент, включая черновик. Общий лимит 6 000 символов; снимок не обновляется автоматически. Проверь, нет ли секретов. Отправка только по кнопке в чате.";
 $("workspacePreviewFile").after(attachText);
 attachText.onclick=()=>{try{attachSirenaWorkspaceEditorText();}catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 if(typeof initSirenaWorkspacePatchUI==="function")initSirenaWorkspacePatchUI(attachText);
 if(typeof initSirenaWorkspaceDiffUI==="function")initSirenaWorkspaceDiffUI($("workspaceSaveFile"));
 if(typeof initSirenaManualGameCheck==="function")initSirenaManualGameCheck($("workspacePreviewFile"));
 const projectZip=document.createElement("button");projectZip.type="button";projectZip.className="option";projectZip.id="workspaceDownloadProjectZip";projectZip.textContent="ZIP проекта";projectZip.disabled=true;
 $("workspaceDownloadZip").after(projectZip);
 projectZip.onclick=()=>{try{
  const root=sirenaWorkspaceProjectRoot(sirenaWorkspaceSelected);if(!root)throw Error("Выбери файл импортированного проекта.");
  if(sirenaWorkspaceEditorHasChanges()&&!confirm("Есть несохранённый черновик. Собрать ZIP из сохранённых файлов?"))return;
  sirenaWorkspaceBuildZip(root.split("/").filter(Boolean).at(-1)+".zip",sirenaWorkspaceFiles.filter(file=>file.path.startsWith(root)).map(file=>file.path),root);
 }catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 const uploadButton=$("workspaceUploadFile"),uploadInput=$("workspaceUploadInput");
 const zipInput=document.createElement("input"),zipButton=document.createElement("button");
 zipInput.type="file";zipInput.accept=".zip,application/zip";zipInput.id="workspaceZipInput";zipInput.hidden=true;
 zipButton.type="button";zipButton.className="option";zipButton.textContent="Импорт ZIP SIRENA";zipButton.id="workspaceImportZip";
 uploadButton.after(zipButton,zipInput);zipButton.onclick=()=>zipInput.click();
 let zipToken=null;
 zipInput.onchange=async()=>{
  const file=zipInput.files?.[0];zipInput.value="";
  if(!file||zipToken)return;
  const token=zipToken={},scope=sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch=sirenaWorkspaceSessionToken();
  const current=()=>zipToken===token&&scope===sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)&&epoch===sirenaWorkspaceSessionToken();
  zipButton.disabled=true;
  try{
   if(file.size>1500000)throw Error("Лимит ZIP 1,5 МБ; распакуй больший архив вне SIRENA.");
   const files=sirenaReadStoredZip(new Uint8Array(await file.arrayBuffer()));
   if(!current()||!sirenaWorkspaceCanLeaveEditor())return;
   const imported=sirenaWorkspaceImportArtifacts(files,SIRENA_WORKSPACE_MAX_FILES);
   $("workspacePreviewFrame")?.remove();sirenaWorkspaceEditorSelect(imported.entry);
   setSirenaWorkspaceStatus("Импортировано файлов: "+imported.count+" · "+imported.folder+"/.");
  }catch(e){if(current())setSirenaWorkspaceStatus(e.message,true);}
  finally{if(current()){zipToken=null;zipButton.disabled=false;}}
 };
 document.addEventListener("sirena-account-changing",()=>{zipToken=null;zipInput.value="";zipButton.disabled=false;});
 uploadButton.onclick=()=>uploadInput.click();
 // Native directory picker where supported; preserve the entire relative tree.
 const folderInput=document.createElement("input");
 let folderButton=null,activeUpload=null;
 if("webkitdirectory" in folderInput){
  folderInput.type="file";folderInput.multiple=true;folderInput.webkitdirectory=true;folderInput.hidden=true;folderInput.id="workspaceFolderInput";
  folderButton=document.createElement("button");folderButton.type="button";folderButton.className="option";folderButton.id="workspaceUploadFolder";folderButton.textContent="Папка";folderButton.onclick=()=>folderInput.click();
  uploadButton.after(folderButton,folderInput);
 }
 const setUploading=busy=>{uploadButton.disabled=busy;if(folderButton)folderButton.disabled=busy;};
 const uploadFiles=async e=>{
  if(activeUpload){e.target.value="";return;}
  let added=0,errors=[];const scope=sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch=sirenaWorkspaceSessionToken(),token={};
  activeUpload=token;
  const isCurrent=()=>activeUpload===token&&scope===sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)&&epoch===sirenaWorkspaceSessionToken();
  const input=e.target;
  const files=Array.from(input.files||[]);input.value="";
  setUploading(true);
  for(const f of files){
   if(!isCurrent())break;
   try{
    const relative=f.webkitRelativePath||f.name;
    if(!sirenaWorkspaceValidPath(relative))throw Error("Некорректный путь: "+relative);
    if(f.size>200000)throw Error("лимит 200 КБ; используйте большие локальные файлы");
    const initial=sirenaWorkspaceFiles.find(x=>x.path===relative);
    if(initial&&!confirm("Заменить "+relative+"?"))continue;
    const bytes=new Uint8Array(await f.arrayBuffer()),mime=f.type||sirenaMimeForName(relative);
    let content,encoding="base64";
    if(sirenaWorkspaceTextFile(relative,mime)){try{content=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);encoding="utf8";}catch(_){}}
    if(content===undefined){let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));content=btoa(binary);}
    if(!isCurrent())break;
    const current=sirenaWorkspaceFiles.find(x=>x.path===relative);
    if(current!==initial&&current&&!confirm("Файл "+relative+" изменён во время загрузки. Заменить?"))continue;
    sirenaWorkspaceOperation({operation:"write",path:relative,content,encoding,mime_type:mime},{ui:true});added++;
   }catch(x){errors.push(f.name+": "+x.message);}
  }
  if(!isCurrent())return;activeUpload=null;setUploading(false);setSirenaWorkspaceStatus("Загружено файлов: "+added+(errors.length?". "+errors.join("; "):""),!!errors.length);
 };
 uploadInput.onchange=uploadFiles;if(folderButton)folderInput.onchange=uploadFiles;
 document.addEventListener("sirena-account-changing",()=>{activeUpload=null;uploadInput.value="";folderInput.value="";setUploading(false);});
 sirenaWorkspaceLoad();
}
