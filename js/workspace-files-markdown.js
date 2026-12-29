"use strict";

async function sirenaLargeFileSave(file){
 if(!(file instanceof File))throw Error("Некорректный файл.");if(file.size>SIRENA_LARGE_MAX_FILE)throw Error("Максимальный размер одного файла — 1 ГБ.");
 const db=await sirenaLargeDb(),id=(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2));
 if(navigator.storage&&navigator.storage.persist){try{await navigator.storage.persist();}catch(_){}}if(navigator.storage&&navigator.storage.estimate){try{const quota=await navigator.storage.estimate();const free=Math.max(0,Number(quota.quota||0)-Number(quota.usage||0));if(quota.quota&&free<file.size)throw Error("Недостаточно свободного места браузера для файла. Доступно примерно "+formatFileSize(free)+".");}catch(e){if(String(e.message||"").includes("Недостаточно свободного места"))throw e;}}
 const meta={id,name:file.name,size:file.size,mime_type:file.type||sirenaMimeForName(file.name),created_at:new Date().toISOString(),updated_at:new Date().toISOString(),complete:true,chunk_count:0,blob:file};
 await requestSirenaLargeStore(db,"files","put",meta);return{id,name:file.name,size:file.size,mime_type:meta.mime_type};
}
function requestSirenaLargeStore(db,store,method,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,"readwrite"),r=tx.objectStore(store)[method](value);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error||r.error);tx.onabort=()=>reject(tx.error||Error("Операция IndexedDB отменена."));});}
async function renderSirenaLargeFiles(){const root=$("sirenaLargeFiles");if(!root)return;try{const db=await sirenaLargeDb(),files=await new Promise((resolve,reject)=>{const r=db.transaction("files","readonly").objectStore("files").getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});root.replaceChildren();if(!files.length){root.textContent="Больших локальных файлов пока нет.";return;}for(const f of files){const row=document.createElement("div");row.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px;border:1px solid var(--border);border-radius:9px";const label=document.createElement("span");label.style.cssText="flex:1;min-width:160px;overflow-wrap:anywhere";label.textContent=f.name+" · "+formatFileSize(f.size);const dl=document.createElement("button");dl.className="option";dl.type="button";dl.textContent="Скачать";dl.onclick=()=>sirenaLargeFileOperation({operation:"download",id:f.id}).catch(e=>setSirenaLargeStatus(e.message,true));const del=document.createElement("button");del.className="option";del.type="button";del.textContent="Удалить";del.onclick=async()=>{if(!confirm("Удалить локальный файл "+f.name+"?"))return;sirenaLargeFileOperation({operation:"delete",id:f.id}).catch(e=>setSirenaLargeStatus(e.message,true));};row.append(label,dl,del);root.appendChild(row);}}catch(e){root.textContent="Локальное хранилище недоступно: "+e.message;}}
function setSirenaLargeStatus(message,error=false){const el=$("sirenaLargeStatus");if(el){el.textContent=message;el.style.color=error?"#ff8290":"var(--muted)";}}
function initSirenaLargeFiles(){const input=$("sirenaLargeInput"),button=$("sirenaLargeUpload");if(!input||!button||button.dataset.ready)return;button.dataset.ready="1";button.onclick=()=>input.click();input.onchange=async()=>{const files=Array.from(input.files||[]);try{for(let i=0;i<files.length;i++){setSirenaLargeStatus("Сохранение "+files[i].name+" · "+(i+1)+"/"+files.length);await sirenaLargeFileSave(files[i]);}setSirenaLargeStatus("Сохранено файлов: "+files.length+" · локально на этом устройстве");await renderSirenaLargeFiles();}catch(e){setSirenaLargeStatus(e.message,true);}finally{input.value="";}};renderSirenaLargeFiles();}
const SIRENA_WORKSPACE_KEY="sirena_file_workspace_v1",SIRENA_WORKSPACE_MAX_FILES=100,SIRENA_WORKSPACE_MAX_TOTAL=300000;
let sirenaWorkspaceFiles=[],sirenaWorkspaceSelected="";
function sirenaWorkspaceValidPath(p){return typeof p==="string"&&p.length>0&&p.length<=180&&/^[a-zA-Z0-9._/-]+$/.test(p)&&!p.startsWith("/")&&p.split("/").every(x=>x&&x!=="."&&x!=="..");}
function sirenaWorkspaceLoad(){try{const a=JSON.parse(localStorage.getItem(SIRENA_WORKSPACE_KEY)||"[]");sirenaWorkspaceFiles=Array.isArray(a)?a.filter(f=>f&&sirenaWorkspaceValidPath(f.path)&&typeof f.content==="string"&&(!f.encoding||f.encoding==="base64")).slice(0,100):[];}catch(_){sirenaWorkspaceFiles=[];}renderSirenaWorkspace();}
function sirenaWorkspaceSave(){if(sirenaWorkspaceFiles.length>100||sirenaWorkspaceFiles.reduce((n,f)=>n+f.content.length,0)>SIRENA_WORKSPACE_MAX_TOTAL)throw Error("Лимит: 100 файлов и 300 000 символов суммарно.");localStorage.setItem(SIRENA_WORKSPACE_KEY,JSON.stringify(sirenaWorkspaceFiles));scheduleCloudSave();renderSirenaWorkspace();}
function sirenaWorkspaceOperation(a){const op=String(a.operation||""),p=String(a.path||""),encoding=String(a.encoding||"utf8"),mime=String(a.mime_type||"application/octet-stream");if(!["list","read","write","append","delete"].includes(op))throw Error("Неизвестная операция.");if(op==="list")return{files:sirenaWorkspaceFiles.map(f=>({path:f.path,size:f.content.length,encoding:f.encoding||"utf8",mime_type:f.mime_type||"text/plain"})),count:sirenaWorkspaceFiles.length};if(!sirenaWorkspaceValidPath(p))throw Error("Некорректный относительный путь.");if(!["base64","utf8"].includes(encoding))throw Error("encoding должен быть base64 или utf8.");const i=sirenaWorkspaceFiles.findIndex(f=>f.path===p);if(op==="read"){if(i<0)throw Error("Файл не найден: "+p);const f=sirenaWorkspaceFiles[i],source=f.content,offset=Math.max(0,Math.floor(Number(a.offset)||0)),limit=Math.max(500,Math.min(9000,Math.floor(Number(a.limit)||9000))),content=source.slice(offset,offset+limit),nextOffset=offset+content.length;return{path:p,content,encoding:f.encoding||"utf8",mime_type:f.mime_type||"text/plain",offset,next_offset:nextOffset,complete:nextOffset>=source.length,total_size:source.length};}if(op==="write"||op==="append"){const c=String(a.content||"");if(!c||c.length>12000)throw Error("Фрагмент пустой или превышает лимит 12000 символов.");if(i<0&&sirenaWorkspaceFiles.length>=100)throw Error("Достигнут лимит 100 файлов.");if(op==="append"&&i<0)throw Error("Для append сначала создай файл операцией write.");if(op==="append"&&(sirenaWorkspaceFiles[i].encoding||"utf8")!==encoding)throw Error("encoding фрагмента должен совпадать с encoding файла.");const combined=op==="append"?sirenaWorkspaceFiles[i].content+c:c;if(combined.length>450000)throw Error("Файл больше 450000 символов.");const f={path:p,content:combined,encoding,mime_type:mime,updatedAt:Date.now()};if(i<0)sirenaWorkspaceFiles.push(f);else sirenaWorkspaceFiles[i]=f;sirenaWorkspaceSave();return{success:true,path:p,size:combined.length,encoding:encoding||"utf8",mime_type:mime,operation:op};}if(op==="delete"){if(i<0)throw Error("Файл не найден: "+p);sirenaWorkspaceFiles.splice(i,1);sirenaWorkspaceSave();return{success:true,path:p};}}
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
async function sirenaWorkspaceTestGame(path,actions,durationMs){
 const p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл игры не найден в Workspace: "+p);
 let frame=$("workspacePreviewFrame");
 if(!frame){frame=document.createElement("iframe");frame.id="workspacePreviewFrame";frame.title="SIRENA Game Test";frame.setAttribute("sandbox","allow-scripts");}
 frame.style.cssText="position:fixed;left:0;top:0;width:1280px;height:720px;opacity:.01;pointer-events:none;z-index:-1;border:0;background:#fff";document.body.appendChild(frame);
 const parser=new DOMParser(),doc=parser.parseFromString(f.content,"text/html"),dir=p.includes("/")?p.slice(0,p.lastIndexOf("/")+1):"",assets=sirenaWorkspaceFiles.filter(x=>x.path.startsWith(dir)&&x.path!==p);
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";policy.content="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; connect-src https://cdn.jsdelivr.net https://unpkg.com; worker-src blob:; font-src data: https://cdn.jsdelivr.net https://unpkg.com";doc.head.prepend(policy);
 const bootstrap=doc.createElement("script");
 bootstrap.textContent=`(()=>{const s=window.__sirenaGameTest={errors:[],consoleErrors:[],screenshotErrors:[],frames:0};const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(fn)=>raf((t)=>{s.frames++;fn(t)});window.addEventListener("error",e=>{s.errors.push(String(e.message||"runtime error").slice(0,240))});window.addEventListener("unhandledrejection",e=>{s.errors.push(String(e.reason&&e.reason.message||e.reason||"unhandled rejection").slice(0,240))});const old=console.error.bind(console);console.error=(...a)=>{s.consoleErrors.push(a.map(x=>String(x)).join(" ").slice(0,240));old(...a)};const pair=(a,b)=>[String(a),String(b)].sort().join("::");function layout(){const els=[...document.querySelectorAll("button,a,input,select,textarea,[role=button]")].filter(e=>{const r=e.getBoundingClientRect(),st=getComputedStyle(e);return r.width>2&&r.height>2&&st.display!=="none"&&st.visibility!=="hidden"&&Number(st.opacity)!==0});const rects=els.map(e=>({e,r:e.getBoundingClientRect()}));const offscreen=rects.filter(x=>x.r.left< -2||x.r.top< -2||x.r.right>innerWidth+2||x.r.bottom>innerHeight+2).slice(0,20).map(x=>({element:x.e.tagName.toLowerCase(),label:(x.e.innerText||x.e.getAttribute("aria-label")||x.e.getAttribute("placeholder")||"").trim().slice(0,60),rect:{x:Math.round(x.r.x),y:Math.round(x.r.y),width:Math.round(x.r.width),height:Math.round(x.r.height)}}));const overlaps=[];for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j];if(a.e.contains(b.e)||b.e.contains(a.e))continue;const w=Math.max(0,Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)),h=Math.max(0,Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)),area=w*h,small=Math.min(a.r.width*a.r.height,b.r.width*b.r.height);if(small>0&&area/small>.72)overlaps.push({a:(a.e.innerText||a.e.getAttribute("aria-label")||a.e.tagName).trim().slice(0,45),b:(b.e.innerText||b.e.getAttribute("aria-label")||b.e.tagName).trim().slice(0,45),ratio:Math.round(area/small*100)});if(overlaps.length>=20)break}return{viewport:{width:innerWidth,height:innerHeight},documentOverflow:{horizontal:document.documentElement.scrollWidth>innerWidth+2,vertical:document.documentElement.scrollHeight>innerHeight+2},interactiveElements:els.length,offscreen,overlaps}}function collisions(snapshot){const entities=Array.isArray(snapshot&&snapshot.entities)?snapshot.entities:[];const usable=entities.filter(e=>e&&e.id!=null&&[e.x,e.y,e.width,e.height].every(v=>Number.isFinite(Number(v)))&&Number(e.width)>=0&&Number(e.height)>=0);const actual=[];for(let i=0;i<usable.length;i++)for(let j=i+1;j<usable.length;j++){const a=usable[i],b=usable[j];if(a.collidable===false||b.collidable===false)continue;const hit=Number(a.x)<Number(b.x)+Number(b.width)&&Number(a.x)+Number(a.width)>Number(b.x)&&Number(a.y)<Number(b.y)+Number(b.height)&&Number(a.y)+Number(a.height)>Number(b.y);if(hit)actual.push(pair(a.id,b.id))}const expected=Array.isArray(snapshot&&snapshot.expectedCollisions)?snapshot.expectedCollisions.filter(x=>Array.isArray(x)&&x.length===2).map(x=>pair(x[0],x[1])):null;return{available:!!(snapshot&&Array.isArray(snapshot.entities)),entityCount:usable.length,overlappingPairs:actual.map(x=>x.split("::")),expectedPairs:expected&&expected.map(x=>x.split("::")),unexpected:expected?actual.filter(x=>!expected.includes(x)).map(x=>x.split("::")):[],missing:expected?expected.filter(x=>!actual.includes(x)).map(x=>x.split("::")):[],note:expected?"Сравнение AABB-коллизий с expectedCollisions из тестового хука.":"Добавь expectedCollisions в тестовый хук, чтобы проверять ожидаемые столкновения."}}async function capture(){try{if(!window.html2canvas){await new Promise(resolve=>{const sc=document.createElement("script");sc.src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";sc.onload=resolve;sc.onerror=resolve;document.head.appendChild(sc);setTimeout(resolve,4500)})}if(window.html2canvas){const cv=await window.html2canvas(document.body,{backgroundColor:"#ffffff",scale:Math.min(1,900/Math.max(1,innerWidth)),useCORS:true,logging:false});return cv.toDataURL("image/jpeg",.66)}}catch(e){s.screenshotErrors.push("Screenshot capture: "+String(e.message||e).slice(0,160))}try{const cv=[...document.querySelectorAll("canvas")].find(x=>x.width&&x.height);if(cv)return cv.toDataURL("image/png")}catch(e){s.screenshotErrors.push("Canvas screenshot unavailable: "+String(e.message||e).slice(0,120))}return null}window.addEventListener("message",async e=>{const d=e.data||{};if(d.type==="sirena-game-action"){const a=d.action||{};if(a.type==="press"){const key=a.key==="Space"?" ":a.key;for(const type of ["keydown","keyup"])document.dispatchEvent(new KeyboardEvent(type,{key,bubbles:true,cancelable:true}))}else if(a.type==="click"){try{const el=document.querySelector(a.selector);if(el)el.click();else s.errors.push("Test selector not found: "+a.selector)}catch(err){s.errors.push("Invalid test selector: "+String(err.message||err))}}}else if(d.type==="sirena-game-report"){let webgl=false;try{const c=document.createElement("canvas");webgl=!!(c.getContext("webgl2")||c.getContext("webgl"))}catch(_){}let snapshot=null,checks=[];const hooks=window.__SIRENA_GAME_TEST_HOOKS__||window.__sirenaGameTestHooks;try{if(hooks&&typeof hooks.snapshot==="function")snapshot=await hooks.snapshot();if(hooks&&typeof hooks.runChecks==="function"){const raw=await hooks.runChecks();checks=Array.isArray(raw)?raw.slice(0,30).map(x=>({name:String(x.name||"unnamed").slice(0,100),passed:!!x.passed,details:String(x.details||"").slice(0,240)})):[]}}catch(err){s.errors.push("Game test hook: "+String(err.message||err).slice(0,240))}const screenshotDataUrl=await capture();window.parent.postMessage({type:"sirena-game-report",data:{title:document.title,readyState:document.readyState,errors:s.errors.slice(0,20),consoleErrors:s.consoleErrors.slice(0,20),screenshotErrors:s.screenshotErrors.slice(0,10),rafFrames:s.frames,canvasCount:document.querySelectorAll("canvas").length,webglAvailable:webgl,interactiveCount:document.querySelectorAll("button,a,input,select,textarea,[role=button],canvas").length,bodyText:(document.body&&document.body.innerText||"").slice(0,700),layout:layout(),collisions:collisions(snapshot),checks,screenshotDataUrl}}, "*")}})})();`;
 doc.head.prepend(bootstrap);
 assets.filter(x=>/\.css$/i.test(x.path)).forEach(x=>{const style=doc.createElement("style");style.textContent=x.content;doc.head.appendChild(style);});
 assets.filter(x=>/\.js$/i.test(x.path)).forEach(x=>{const script=doc.createElement("script");script.textContent=x.content;doc.body.appendChild(script);});
 const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("Игра не загрузилась в iframe за 12 секунд.")),12000);frame.onload=()=>{clearTimeout(timer);resolve()}});
 frame.srcdoc="<!doctype html>"+doc.documentElement.outerHTML;
 await loaded;
 await new Promise(resolve=>setTimeout(resolve,450));
 for(const action of (Array.isArray(actions)?actions:[])){frame.contentWindow.postMessage({type:"sirena-game-action",action},"*");await new Promise(resolve=>setTimeout(resolve,140))}
 await new Promise(resolve=>setTimeout(resolve,Math.max(500,Math.min(6000,Number(durationMs)||1800))));
 const report=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{window.removeEventListener("message",listener);reject(new Error("Игра не вернула диагностический отчёт."))},8500);const listener=event=>{if(event.source!==frame.contentWindow||!event.data||event.data.type!=="sirena-game-report")return;clearTimeout(timer);window.removeEventListener("message",listener);resolve(event.data.data)};window.addEventListener("message",listener);frame.contentWindow.postMessage({type:"sirena-game-report"},"*")});
 const screenshot=report.screenshotDataUrl;delete report.screenshotDataUrl;
 let shot=$("workspaceGameScreenshot");if(!shot){shot=document.createElement("div");shot.id="workspaceGameScreenshot";shot.style.cssText="position:fixed;right:16px;bottom:16px;width:min(480px,calc(100vw - 32px));max-height:48vh;overflow:auto;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 12px 48px rgba(0,0,0,.45);z-index:100000";document.body.appendChild(shot)}
 shot.replaceChildren();const header=document.createElement("div");header.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px";const heading=document.createElement("div");heading.textContent="Game Test · визуальный снимок";heading.style.cssText="font-weight:600";header.appendChild(heading);const close=document.createElement("button");close.type="button";close.textContent="Закрыть";close.style.cssText="border:1px solid var(--line);border-radius:8px;padding:5px 9px;background:var(--panel2);color:var(--text);cursor:pointer";close.onclick=()=>shot.remove();header.appendChild(close);shot.appendChild(header);
 if(screenshot&&/^data:image\/(png|jpeg);base64,/.test(screenshot)){const img=document.createElement("img");img.alt="Снимок тестируемой игры";img.src=screenshot;img.style.cssText="display:block;max-width:100%;max-height:420px;object-fit:contain;border-radius:8px;background:#fff";shot.appendChild(img)}else{const note=document.createElement("div");note.textContent="Снимок получить не удалось; диагностика DOM доступна.";shot.appendChild(note)}
 const collisionFail=report.collisions.expectedPairs&&(report.collisions.unexpected.length||report.collisions.missing.length);
 const checksFail=report.checks.some(x=>!x.passed);
 const layoutWarnings=report.layout.offscreen.length+report.layout.overlaps.length+(report.layout.documentOverflow.horizontal?1:0);
 const passed=report.errors.length===0&&!collisionFail&&!checksFail&&(report.rafFrames>0||report.canvasCount>0||report.interactiveCount>0);
 setSirenaWorkspaceStatus((passed?"Game Test пройден: ":"Game Test нашёл проблемы: ")+p+" · JS: "+report.errors.length+" · collision mismatches: "+(collisionFail?report.collisions.unexpected.length+report.collisions.missing.length:0)+" · layout warnings: "+layoutWarnings);
 return{success:passed,path:p,...report,screenshotCaptured:!!screenshot,layoutWarnings,note:"Визуальная проверка включает снимок, переполнение/перекрытия интерактивных элементов. Проверка игровой логики и AABB-коллизий доступна через __SIRENA_GAME_TEST_HOOKS__."};
}
function sirenaWorkspaceBuildZip(filename,paths){
 const selected=Array.isArray(paths)&&paths.length?paths:sirenaWorkspaceFiles.map(f=>f.path);
 const missing=selected.filter(path=>!sirenaWorkspaceFiles.some(f=>f.path===path));
 if(missing.length)throw new Error("Файлы не найдены: "+missing.slice(0,5).join(", "));
 const unique=[...new Set(selected)],files=unique.map(path=>{const f=sirenaWorkspaceFiles.find(x=>x.path===path);return{name:f.path,source:f.content};});
 if(!files.length)throw new Error("Workspace пуст — нечего архивировать.");
 const total=files.reduce((sum,file)=>sum+file.source.length,0);if(total>1500000)throw new Error("Размер исходников архива превышает лимит 1,5 млн символов.");
 const blob=sirenaZipBlob(files),name=String(filename||"sirena-project.zip"),url=URL.createObjectURL(blob),root=$("sirenaFileWorkspace");
 let link=$("sirenaAgentZipDownload");if(!link){link=document.createElement("a");link.id="sirenaAgentZipDownload";link.className="option";link.style.cssText="display:inline-flex;margin-top:8px;padding:8px 12px;border:1px solid var(--border);border-radius:10px";root.appendChild(link);}
 if(link.dataset.objectUrl)URL.revokeObjectURL(link.dataset.objectUrl);link.href=url;link.dataset.objectUrl=url;link.download=name;link.textContent="Скачать архив: "+name;link.hidden=false;
 const anchor=document.createElement("a");anchor.href=url;anchor.download=name;anchor.style.display="none";document.body.appendChild(anchor);anchor.click();anchor.remove();
 setSirenaWorkspaceStatus("ZIP собран: "+files.length+" файлов · "+blob.size+" байт. Если загрузка не началась, нажми ссылку ниже.");
 return{success:true,filename:name,files_count:files.length,source_chars:total,archive_bytes:blob.size,download_link_available:true,files:files.map(f=>f.name)};
}
function initSirenaWorkspaceUI(){const root=$("sirenaFileWorkspace");if(!root||root.dataset.ready)return;root.dataset.ready="1";$("workspaceNewFile").onclick=()=>{const p=prompt("Путь нового файла, например src/main.js");if(!p)return;if(!sirenaWorkspaceValidPath(p)){setSirenaWorkspaceStatus("Некорректный путь.",true);return;}$("workspaceFilePath").value=p;$("workspaceFileContent").value="";sirenaWorkspaceSelected=p;};$("workspaceSaveFile").onclick=()=>{try{const p=$("workspaceFilePath").value.trim(),r=sirenaWorkspaceOperation({operation:"write",path:p,content:$("workspaceFileContent").value});sirenaWorkspaceSelected=p;setSirenaWorkspaceStatus("Сохранено "+p+" ("+r.size+" символов)");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDeleteFile").onclick=()=>{const p=$("workspaceFilePath").value.trim();if(!p||!confirm("Удалить "+p+"?"))return;try{sirenaWorkspaceOperation({operation:"delete",path:p});$("workspaceFilePath").value="";$("workspaceFileContent").value="";sirenaWorkspaceSelected="";setSirenaWorkspaceStatus("Удалено.");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDownloadFile").onclick=()=>{const p=$("workspaceFilePath").value.trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p);if(!f)return setSirenaWorkspaceStatus("Файл не найден.",true);const bytes=f.encoding==="base64"?sirenaBase64ToBytes(f.content):new TextEncoder().encode(f.content),u=URL.createObjectURL(new Blob([bytes],{type:f.mime_type||sirenaMimeForName(p)})),a=document.createElement("a");a.href=u;a.download=p.split("/").pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);};$("workspacePreviewFile").onclick=()=>{try{sirenaWorkspacePreview($("workspaceFilePath").value.trim());}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDownloadZip").onclick=()=>{try{sirenaWorkspaceBuildZip("sirena-workspace.zip");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceUploadFile").onclick=()=>$("workspaceUploadInput").click();$("workspaceUploadInput").onchange=async e=>{for(const f of Array.from(e.target.files||[])){if(f.size>200000){setSirenaWorkspaceStatus(f.name+" слишком большой (лимит 200 КБ).",true);continue;}try{const bytes=new Uint8Array(await f.arrayBuffer()),binary=Array.from(bytes,byte=>String.fromCharCode(byte)).join(""),base64=btoa(binary);sirenaWorkspaceOperation({operation:"write",path:f.name,content:base64,encoding:"base64",mime_type:f.type||sirenaMimeForName(f.name)});}catch(x){setSirenaWorkspaceStatus(x.message,true);}}e.target.value="";};sirenaWorkspaceLoad();}
function sirenaExtractArtifacts(message) {
  const extensions = { html:"html", htm:"html", css:"css", js:"js", mjs:"js", javascript:"js", py:"py", python:"py", json:"json", txt:"txt", md:"md", markdown:"md", svg:"svg", xml:"xml", csv:"csv", sql:"sql", ts:"ts", typescript:"ts", c:"c", h:"h", cpp:"cpp", hpp:"hpp", java:"java", kt:"kt", swift:"swift", rs:"rs", go:"go", rb:"rb", php:"php", sh:"sh", bash:"sh", ps1:"ps1", yaml:"yaml", yml:"yml", toml:"toml", ini:"ini", lua:"lua", r:"r", m:"m", mm:"mm", cs:"cs", fs:"fs", dart:"dart", vue:"vue", svelte:"svelte", astro:"astro", graphql:"graphql", proto:"proto", dockerfile:"dockerfile", makefile:"makefile", tex:"tex", ipynb:"ipynb", base64:"base64" };
  const files = [], used = new Set();
  const pattern = /```([a-zA-Z0-9+#.-]+)[ \t]*([^\r\n]*)\r?\n([\s\S]*?)```/g;
  let match, total = 0;
  while ((match = pattern.exec(String(message))) && files.length < 12) {
    const ext = extensions[match[1].toLowerCase()];
    if (!ext) continue;
    const source = match[3].trim();
    if (!source || source.length > 500000) continue;
    let name = match[2].trim().replace(/^filename\s*=\s*/i, "");
    if (!name || !/^[a-zA-Z0-9._/-]+$/.test(name) || name.startsWith("/") || name.split("/").some(part => !part || part === "." || part === "..")) name = "sirena-file-" + (files.length + 1) + "." + ext;
    if (!name.includes(".")) name += "." + ext;
    if (used.has(name.toLowerCase())) name = name.replace(/(\.[^.]+)?$/, "-" + (files.length + 1) + "$1");
    used.add(name.toLowerCase());
    total += source.length;
    if (total > 1500000) break;
    files.push({ name, source, ext, encoding:match[1].toLowerCase()==="base64"?"base64":"utf8", mime_type:sirenaMimeForName(name) });
  }
  return files;
}

