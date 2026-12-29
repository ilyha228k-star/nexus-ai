async function sirenaWorkspaceTestGame(path,actions,durationMs){
 const p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл игры не найден в Workspace: "+p);
 let frame=$("workspacePreviewFrame");
 if(!frame){frame=document.createElement("iframe");frame.id="workspacePreviewFrame";frame.title="SIRENA Game Test";frame.setAttribute("sandbox","allow-scripts");}
 frame.style.cssText="position:fixed;left:0;top:0;width:1280px;height:720px;opacity:.01;pointer-events:none;z-index:-1;border:0;background:#fff";document.body.appendChild(frame);
 const parser=new DOMParser(),doc=parser.parseFromString(f.content,"text/html"),dir=p.includes("/")?p.slice(0,p.lastIndexOf("/")+1):"",assets=sirenaWorkspaceFiles.filter(x=>x.path.startsWith(dir)&&x.path!==p);
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";policy.content="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; connect-src https://cdn.jsdelivr.net https://unpkg.com; worker-src blob:; font-src data: https://cdn.jsdelivr.net https://unpkg.com";doc.head.prepend(policy);
 const bootstrap=doc.createElement("script");
 bootstrap.textContent=buildSirenaGameTestBootstrap();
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
