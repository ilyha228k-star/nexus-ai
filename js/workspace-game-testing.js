async function sirenaWorkspaceTestGame(path,actions,durationMs){
 const scope=sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch=sirenaWorkspaceSessionToken(),p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл игры не найден в Workspace: "+p);
 const controller=new AbortController(),signal=controller.signal;
 const cancel=()=>controller.abort(),assertCurrent=()=>{
  if(signal.aborted||scope!==sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)||epoch!==sirenaWorkspaceSessionToken())throw Error("Сессия была изменена.");
 };
 const wait=ms=>new Promise((resolve,reject)=>{
  assertCurrent();
  const aborted=()=>{clearTimeout(timer);reject(Error("Сессия была изменена."));};
  const timer=setTimeout(()=>{signal.removeEventListener("abort",aborted);resolve();},ms);
  signal.addEventListener("abort",aborted,{once:true});
 });
 document.addEventListener("sirena-account-changing",cancel,{once:true});
 const frame=document.createElement("iframe");
 frame.title="SIRENA Game Test";frame.setAttribute("sandbox","allow-scripts");frame.setAttribute("referrerpolicy","no-referrer");
 frame.style.cssText="position:fixed;left:0;top:0;width:1280px;height:720px;opacity:.01;pointer-events:none;z-index:-1;border:0;background:#fff";document.body.appendChild(frame);
 try{
 const preview=sirenaWorkspacePreviewDocument(f,buildSirenaGameTestBootstrap());
 const loaded=new Promise((resolve,reject)=>{
  const aborted=()=>{cleanup();reject(Error("Сессия была изменена."));};
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener("abort",aborted);frame.onload=null;};
  const timer=setTimeout(()=>{cleanup();reject(Error("Игра не загрузилась в iframe за 12 секунд."));},12000);
  signal.addEventListener("abort",aborted,{once:true});frame.onload=()=>{cleanup();resolve();};
 });
 frame.srcdoc=preview.html;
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
 if(!report||!Array.isArray(report.errors)||!Array.isArray(report.checks)||!Array.isArray(report.collisions?.unexpected)||!Array.isArray(report.collisions?.missing)||!Array.isArray(report.layout?.offscreen)||!Array.isArray(report.layout?.overlaps)||!report.layout.documentOverflow)throw Error("Game Test вернул некорректный диагностический отчёт.");
 const screenshot=report.screenshotDataUrl;delete report.screenshotDataUrl;
 let shot=$("workspaceGameScreenshot");if(!shot){shot=document.createElement("div");shot.id="workspaceGameScreenshot";shot.style.cssText="position:fixed;right:16px;bottom:16px;width:min(480px,calc(100vw - 32px));max-height:48vh;overflow:auto;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 12px 48px rgba(0,0,0,.45);z-index:100000";document.body.appendChild(shot)}
 shot.replaceChildren();const header=document.createElement("div");header.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px";const heading=document.createElement("div");heading.textContent="Game Test · визуальный снимок";heading.style.cssText="font-weight:600";header.appendChild(heading);const close=document.createElement("button");close.type="button";close.textContent="Закрыть";close.style.cssText="border:1px solid var(--line);border-radius:8px;padding:5px 9px;background:var(--panel2);color:var(--text);cursor:pointer";close.onclick=()=>shot.remove();header.appendChild(close);shot.appendChild(header);
 if(typeof screenshot==="string"&&screenshot.length<=4*1024*1024&&/^data:image\/(png|jpeg);base64,/.test(screenshot)){const img=document.createElement("img");img.alt="Снимок тестируемой игры";img.src=screenshot;img.style.cssText="display:block;max-width:100%;max-height:420px;object-fit:contain;border-radius:8px;background:#fff";shot.appendChild(img)}else{const note=document.createElement("div");note.textContent="Снимок получить не удалось; диагностика DOM доступна.";shot.appendChild(note)}
 const collisionFail=report.collisions.expectedPairs&&(report.collisions.unexpected.length||report.collisions.missing.length);
 const checksFail=report.checks.some(x=>!x.passed);
 const layoutWarnings=report.layout.offscreen.length+report.layout.overlaps.length+(report.layout.documentOverflow.horizontal?1:0);
 const passed=report.errors.length===0&&!collisionFail&&!checksFail&&(report.rafFrames>0||report.canvasCount>0||report.interactiveCount>0);
 setSirenaWorkspaceStatus((passed?"Game Test пройден: ":"Game Test нашёл проблемы: ")+p+" · JS: "+report.errors.length+" · collision mismatches: "+(collisionFail?report.collisions.unexpected.length+report.collisions.missing.length:0)+" · layout warnings: "+layoutWarnings);
 return{success:passed,path:p,...report,screenshotCaptured:!!screenshot,layoutWarnings,note:"Визуальная проверка включает снимок, переполнение/перекрытия интерактивных элементов. Проверка игровой логики и AABB-коллизий доступна через __SIRENA_GAME_TEST_HOOKS__."};
 }finally{document.removeEventListener("sirena-account-changing",cancel);frame.remove();}
}