function sirenaZipBlob(files) {
  const enc = new TextEncoder();
  const table = sirenaZipBlob.table || (sirenaZipBlob.table = (() => {
    const t = new Uint32Array(256);
    for (let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}
    return t;
  })());
  const crc32 = bytes => { let c=0xFFFFFFFF; for(const b of bytes)c=table[(c^b)&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; };
  const chunks=[], dirs=[]; let offset=0;
  const now=new Date(), time=(now.getHours()<<11)|(now.getMinutes()<<5)|Math.floor(now.getSeconds()/2);
  const date=((Math.max(1980,now.getFullYear())-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  const p16=(v,o,n)=>v.setUint16(o,n,true), p32=(v,o,n)=>v.setUint32(o,n>>>0,true);
  for(const file of files){
    const name=enc.encode(file.name), data=file.encoding==="base64"?sirenaBase64ToBytes(file.source):enc.encode(file.source), crc=crc32(data);
    const local=new Uint8Array(30+name.length), lv=new DataView(local.buffer);
    p32(lv,0,0x04034b50);p16(lv,4,20);p16(lv,6,0x0800);p16(lv,8,0);p16(lv,10,time);p16(lv,12,date);
    p32(lv,14,crc);p32(lv,18,data.length);p32(lv,22,data.length);p16(lv,26,name.length);p16(lv,28,0);local.set(name,30);
    chunks.push(local,data);
    const dir=new Uint8Array(46+name.length),dv=new DataView(dir.buffer);
    p32(dv,0,0x02014b50);p16(dv,4,20);p16(dv,6,20);p16(dv,8,0x0800);p16(dv,10,0);
    p16(dv,12,time);p16(dv,14,date);p32(dv,16,crc);p32(dv,20,data.length);p32(dv,24,data.length);
    p16(dv,28,name.length);p16(dv,30,0);p16(dv,32,0);p16(dv,34,0);p32(dv,36,0);p32(dv,42,offset);
    dir.set(name,46);dirs.push(dir);offset+=local.length+data.length;
  }
  const dirSize=dirs.reduce((n,d)=>n+d.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
  p32(ev,0,0x06054b50);p16(ev,4,0);p16(ev,6,0);p16(ev,8,files.length);p16(ev,10,files.length);
  p32(ev,12,dirSize);p32(ev,16,offset);p16(ev,20,0);
  return new Blob([...chunks,...dirs,end],{type:"application/zip"});
}

function normalizeDisplayText(value) {
  const source = String(value == null ? "" : value);
  return source.split(/(\x60{3}[\s\S]*?\x60{3})/g).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/\\+r\\+n/gi, "\n")
      .replace(/\\+n/gi, "\n")
      .replace(/\\+r/gi, "\n")
      .replace(/\\+t/gi, "\t");
  }).join("");
}

let sirenaPythonWorker = null;
let sirenaPythonInit = null;
let sirenaPythonQueue = Promise.resolve();
let sirenaPythonPending = new Map();
let sirenaPythonSequence = 0;

function resetSirenaPythonWorker(reason = "Python Runner перезапущен.") {
  if (sirenaPythonWorker) {
    try { sirenaPythonWorker.terminate(); } catch (_) {}
  }
  sirenaPythonWorker = null;
  sirenaPythonInit = null;
  for (const [id, item] of sirenaPythonPending) {
    clearTimeout(item.timer);
    item.reject(new Error(reason));
    sirenaPythonPending.delete(id);
  }
}

function ensureSirenaPythonWorker() {
  if (sirenaPythonWorker && sirenaPythonInit) return sirenaPythonInit;
  const worker = new Worker(new URL("./python-worker.js", window.location.href));
  sirenaPythonWorker = worker;
  sirenaPythonInit = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resetSirenaPythonWorker("Python runtime не загрузился за 24 секунды.");
      reject(new Error("Python runtime не загрузился за 24 секунды."));
    }, 24000);
    worker.onmessage = event => {
      const data = event.data || {};
      if (data.type === "ready" && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(true);
        return;
      }
      if (data.type === "init_error" && !settled) {
        settled = true;
        clearTimeout(timer);
        const error = new Error(data.error || "Не удалось загрузить Pyodide.");
        resetSirenaPythonWorker(error.message);
        reject(error);
        return;
      }
      if (data.type === "result" && data.id) {
        const pending = sirenaPythonPending.get(data.id);
        if (!pending) return;
        sirenaPythonPending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.success) pending.resolve(String(data.output || "").slice(0, 12000));
        else pending.reject(new Error([data.error, data.output].filter(Boolean).join("\n").slice(0, 2200)));
      }
    };
    worker.onerror = event => {
      const error = new Error(event.message || "Python Worker crashed.");
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
      resetSirenaPythonWorker(error.message);
    };
    worker.postMessage({ type: "init" });
  });
  return sirenaPythonInit;
}

