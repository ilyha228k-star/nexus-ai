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
 const list=$("workspaceFileList");if(!list)return;
 const focusPath=document.activeElement?.dataset.workspacePath;
 list.replaceChildren();
 const count=$("workspaceFileCount");if(count)count.textContent=sirenaWorkspaceFiles.length+" файлов";
 if(!sirenaWorkspaceFiles.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Пока нет файлов проекта.";list.appendChild(empty);return;}
 const tree={folders:new Map(),files:[]};
 sirenaWorkspaceFiles.slice().sort((a,b)=>a.path.localeCompare(b.path)).forEach(file=>{
  const parts=file.path.split("/");let node=tree;
  parts.forEach((part,index)=>{if(index===parts.length-1)node.files.push({name:part,path:file.path,file});else{if(!node.folders.has(part))node.folders.set(part,{folders:new Map(),files:[]});node=node.folders.get(part);}});
 });
 const draw=(node,depth)=>{
  for(const [folder,child] of node.folders){const heading=document.createElement("div");heading.textContent="▸ "+folder+"/";heading.style.cssText="padding:6px 8px 3px "+(depth*12+4)+"px;color:var(--muted);font-size:12px;font-weight:650;overflow-wrap:anywhere";list.appendChild(heading);draw(child,depth+1);}
  for(const entry of node.files){
   const button=document.createElement("button");button.type="button";button.className="option";button.style.cssText="text-align:left;overflow-wrap:anywhere;padding-left:"+(depth*12+12)+"px";
   button.textContent=(entry.path===sirenaWorkspaceSelected?"▸ ":"  ")+entry.name;button.title=entry.path;button.dataset.workspacePath=entry.path;
   button.setAttribute("aria-label",entry.path);button.setAttribute("aria-pressed",String(entry.path===sirenaWorkspaceSelected));
   button.onclick=()=>{if(!sirenaWorkspaceCanLeaveEditor())return;sirenaWorkspaceEditorSelect(entry.file);};
   list.appendChild(button);if(focusPath===entry.path)button.focus();
  }
 };
 draw(tree,0);
}
function setSirenaWorkspaceStatus(m,err=false){const e=$("workspaceStatus");if(e){e.textContent=m;e.style.color=err?"#ff8290":"var(--muted)";}}
function sirenaWorkspaceResolveAsset(path,reference){
 if(!reference||/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(reference))return null;
 const parts=path.split("/");parts.pop();
 for(const segment of reference.split(/[?#]/,1)[0].split("/")){if(segment==="."||!segment)continue;if(segment===".."){if(!parts.length)return null;parts.pop();}else parts.push(segment);}
 const resolved=parts.join("/");return sirenaWorkspaceFiles.find(f=>f.path===resolved)||null;
}
function sirenaWorkspaceAssetUrl(file,mime){
 const bytes=file.encoding==="base64"?sirenaBase64ToBytes(file.content):new TextEncoder().encode(file.content);
 let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return "data:"+mime+";base64,"+btoa(binary);
}
function sirenaWorkspacePreviewDocument(file,bootstrap=""){
 const cdn=$("workspacePreviewCdn")?.checked?" https://cdn.jsdelivr.net https://unpkg.com":"";
 const doc=new DOMParser().parseFromString(sirenaWorkspaceText(file),"text/html");
 for(const el of doc.querySelectorAll("base,iframe,object,embed,meta[http-equiv]"))el.remove();
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";
 policy.content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline' data:"+cdn+"; script-src 'unsafe-inline' data:"+cdn+"; connect-src 'none'; worker-src blob:; font-src data:"+cdn+"; form-action 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'";
 doc.head.prepend(policy);
 if(bootstrap){const script=doc.createElement("script");script.textContent=bootstrap;policy.after(script);}
 const used=new Set(),counts={css:0,js:0},explicitCss=!!doc.querySelector("link[rel~='stylesheet'][href]"),explicitJs=!!doc.querySelector("script[src]");
 for(const el of doc.querySelectorAll("script[src],link[rel~='stylesheet'][href],img[src],audio[src],video[src],source[src]")){
  const attr=el.tagName==="LINK"?"href":"src",value=el.getAttribute(attr),local=sirenaWorkspaceResolveAsset(file.path,value);
  if(!local)continue;
  const kind=el.tagName==="LINK"?"css":el.tagName==="SCRIPT"?"js":"";
  const mime=kind==="css"?"text/css":kind==="js"?"text/javascript":sirenaMimeForName(local.path);
  el.setAttribute(attr,sirenaWorkspaceAssetUrl(local,mime));used.add(local.path);if(kind)counts[kind]++;
 }
 // Legacy workspace pages may not explicitly reference their sibling CSS/JS.
 const dir=file.path.includes("/")?file.path.slice(0,file.path.lastIndexOf("/")+1):"";
 for(const asset of sirenaWorkspaceFiles){
  if(asset.path===file.path||used.has(asset.path)||!asset.path.startsWith(dir)||asset.path.slice(dir.length).includes("/"))continue;
  if(/\.css$/i.test(asset.path)&&!explicitCss){const el=doc.createElement("link");el.rel="stylesheet";el.href=sirenaWorkspaceAssetUrl(asset,"text/css");doc.head.appendChild(el);counts.css++;}
  else if(/\.js$/i.test(asset.path)&&!explicitJs){const el=doc.createElement("script");el.src=sirenaWorkspaceAssetUrl(asset,"text/javascript");doc.body.appendChild(el);counts.js++;}
 }
 return{html:"<!doctype html>"+doc.documentElement.outerHTML,...counts};
}
function sirenaWorkspacePreview(path){
 const p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw Error("HTML-файл не найден в Workspace: "+p);
 const preview=sirenaWorkspacePreviewDocument(f);
 let frame=$("workspacePreviewFrame");
 if(!frame){frame=document.createElement("iframe");frame.id="workspacePreviewFrame";}
 frame.title="SIRENA HTML Preview";frame.setAttribute("sandbox","allow-scripts");frame.setAttribute("referrerpolicy","no-referrer");frame.style.cssText="width:100%;height:420px;border:1px solid var(--border);border-radius:12px;margin-top:12px;background:#fff";$("sirenaFileWorkspace").appendChild(frame);
 frame.srcdoc=preview.html;
 setSirenaWorkspaceStatus("Предпросмотр: "+p+($("workspacePreviewCdn")?.checked?" · CDN jsDelivr/unpkg разрешены.":" · локальные ресурсы; CDN отключены."));
 return{success:true,path:p,css_files:preview.css,js_files:preview.js,isolated:true};
}
function initSirenaWorkspaceUI(){
 const root=$("sirenaFileWorkspace");if(!root||root.dataset.ready)return;root.dataset.ready="1";
 const path=$("workspaceFilePath"),editor=$("workspaceFileContent"),status=$("workspaceStatus");
 const cdnLabel=document.createElement("label");cdnLabel.className="settings-help";cdnLabel.style.cssText="display:flex;gap:8px;align-items:center;flex-wrap:wrap";const cdnInput=document.createElement("input");cdnInput.type="checkbox";cdnInput.id="workspacePreviewCdn";cdnLabel.append(cdnInput,document.createTextNode("Разрешить CDN jsDelivr/unpkg для HTML Preview и Game Test (внешние запросы; включайте только для доверенного кода)"));status.before(cdnLabel);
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
  try{const p=path.value.trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p);if(!f)throw Error("Файл не найден.");
   const bytes=f.encoding==="base64"?sirenaBase64ToBytes(f.content):new TextEncoder().encode(f.content),u=URL.createObjectURL(new Blob([bytes],{type:f.mime_type||sirenaMimeForName(p)})),a=document.createElement("a");a.href=u;a.download=p.split("/").pop();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
   setSirenaWorkspaceStatus("Скачивание: "+p);
  }catch(e){setSirenaWorkspaceStatus(e.message,true);}
 };
 $("workspacePreviewFile").onclick=()=>{try{sirenaWorkspacePreview(path.value.trim());}catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 $("workspaceDownloadZip").onclick=()=>{try{sirenaWorkspaceBuildZip("sirena-workspace.zip");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};
 $("workspaceUploadFile").onclick=()=>$("workspaceUploadInput").click();
 $("workspaceUploadInput").onchange=async e=>{
  let added=0,errors=[];const scope=sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch=sirenaWorkspaceSessionToken();
  const isCurrent=()=>scope===sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)&&epoch===sirenaWorkspaceSessionToken();
  const input=e.target;const uploadButton=$("workspaceUploadFile");
  const files=Array.from(input.files||[]);input.value="";
  uploadButton.disabled=true;
  for(const f of files){
   if(!isCurrent())break;
   try{
    if(f.size>200000)throw Error("лимит 200 КБ; используйте большие локальные файлы");
    if(sirenaWorkspaceFiles.some(x=>x.path===f.name)&&!confirm("Заменить "+f.name+"?"))continue;
    const bytes=new Uint8Array(await f.arrayBuffer()),mime=f.type||sirenaMimeForName(f.name);
    let content,encoding="base64";
    if(sirenaWorkspaceTextFile(f.name,mime)){try{content=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);encoding="utf8";}catch(_){}}
    if(content===undefined){let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));content=btoa(binary);}
    if(!isCurrent())break;
    sirenaWorkspaceOperation({operation:"write",path:f.name,content,encoding,mime_type:mime},{ui:true});added++;
   }catch(x){errors.push(f.name+": "+x.message);}
  }
  if(!isCurrent())return;uploadButton.disabled=false;setSirenaWorkspaceStatus("Загружено файлов: "+added+(errors.length?". "+errors.join("; "):""),!!errors.length);
 };
 document.addEventListener("sirena-account-changing",()=>{$("workspaceUploadFile").disabled=false;});
 sirenaWorkspaceLoad();
}
