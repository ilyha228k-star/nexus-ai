async function sirenaWorkspaceTestGame(path,actions,durationMs,options={}){
 const scope=sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch=sirenaWorkspaceSessionToken(),p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл игры не найден в Workspace: "+p);
 const controller=new AbortController(),signal=controller.signal;
 const cancel=()=>controller.abort(),assertCurrent=()=>{
  if(signal.aborted||scope!==sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)||epoch!==sirenaWorkspaceSessionToken()||(options.current&&!options.current()))throw Error("Сессия была изменена.");
 };
 const wait=ms=>new Promise((resolve,reject)=>{
  assertCurrent();
  const aborted=()=>{clearTimeout(timer);reject(Error("Сессия была изменена."));};
  const timer=setTimeout(()=>{signal.removeEventListener("abort",aborted);resolve();},ms);
  signal.addEventListener("abort",aborted,{once:true});
 });
 document.addEventListener("sirena-account-changing",cancel,{once:true});
 options.signal?.addEventListener("abort",cancel,{once:true});
 if(options.signal?.aborted)cancel();
 const frame=document.createElement("iframe");
 frame.title="SIRENA Game Test";frame.setAttribute("sandbox","allow-scripts");frame.setAttribute("referrerpolicy","no-referrer");
 const mobile=options.viewport==="mobile";
 frame.style.cssText="position:fixed;left:0;top:0;width:"+(mobile?390:1280)+"px;height:"+(mobile?844:720)+"px;opacity:.01;pointer-events:none;z-index:-1;border:0;background:#fff";
 try{
 assertCurrent();
 const preview=sirenaWorkspacePreviewDocument(f,buildSirenaGameTestBootstrap(),{localOnly:options.localOnly===true});
 const loaded=new Promise((resolve,reject)=>{
  const aborted=()=>{cleanup();reject(Error("Сессия была изменена."));};
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener("abort",aborted);frame.onload=null;};
  const timer=setTimeout(()=>{cleanup();reject(Error("Игра не загрузилась в iframe за 12 секунд."));},12000);
  signal.addEventListener("abort",aborted,{once:true});frame.onload=()=>{cleanup();frame.onload=cancel;resolve();};
 });
 frame.srcdoc=preview.html;document.body.appendChild(frame);
 await loaded;
 await wait(450);
 for(const action of (Array.isArray(actions)?actions:[])){assertCurrent();frame.contentWindow.postMessage({type:"sirena-game-action",action},"*");await wait(140)}
 await wait(Math.max(500,Math.min(6000,Number(durationMs)||1800)));
 assertCurrent();
 const report=await new Promise((resolve,reject)=>{
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener("abort",aborted);window.removeEventListener("message",listener);};
  const aborted=()=>{cleanup();reject(Error("Сессия была изменена."));};
  const listener=event=>{if(event.source!==frame.contentWindow||!event.data||event.data.type!=="sirena-game-report")return;cleanup();resolve(event.data.data);};
  const timer=setTimeout(()=>{cleanup();reject(Error("Игра не вернула диагностический отчёт."));},8500);
  signal.addEventListener("abort",aborted,{once:true});window.addEventListener("message",listener);frame.contentWindow.postMessage({type:"sirena-game-report"},"*");
 });
 assertCurrent();
 const {result,screenshot}=sirenaNormalizeGameReport(report,p);
 if(options.present===false){assertCurrent();return {result,screenshot};}
 let shot=$("workspaceGameScreenshot");if(!shot){shot=document.createElement("div");shot.id="workspaceGameScreenshot";shot.style.cssText="position:fixed;right:16px;bottom:16px;width:min(480px,calc(100vw - 32px));max-height:48vh;overflow:auto;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 12px 48px rgba(0,0,0,.45);z-index:100000";document.body.appendChild(shot)}
 shot.replaceChildren();const header=document.createElement("div");header.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px";const heading=document.createElement("div");heading.textContent="Game Test · диагностический снимок";heading.style.cssText="font-weight:600";header.appendChild(heading);const close=document.createElement("button");close.type="button";close.textContent="Закрыть";close.style.cssText="border:1px solid var(--line);border-radius:8px;padding:5px 9px;background:var(--panel2);color:var(--text);cursor:pointer";close.onclick=()=>shot.remove();header.appendChild(close);shot.appendChild(header);
 if(screenshot){const img=document.createElement("img");img.alt="Снимок тестируемой игры";img.src=screenshot;img.style.cssText="display:block;max-width:100%;max-height:420px;object-fit:contain;border-radius:8px;background:#fff";shot.appendChild(img)}else{const note=document.createElement("div");note.textContent="Снимок получить не удалось; диагностика DOM доступна.";shot.appendChild(note)}
 const assessmentLabels={smoke_pass:"Базовая диагностика: ошибки не обнаружены",hooks_reported:"Базовая диагностика + самоотчёт игры",problems:"Game Test: обнаружены проблемы",incomplete:"Game Test: диагностика неполная"};
 setSirenaWorkspaceStatus(assessmentLabels[result.assessment]+" · "+p+" · JS: "+result.diagnosticCounts.errors+" · console.error: "+result.diagnosticCounts.consoleErrors+" · AABB: "+result.diagnosticCounts.collisionMismatches+" · UI: "+result.layoutWarnings+(result.diagnosticsTruncated?" · покрытие ограничено":"")+(result.textTruncations?" · текстовых фрагментов сокращено: "+result.textTruncations:"")+" · прохождение игры не подтверждено.",!result.success);
 return result;
 }finally{document.removeEventListener("sirena-account-changing",cancel);options.signal?.removeEventListener("abort",cancel);frame.onload=null;frame.remove();}
}