function runSirenaPythonForAgent(code) {
  const run = async () => {
    if (typeof code !== "string" || !code.trim() || code.length > 12000) throw new Error("Некорректный Python-код или превышен лимит 12000 символов.");
    await ensureSirenaPythonWorker();
    const worker = sirenaPythonWorker;
    if (!worker) throw new Error("Python Worker недоступен.");
    const id = "py-" + (++sirenaPythonSequence) + "-" + Date.now();
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        sirenaPythonPending.delete(id);
        resetSirenaPythonWorker("Python-код превысил лимит времени и Worker был остановлен.");
        reject(new Error("Python-код выполнялся дольше 12 секунд. Worker остановлен."));
      }, 12000);
      sirenaPythonPending.set(id, { resolve, reject, timer });
      worker.postMessage({ type: "run", id, code });
    });
  };
  const task = sirenaPythonQueue.then(run, run);
  sirenaPythonQueue = task.catch(() => {});
  return task;
}

function renderSirenaMarkdown(container, source) {
  const text = String(source ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let list = null, code = null;
  const flushList = () => { if (list) { container.appendChild(list); list = null; } };
  const inline = (parent, value) => {
    const pattern = /(\`[^\`]+\`|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|(?<!_)_[^_\n]+_(?!_)|~~[^~]+~~)/g;
    let last = 0, match;
    while ((match = pattern.exec(value))) {
      if (match.index > last) parent.appendChild(document.createTextNode(value.slice(last, match.index)));
      const raw = match[0], node = raw[0] === "\`" ? document.createElement("code") :
        raw.startsWith("~~") ? document.createElement("del") :
        raw.startsWith("**") || raw.startsWith("__") ? document.createElement("strong") : document.createElement("em");
      node.textContent = raw.slice(raw.startsWith("~~") ? 2 : raw[0] === "\`" ? 1 : 1, raw.startsWith("~~") ? -2 : raw[0] === "\`" ? -1 : -1);
      parent.appendChild(node); last = pattern.lastIndex;
    }
    if (last < value.length) parent.appendChild(document.createTextNode(value.slice(last)));
  };
  lines.forEach(line => {
    if (line.startsWith("```")) {
      flushList();
      if (code) { container.appendChild(code); code = null; }
      else { code = document.createElement("pre"); const block = document.createElement("code"); code.appendChild(block); code._code = block; }
      return;
    }
    if (code) { code._code.appendChild(document.createTextNode(line + "\n")); return; }
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    const item = line.match(/^\s*([-*+] |\d+[.)] )(.+)$/);
    if (item) {
      if (!list) list = document.createElement(/^\s*\d/.test(line) ? "ol" : "ul");
      const li = document.createElement("li"); inline(li, item[2]); list.appendChild(li); return;
    }
    flushList();
    if (!line.trim()) return;
    if (/^\s*>/.test(line)) { const q=document.createElement("blockquote"); inline(q,line.replace(/^\s*>\s?/,"")); container.appendChild(q); return; }
    const p = document.createElement(heading ? "h" + heading[1].length : "p");
    inline(p, heading ? heading[2] : line); container.appendChild(p);
  });
  flushList();
  if (code) container.appendChild(code);
}
function addMessage(role, text, save = true, meta = null, attachments = [], messageIndex = null) {
  text = normalizeDisplayText(text);
  const message = document.createElement("div");
  message.className = "message " + role;

  const avatar = document.createElement("button");
  avatar.type = "button";
  avatar.className = "avatar";
  avatar.setAttribute("aria-label", "Как SIRENA подготовила ответ");
  avatar.title = role === "assistant" ? "Нажми, чтобы посмотреть, как был подготовлен ответ" : "";
  if (role === "user") {
    avatar.textContent = "U";
  } else {
    avatar.innerHTML = `<svg class="sirena-mark" viewBox="0 0 64 64" role="img" aria-label="SIRENA">
  <defs>
    <linearGradient id="sirenaMarkGradient3" x1="12" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f4eaff"/>
      <stop offset=".48" stop-color="#c6a7f7"/>
      <stop offset="1" stop-color="#8b6bc4"/>
    </linearGradient>
  </defs>
  <circle class="mark-orbit" cx="32" cy="32" r="23"/>
  <path class="mark-orbit mark-orbit-inner" d="M10 32c0-12.15 9.85-22 22-22s22 9.85 22 22-9.85 22-22 22S10 44.15 10 32Z" transform="rotate(58 32 32)"/>
  <path class="mark-star" style="fill:url(#sirenaMarkGradient3)" d="M32 13.5 38.1 25.9 50.5 32 38.1 38.1 32 50.5 25.9 38.1 13.5 32 25.9 25.9Z"/>
  <circle class="mark-core" cx="32" cy="32" r="5.2"/>
  <circle class="mark-satellite" cx="50.5" cy="13.5" r="3.2"/>
</svg>`;
  }

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  renderSirenaMarkdown(bubble, String(text));

  // Автоматическая сборка файлов, предпросмотр и ZIP — без отдельного режима.
  if (role === "assistant") {
    const artifacts = sirenaExtractArtifacts(text);
    if (artifacts.length) {
      const card = document.createElement("section");
      card.className = "html-preview-card";
      const header = document.createElement("div");
      header.className = "html-preview-header";
      const title = document.createElement("div");
      title.className = "html-preview-title";
      title.textContent = "📦 Проект · " + artifacts.length + " файл(ов)";
      const zip = document.createElement("a");
      zip.className = "html-preview-button";
      zip.textContent = "Скачать ZIP";
      zip.href = URL.createObjectURL(sirenaZipBlob(artifacts));
      zip.download = "sirena-project.zip";
      zip.style.textDecoration = "none";
      header.append(title,zip); card.appendChild(header);

      const list = document.createElement("div");
      list.style.cssText = "padding:10px 12px;display:flex;flex-wrap:wrap;gap:7px";
      artifacts.forEach(file => {
        const link=document.createElement("a");
        link.className="html-preview-button";link.textContent="↓ "+file.name;
        link.href=URL.createObjectURL(new Blob([file.encoding==="base64"?sirenaBase64ToBytes(file.source):file.source],{type:file.mime_type||"text/plain;charset=utf-8"}));
        link.download=file.name;link.style.textDecoration="none";list.appendChild(link);
      });
      card.appendChild(list);

      const html=artifacts.find(file=>file.ext==="html");
      if(html){
        let preview=html.source;
        const css=artifacts.filter(file=>file.ext==="css").map(file=>file.source).join("\n");
        const js=artifacts.filter(file=>file.ext==="js").map(file=>file.source).join("\n");
        if(css){const style="<style>"+css.replace(/<\/style/gi,"<"+String.fromCharCode(92)+"/style")+"</style>";preview=/<\/head>/i.test(preview)?preview.replace(/<\/head>/i,style+"</head>"):style+preview;}
                if(js){const script="<script>"+js.replace(/<\/script/gi,"<"+String.fromCharCode(92)+"/script")+String.fromCharCode(60)+"/script>";preview=/<\/body>/i.test(preview)?preview.replace(/<\/body>/i,script+"</body>"):preview+script;}
        const frame=document.createElement("iframe");
        frame.className="html-preview-frame";frame.setAttribute("sandbox","allow-scripts");
        frame.setAttribute("title","Предпросмотр "+html.name);
        frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:">'+preview;
        card.appendChild(frame);
      }
      bubble.appendChild(card);
    }
  }

  if (attachments.length) {
    const filesBox = document.createElement("div");
    filesBox.style.marginTop = "10px";
    filesBox.style.display = "flex";
    filesBox.style.flexDirection = "column";
    filesBox.style.gap = "8px";

    attachments.forEach(file => {
      if (file.type.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(file);
        img.alt = file.name;
        img.style.maxWidth = "220px";
        img.style.maxHeight = "220px";
        img.style.width = "100%";
        img.style.objectFit = "contain";
        img.style.borderRadius = "12px";
        filesBox.appendChild(img);
      }        else if (
        file.type === "text/html" ||
        file.name.toLowerCase().endsWith(".html") ||
        file.name.toLowerCase().endsWith(".htm")
      ) {
        const card = document.createElement("div");
        card.className = "html-preview-card";

        const header = document.createElement("div");
        header.className = "html-preview-header";

        const title = document.createElement("div");
        title.className = "html-preview-title";
        title.textContent = "🌐 " + file.name;

        const download = document.createElement("a");
        download.className = "html-preview-button";
        download.textContent = "Скачать";
        download.href = URL.createObjectURL(file);
        download.download = file.name;
        download.style.textDecoration = "none";

        const frame = document.createElement("iframe");
        frame.className = "html-preview-frame";
        frame.setAttribute("sandbox", "");

        file.text().then(html => {
          frame.srcdoc = html;
        });

        header.append(title, download);
        card.append(header, frame);
        filesBox.appendChild(card);
      } else {
        const fileLabel = document.createElement("div");
        fileLabel.textContent = "📄 " + file.name;
        filesBox.appendChild(fileLabel);
  }
    });

    bubble.appendChild(filesBox);
  }

  if (role === "assistant" && meta && meta.provider) {
    const tag = document.createElement("div");
    tag.className = "provider-tag";
    tag.textContent = providerTagText(meta);
    bubble.appendChild(tag);
  }

  if (role === "assistant" && meta) {
    const process = document.createElement("div");
    process.className = "sirena-process";
    process.hidden = true;
    const modelNames = {
      gemini: "Gemini 3.8 Flash",
      groq: "GPT-OSS 120B · запуск через Groq",
      qwen: "Qwen 3.8 27B",
      openrouter: "Модель, выбранная OpenRouter",
      flint: "Flint 1.1",
      nemotron: "Nemotron 3 Ultra",
      muse: "Nemotron 3.5 Lightning",
      "multi-ai": "Команда SIRENA Multi-AI"
    };
    const purposes = {
      gemini: "Универсальный помощник: анализ, объяснения, код и повседневные задачи.",
      groq: "Универсальная модель для анализа, объяснений и программирования.",
      qwen: "Универсальный помощник для анализа, объяснений и практических задач.",
      openrouter: "Маршрутизатор передал запрос доступной модели; точная модель указана в метаданных ответа.",
      flint: "Поиск альтернатив, нестандартных идей и дополнительных вариантов.",
      nemotron: "Глубокий анализ, архитектура, риски и проверка предположений.",
      muse: "Техническая реализация, код и улучшение решений.",
      "multi-ai": "Несколько специализированных агентов выполнили разные этапы задачи."
    };
    const provider = String(Array.isArray(meta.agents) ? "multi-ai" : (meta.provider || "openrouter"));
    const heading = document.createElement("div");
    heading.className = "sirena-process-title";
    heading.textContent = "Как SIRENA подготовила ответ";
    process.appendChild(heading);
    const addRow = (label, value) => {
      if (!value) return;
      const row = document.createElement("div");
      row.className = "sirena-process-row";
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      row.append(strong, document.createTextNode(String(value)));
      process.appendChild(row);
    };
    addRow("Модель", meta.model || modelNames[provider] || provider);
    addRow("Роль", purposes[provider] || "Обработка запроса и подготовка ответа.");
    addRow("Режим", meta.mode === "multi-ai" || Array.isArray(meta.agents) ? "Multi-AI — совместная работа агентов" : "Одна модель");
    if (Array.isArray(meta.agents)) {
      addRow("Координатор", meta.coordinator === "qwen" ? "Qwen" : (PROVIDER_LABELS[meta.coordinator] || meta.coordinator || "Qwen"));
      addRow("Оптимизатор", meta.optimizer === false ? "Выключен" : "Включён");
      addRow("Субагенты", String(meta.subagents_count || 0) + " вызвано");
      addRow("Этапы", (meta.rounds || []).map(item => item.name).join(" → "));
    }
    addRow("Уровень анализа", meta.thinking || "определяется настройкой модели");
    if (meta.fallback_from) {
      addRow("Переключение", "основной провайдер " + meta.fallback_from + " не ответил; использован резервный");
    }
    if (Array.isArray(meta.tool_calls) && meta.tool_calls.length) {
      addRow("Журнал инструментов", meta.tool_calls.length + " вызов(а/ов) зафиксировано сервером");
      meta.tool_calls.forEach(call => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const status = call.status === "success" ? "успешно" : "ошибка";
        const details = call.expression ? " · " + call.expression + (call.status === "success" ? " = " + call.result : "") : "";
        row.textContent = "• " + (call.name || "инструмент") + " · " + status + details + (Number.isFinite(call.duration_ms) ? " · " + call.duration_ms + " мс" : "") + (call.agent && call.agent !== "assistant" ? " · агент: " + call.agent : "");
        process.appendChild(row);
        if (call.tool_call_id) {
          const id = document.createElement("div");
          id.className = "sirena-process-note";
          id.textContent = "ID вызова: " + call.tool_call_id;
          process.appendChild(id);
        }
      });
    }
    if (Array.isArray(meta.agents)) {
      const completed = meta.agents.filter(agent => agent && agent.text).length;
      addRow("Агенты", completed + " из " + meta.agents.length + " вернули результат");
      meta.agents.forEach(agent => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const toolNames = Array.isArray(agent.tool_calls) ? agent.tool_calls.map(call => call.name).filter(Boolean) : [];
        row.textContent = "• " + (agent.role || agent.id || "Агент") + ": " + (agent.text ? "этап выполнен" : "результат недоступен") + (toolNames.length ? " · инструменты: " + [...new Set(toolNames)].join(", ") : "");
        process.appendChild(row);
      });
    }
    const note = document.createElement("div");
    note.className = "sirena-process-note";
    note.textContent = "Это краткое описание модели и этапов обработки, а не дословная запись её внутренних мыслей.";
    process.appendChild(note);
    avatar.addEventListener("click", () => {
      process.hidden = !process.hidden;
      avatar.setAttribute("aria-expanded", String(!process.hidden));
    });
    bubble.appendChild(process);
  }

  if (role === "assistant" && meta && Array.isArray(meta.agents)) {
    const teamBox = document.createElement("div");
    teamBox.style.marginTop = "12px";
    teamBox.style.display = "flex";
    teamBox.style.flexDirection = "column";
    teamBox.style.gap = "8px";

    const teamTitle = document.createElement("div");
    teamTitle.textContent = "Команда Multi-AI · " + meta.agents.length + " агентов";
    teamTitle.style.fontWeight = "600";
    teamBox.appendChild(teamTitle);

    meta.agents.forEach(agent => {
      const item = document.createElement("details");
      item.style.padding = "10px";
      item.style.border = "1px solid var(--border)";
      item.style.borderRadius = "10px";

      const summary = document.createElement("summary");
      summary.textContent = agent.role || agent.id || "Агент";
      summary.style.cursor = "pointer";
      summary.style.fontWeight = "600";

      const result = document.createElement("div");
      result.textContent = normalizeDisplayText(agent.text || agent.error || "Нет результата");
      result.style.whiteSpace = "pre-wrap";
      result.style.marginTop = "10px";
      result.style.fontSize = "13px";

      item.append(summary, result);
      teamBox.appendChild(item);
    });

    bubble.appendChild(teamBox);
  }
  if (role === "user" && String(text).trim() && !attachments.length) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const storedIndex = Number.isInteger(messageIndex) ? messageIndex : (() => {
      const activeChat = chats.find(item => item.id === currentChatId);
      return activeChat ? activeChat.messages.length : -1;
    })();
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "message-copy";
    editButton.textContent = "Изменить";
    editButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, true));
    const retryButton = document.createElement("button");
    retryButton.type = "button";
    retryButton.className = "message-copy";
    retryButton.textContent = "Повторить";
    retryButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, false));
    actions.append(editButton, retryButton);
    bubble.appendChild(actions);
  }

  if (role === "assistant" && String(text).trim()) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "message-copy";
    copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
    copyButton.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(String(text));
        } else {
          const field = document.createElement("textarea");
          field.value = String(text);
          document.body.appendChild(field);
          field.select();
          document.execCommand("copy");
          field.remove();
        }
        copyButton.innerHTML = '<span aria-hidden="true">✓</span> Скопировано';
        copyButton.classList.add("copied");
        setTimeout(() => {
          copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
          copyButton.classList.remove("copied");
        }, 1500);
      } catch (error) { copyButton.textContent = "Не удалось скопировать"; }
    });
    actions.appendChild(copyButton);
    bubble.appendChild(actions);
  }
  message.append(avatar, bubble);
  $("chat").appendChild(message);

  if (save) {
    if (!currentChatId) {
      currentChatId = Date.now().toString();
      chats.push({
        id: currentChatId,
        title: "Новый чат",
        messages: [],
        updatedAt: Date.now()
      });
    }

    const chat = chats.find(c => c.id === currentChatId);

    if (chat) {
      const entry = { role, text: String(text) };
      if (role === "assistant" && meta && meta.provider) {
        entry.provider = meta.provider;
        if (meta.model) entry.model = meta.model;
        if (meta.fallback_from) entry.fallback_from = meta.fallback_from;
        if (Array.isArray(meta.agents)) {
  entry.agents = meta.agents;
  }
      }
      chat.messages.push(entry);

      if (role === "user" && chat.messages.filter(m => m.role === "user").length === 1) {
        chat.title = makeChatTitle(text);
      }

      chat.updatedAt = Date.now();
      saveChats();
      renderHistory();
    }
  }

  const content = document.querySelector(".content");
  content.scrollTop = content.scrollHeight;
}


