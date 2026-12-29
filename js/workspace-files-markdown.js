"use strict";

function renderSirenaWorkspace(){
 const list=$("workspaceFileList");if(!list)return;list.replaceChildren();
 const count=$("workspaceFileCount");if(count)count.textContent=sirenaWorkspaceFiles.length+" файлов";
 if(!sirenaWorkspaceFiles.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Пока нет файлов проекта.";list.appendChild(empty);return;}
 const tree={folders:new Map(),files:[]};
 sirenaWorkspaceFiles.slice().sort((a,b)=>a.path.localeCompare(b.path)).forEach(file=>{
  const parts=file.path.split("/");let node=tree;
  parts.forEach((part,index)=>{if(index===parts.length-1)node.files.push({name:part,path:file.path,file});else{if(!node.folders.has(part))node.folders.set(part,{folders:new Map(),files:[]});node=node.folders.get(part);}});
 });
 const draw=(node,depth)=>{
  for(const [folder,child] of node.folders){const heading=document.createElement("div");heading.textContent="▸ "+folder+"/";heading.style.cssText="padding:6px 8px 3px "+(depth*12+4)+"px;color:var(--muted);font-size:12px;font-weight:650;overflow-wrap:anywhere";list.appendChild(heading);draw(child,depth+1);}
  for(const entry of node.files){const button=document.createElement("button");button.type="button";button.className="option";button.style.cssText="text-align:left;overflow-wrap:anywhere;padding-left:"+(depth*12+12)+"px";button.textContent=(entry.path===sirenaWorkspaceSelected?"▸ ":"  ")+entry.name;button.title=entry.path;button.onclick=()=>{sirenaWorkspaceSelected=entry.path;$("workspaceFilePath").value=entry.path;$("workspaceFileContent").value=entry.file.content;renderSirenaWorkspace();};list.appendChild(button);}
 };
 draw(tree,0);
}
function setSirenaWorkspaceStatus(m,err=false){const e=$("workspaceStatus");if(e){e.textContent=m;e.style.color=err?"#ff8290":"var(--muted)";}}
function sirenaWorkspacePreview(path){
 const p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл не найден в Workspace: "+p);
 let frame=$("workspacePreviewFrame");
 if(!frame){frame=document.createElement("iframe");frame.id="workspacePreviewFrame";frame.title="SIRENA HTML Preview";frame.setAttribute("sandbox","allow-scripts");frame.style.cssText="width:100%;height:420px;border:1px solid var(--border);border-radius:12px;margin-top:12px;background:#fff";$("sirenaFileWorkspace").appendChild(frame);}
 const parser=new DOMParser(),doc=parser.parseFromString(f.content,"text/html"),dir=p.includes("/")?p.slice(0,p.lastIndexOf("/")+1):"",assets=sirenaWorkspaceFiles.filter(x=>x.path.startsWith(dir)&&x.path!==p);
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";policy.content="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; connect-src https://cdn.jsdelivr.net https://unpkg.com; worker-src blob:; font-src data: https://cdn.jsdelivr.net https://unpkg.com";doc.head.prepend(policy);
 assets.filter(x=>/\.css$/i.test(x.path)).forEach(x=>{const style=doc.createElement("style");style.textContent=x.content;doc.head.appendChild(style);});
 assets.filter(x=>/\.js$/i.test(x.path)).forEach(x=>{const script=doc.createElement("script");script.textContent=x.content;doc.body.appendChild(script);});
 frame.srcdoc="<!doctype html>"+doc.documentElement.outerHTML;
 setSirenaWorkspaceStatus("Предпросмотр: "+p+" · CSS/JS из той же папки подключены");
 return{success:true,path:p,css_files:assets.filter(x=>/\.css$/i.test(x.path)).length,js_files:assets.filter(x=>/\.js$/i.test(x.path)).length,isolated:true};
}


function initSirenaWorkspaceUI(){const root=$("sirenaFileWorkspace");if(!root||root.dataset.ready)return;root.dataset.ready="1";$("workspaceNewFile").onclick=()=>{const p=prompt("Путь нового файла, например src/main.js");if(!p)return;if(!sirenaWorkspaceValidPath(p)){setSirenaWorkspaceStatus("Некорректный путь.",true);return;}$("workspaceFilePath").value=p;$("workspaceFileContent").value="";sirenaWorkspaceSelected=p;};$("workspaceSaveFile").onclick=()=>{try{const p=$("workspaceFilePath").value.trim(),r=sirenaWorkspaceOperation({operation:"write",path:p,content:$("workspaceFileContent").value});sirenaWorkspaceSelected=p;setSirenaWorkspaceStatus("Сохранено "+p+" ("+r.size+" символов)");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDeleteFile").onclick=()=>{const p=$("workspaceFilePath").value.trim();if(!p||!confirm("Удалить "+p+"?"))return;try{sirenaWorkspaceOperation({operation:"delete",path:p});$("workspaceFilePath").value="";$("workspaceFileContent").value="";sirenaWorkspaceSelected="";setSirenaWorkspaceStatus("Удалено.");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDownloadFile").onclick=()=>{const p=$("workspaceFilePath").value.trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p);if(!f)return setSirenaWorkspaceStatus("Файл не найден.",true);const bytes=f.encoding==="base64"?sirenaBase64ToBytes(f.content):new TextEncoder().encode(f.content),u=URL.createObjectURL(new Blob([bytes],{type:f.mime_type||sirenaMimeForName(p)})),a=document.createElement("a");a.href=u;a.download=p.split("/").pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);};$("workspacePreviewFile").onclick=()=>{try{sirenaWorkspacePreview($("workspaceFilePath").value.trim());}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDownloadZip").onclick=()=>{try{sirenaWorkspaceBuildZip("sirena-workspace.zip");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceUploadFile").onclick=()=>$("workspaceUploadInput").click();$("workspaceUploadInput").onchange=async e=>{for(const f of Array.from(e.target.files||[])){if(f.size>200000){setSirenaWorkspaceStatus(f.name+" слишком большой (лимит 200 КБ).",true);continue;}try{const bytes=new Uint8Array(await f.arrayBuffer()),binary=Array.from(bytes,byte=>String.fromCharCode(byte)).join(""),base64=btoa(binary);sirenaWorkspaceOperation({operation:"write",path:f.name,content:base64,encoding:"base64",mime_type:f.type||sirenaMimeForName(f.name)});}catch(x){setSirenaWorkspaceStatus(x.message,true);}}e.target.value="";};sirenaWorkspaceLoad();}
