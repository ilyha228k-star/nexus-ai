"use strict";

// Manual, model-free browser smoke check of a saved local HTML project.
// Scope the in-memory result to an unchanged file/project/account/view.
let sirenaManualGameUI=null,sirenaManualGameState=null;
function sirenaManualGameProjectVersion(){
  if(sirenaWorkspaceFiles.length>SIRENA_WORKSPACE_MAX_FILES||
    sirenaWorkspaceFiles.reduce((n,f)=>n+f.content.length,0)>SIRENA_WORKSPACE_MAX_TOTAL)
    throw Error("Размер сохранённых файлов превышает лимит Мастерской.");
  return JSON.stringify(sirenaWorkspaceFiles);
}
function sirenaManualGameSnapshot(){
  if(!sirenaWorkspaceDiffHostVisible()||!sirenaWorkspaceDiffScopeCurrent())
    throw Error("Сначала открой Мастерскую в текущем аккаунте.");
  const path=$("workspaceFilePath").value, editor=$("workspaceFileContent"),file=sirenaWorkspaceFiles.find(f=>f.path===path);
  if(!file||!sirenaWorkspaceValidPath(path)||!/\.html?$/i.test(path)||editor.readOnly||
      sirenaWorkspaceSelected!==path||sirenaWorkspaceEditorBaseline.path!==path)
    throw Error("Выбери сохранённый HTML-файл игры.");
  if(sirenaWorkspaceEditorHasChanges())throw Error("Есть несохранённый черновик. Сначала сохрани файл.");
  if(JSON.stringify(file)!==sirenaWorkspaceEditorBaseline.record)throw Error("Сохранённый файл изменился. Открой его заново.");
  return {path,scope:sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch:sirenaWorkspaceSessionToken(),
    version:sirenaManualGameProjectVersion(),view:document.querySelector(".view.active")?.id,
    viewport:sirenaManualGameUI.viewport.value};
}
function sirenaManualGameCurrent(snapshot){
  if(!snapshot||!sirenaWorkspaceDiffHostVisible()||!sirenaWorkspaceDiffScopeCurrent()||
    snapshot.scope!==sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)||snapshot.epoch!==sirenaWorkspaceSessionToken()||
    snapshot.view!==document.querySelector(".view.active")?.id||
    snapshot.viewport!==sirenaManualGameUI.viewport.value||
    snapshot.path!==sirenaWorkspaceSelected||snapshot.path!==$("workspaceFilePath").value||sirenaWorkspaceEditorHasChanges())return false;
  try{return snapshot.version===sirenaManualGameProjectVersion();}
  catch(_){return false;}
}
function clearSirenaManualGameCheck(){
  const state=sirenaManualGameState; sirenaManualGameState=null;
  state?.controller.abort();
  const ui=sirenaManualGameUI;
  if(!ui)return;
  ui.panel.hidden=true;ui.panel.style.display="none";ui.open.setAttribute("aria-expanded","false");
  ui.summary.textContent="";ui.results.replaceChildren();ui.start.disabled=false;ui.viewport.disabled=false;ui.close.textContent="Закрыть";
}
function refreshSirenaManualGameCheck(){
  if(sirenaManualGameState&&!sirenaManualGameCurrent(sirenaManualGameState.snapshot))clearSirenaManualGameCheck();
}
function renderSirenaManualGameResult(data){
  const {result:r,screenshot}=data,ui=sirenaManualGameUI;
  const labels={smoke_pass:"Основные ошибки не найдены",hooks_reported:"Диагностика + самоотчёт игры",problems:"Обнаружены проблемы",incomplete:"Диагностика неполная"};
  const d=r.diagnosticCounts;
  ui.summary.textContent=labels[r.assessment]+" · "+r.path+" · "+r.layout.viewport.width+" × "+r.layout.viewport.height;
  const add=(tag,text,parent=ui.results)=>{const el=document.createElement(tag);el.textContent=text;el.style.overflowWrap="anywhere";parent.append(el);return el;};
  add("div","Ошибки JS: "+d.errors+" · console.error: "+d.consoleErrors+" · Предупреждения интерфейса: "+d.layoutWarnings);
  add("div","Самопроверки игры: "+d.checks+" (неуспешных: "+d.checksFailed+") · Несоответствия AABB: "+(r.collisions.available?d.collisionMismatches:"нет данных"));
  add("small","Прохождение игры не подтверждено. WebGL — только доступность контекста; самопроверки и AABB используют данные самой игры.");
  if(r.diagnosticsTruncated||r.textTruncations)add("div","Покрытие или текст ограничены. В подробном отчёте отмечено, что сокращено.");
  if(d.errors||d.consoleErrors){
    const list=document.createElement("ul");list.style.cssText="margin:0;padding-left:20px;overflow-wrap:anywhere";
    for(const err of [...r.errors,...r.consoleErrors])add("li",err,list);
    ui.results.append(list);
  }
  const details=document.createElement("details"),head=document.createElement("summary");head.textContent="Подробный отчёт";details.append(head);
  const pre=add("pre",JSON.stringify(r,null,2),details);pre.style.cssText="max-height:320px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace;min-width:0";
  ui.results.append(details);
  if(screenshot){
    const img=document.createElement("img");img.alt="Диагностический снимок (может содержать только Canvas)";img.src=screenshot;
    img.style.cssText="width:auto;max-width:100%;max-height:260px;object-fit:contain;border-radius:8px";ui.results.append(img);
  }
}
function initSirenaManualGameCheck(attachButton){
  if(sirenaManualGameUI||!attachButton)return;
  const open=document.createElement("button");open.type="button";open.className="option";open.id="workspaceManualGameOpen";open.textContent="Проверить игру";
  open.setAttribute("aria-controls","workspaceManualGamePanel");open.setAttribute("aria-expanded","false");attachButton.after(open);
  const panel=document.createElement("section");panel.id="workspaceManualGamePanel";panel.hidden=true;panel.setAttribute("aria-label","Локальная диагностика игры");
  panel.style.cssText="display:none;flex-direction:column;gap:8px;min-width:0;padding:10px;border:1px solid var(--border);border-radius:10px";
  const title=document.createElement("strong");title.textContent="Локальная диагностика HTML";
  const row=document.createElement("div");row.className="origin-row";row.style.cssText="gap:8px;flex-wrap:wrap";
  const viewport=document.createElement("select");viewport.className="tool-input";viewport.id="workspaceManualGameViewport";viewport.setAttribute("aria-label","Размер тестового окна");viewport.style.cssText="width:auto;max-width:100%";
  for(const [value,name] of [["desktop","1280 × 720"],["mobile","390 × 844"]]){const option=document.createElement("option");option.value=value;option.textContent=name;viewport.append(option);}
  const start=document.createElement("button");start.id="workspaceManualGameStart";start.type="button";start.className="option";start.textContent="Запустить";
  const close=document.createElement("button");close.id="workspaceManualGameClose";close.type="button";close.className="option";close.textContent="Закрыть";
  row.append(viewport,start,close);
  const help=document.createElement("small");help.className="settings-help";help.textContent="Сохранённые файлы, без ИИ и без CDN. Базовая проверка запуска и интерфейса, без игровых действий. Запускай только доверенный код: браузерный iframe не является сетевым файрволом.";
  const summary=document.createElement("div");summary.id="workspaceManualGameSummary";summary.className="settings-help";summary.setAttribute("role","status");summary.style.overflowWrap="anywhere";
  const results=document.createElement("div");results.id="workspaceManualGameResults";results.style.cssText="display:flex;flex-direction:column;gap:6px;min-width:0";
  panel.append(title,help,row,summary,results);$("workspaceStatus").before(panel);
  const ui=sirenaManualGameUI={open,panel,viewport,start,close,summary,results};
  open.onclick=()=>{
    clearSirenaManualGameCheck();
    panel.hidden=false;panel.style.display="flex";open.setAttribute("aria-expanded","true");
    summary.textContent="Выбери размер тестового окна и нажми «Запустить».";start.focus();
  };
  close.onclick=()=>{clearSirenaManualGameCheck();open.focus();};
  panel.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();close.click();}});
  viewport.addEventListener("change",()=>{
    if(sirenaManualGameState){sirenaManualGameState.controller.abort();sirenaManualGameState=null;results.replaceChildren();summary.textContent="Настройки изменились. Запусти проверку заново.";}
  });
  start.onclick=async()=>{
    if(sirenaManualGameState?.running)return;
    results.replaceChildren();
    try{
      const snapshot=sirenaManualGameSnapshot(),controller=new AbortController(),state={snapshot,controller,running:true};
      sirenaManualGameState=state;start.disabled=true;viewport.disabled=true;close.textContent="Отменить";
      summary.textContent="Проверка сохранённого файла: "+snapshot.path+"…";
      const current=()=>sirenaManualGameState===state&&sirenaManualGameCurrent(snapshot);
      try{
        const data=await sirenaWorkspaceTestGame(snapshot.path,[],1800,{signal:controller.signal,current,viewport:snapshot.viewport,localOnly:true,present:false});
        if(current())renderSirenaManualGameResult(data);
      }catch(error){if(current())summary.textContent="Проверка не завершена: "+error.message;}
      finally{
        if(current()){state.running=false;start.disabled=false;viewport.disabled=false;close.textContent="Закрыть";}
        else if(sirenaManualGameState===state)clearSirenaManualGameCheck();
      }
    }catch(error){summary.textContent=error.message;}
  };
  for(const id of ["workspaceFilePath","workspaceFileContent"])$(id).addEventListener("input",()=>{if(sirenaManualGameState)clearSirenaManualGameCheck();});
  document.addEventListener("sirena-account-changing",clearSirenaManualGameCheck);
  window.addEventListener("pagehide",clearSirenaManualGameCheck);
}
