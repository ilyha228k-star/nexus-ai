"use strict";

// An explicit, ephemeral proposal, never an agent workspace tool or chat turn.
let sirenaWorkspacePatchState=null;
let sirenaWorkspacePatchUI=null;
let sirenaWorkspacePatchUndo=null;
const SIRENA_WORKSPACE_PATCH_SELECTION_MAX=3000;
const SIRENA_WORKSPACE_PATCH_TASK_MAX=1000;

function sirenaWorkspacePatchTextSafe(value){
  return typeof value==="string"&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)&&
    new TextDecoder("utf-8").decode(new TextEncoder().encode(value))===value;
}
function sirenaWorkspacePatchLooksPrivate(value){
  // Conservative detection of common literal secrets. Selection review is
  // still required; arbitrary credentials cannot all be recognized by regex.
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{15,}|gsk_[A-Za-z0-9_-]{15,}|AIza[A-Za-z0-9_-]{30,}|gh[pousr]_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b|Bearer\s+[A-Za-z0-9._~+\/-]{12,}|(?:api[_-]?key|access[_-]?token|client[_-]?secret|private[_-]?key|password|secret|token|authorization)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']/i.test(value);
}
function sirenaWorkspacePatchSelectedProvider(){
  // Do not let a temporarily disabled experimental preference silently fall
  // back to Auto. The user must explicitly choose an eligible provider.
  const select=$("providerSelect"),preference=normalizeSirenaProviderPreference(settings.preferredProvider);
  const selected=getSelectedProvider();
  if(!["auto","qwen"].includes(preference)||!["auto","qwen"].includes(selected)||
    !["auto","qwen"].includes(select?.value))throw Error("Правка доступна только с Auto или Qwen. Выбери модель явно.");
  if(multiAiMode)throw Error("Для одной правки выключи Multi-AI.");
  if(busy)throw Error("Дождись завершения текущего ответа.");
  return selected;
}
function sirenaWorkspacePatchSnapshot(){
  const path=$("workspaceFilePath").value.trim(),editor=$("workspaceFileContent");
  if(!sirenaWorkspaceValidPath(path)||sirenaWorkspaceSnapshotPrivatePath(path))throw Error("Выбери обычный текстовый файл без учётных данных.");
  const record=sirenaWorkspaceFiles.find(file=>file.path===path);
  if(!record||record.encoding==="base64"||editor.readOnly||!sirenaWorkspaceTextFile(path,record.mime_type))throw Error("Сначала выбери сохранённый текстовый файл.");
  const recordVersion=JSON.stringify(record);
  if(sirenaWorkspaceSelected!==path||sirenaWorkspaceEditorBaseline.path!==path||sirenaWorkspaceEditorBaseline.record!==recordVersion)
    throw Error("Сохранённая версия файла изменилась. Открой нужный файл заново.");
  const full=editor.value,start=editor.selectionStart,end=editor.selectionEnd,source=full.slice(start,end);
  if(!source.trim()||end<=start)throw Error("Выдели в редакторе только тот фрагмент, который нужно исправить.");
  if(source.length>SIRENA_WORKSPACE_PATCH_SELECTION_MAX)throw Error("Выделение не должно превышать 3 000 символов.");
  if(!sirenaWorkspacePatchTextSafe(source)||sirenaWorkspacePatchLooksPrivate(source))throw Error("Выделение содержит недопустимый текст или возможный секрет.");
  return{path,full,start,end,source,recordVersion,scope:sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch:sirenaWorkspaceSessionToken()};
}
function sirenaWorkspacePatchCurrent(snapshot){
  if(!snapshot||snapshot.scope!==sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)||snapshot.epoch!==sirenaWorkspaceSessionToken())return false;
  const editor=$("workspaceFileContent"),record=sirenaWorkspaceFiles.find(file=>file.path===snapshot.path);
  return !!record&&!editor.readOnly&&sirenaWorkspaceSelected===snapshot.path&&$("workspaceFilePath").value.trim()===snapshot.path&&
    sirenaWorkspaceEditorBaseline.path===snapshot.path&&sirenaWorkspaceEditorBaseline.record===snapshot.recordVersion&&
    JSON.stringify(record)===snapshot.recordVersion&&editor.value===snapshot.full&&editor.value.slice(snapshot.start,snapshot.end)===snapshot.source;
}
// One local undo only. Keep the exact unsaved draft, never a stored-file reload.
function clearSirenaWorkspacePatchUndo(){
  sirenaWorkspacePatchUndo=null;
  const button=sirenaWorkspacePatchUI?.undo;
  if(button){button.hidden=true;button.style.display="none";}
}
function refreshSirenaWorkspacePatchUndo(){
  if(sirenaWorkspacePatchUndo&&!sirenaWorkspacePatchCurrent(sirenaWorkspacePatchUndo.after))
    clearSirenaWorkspacePatchUndo();
}
function undoSirenaWorkspacePatch(){
  const undo=sirenaWorkspacePatchUndo;
  if(!undo)return;
  if(!sirenaWorkspacePatchCurrent(undo.after)){
    clearSirenaWorkspacePatchUndo();
    setSirenaWorkspaceStatus("Файл или черновик изменился. Отмена правки недоступна; текущий текст сохранён в редакторе.",true);
    return;
  }
  const editor=$("workspaceFileContent");
  clearSirenaWorkspacePatchUndo();
  resetSirenaWorkspacePatch();
  if(typeof clearSirenaWorkspaceDiff==="function")clearSirenaWorkspaceDiff();
  editor.value=undo.before;
  editor.focus();
  editor.setSelectionRange(undo.start,undo.end,undo.direction);
  setSirenaWorkspaceStatus("Последняя правка ИИ отменена. Восстановлен предыдущий черновик; файл не сохранён.");
}
function sirenaWorkspacePatchCandidate(snapshot,patch){
  if(!patch||typeof patch!=="object"||Array.isArray(patch)||Object.keys(patch).length!==2||!Object.hasOwn(patch,"old")||!Object.hasOwn(patch,"new")||
    !sirenaWorkspacePatchTextSafe(patch.old)||!sirenaWorkspacePatchTextSafe(patch.new)||!patch.old.trim()||!patch.new.trim()||
    patch.old.length>500||patch.new.length>1400||patch.old===patch.new||
    sirenaWorkspacePatchLooksPrivate(patch.old)||sirenaWorkspacePatchLooksPrivate(patch.new))throw Error("Модель не вернула законченную точную замену.");
  const relative=snapshot.source.indexOf(patch.old);
  if(relative<0||snapshot.source.indexOf(patch.old,relative+1)>=0)throw Error("Старый фрагмент не найден однозначно в выделении.");
  const start=snapshot.start+relative,end=start+patch.old.length;
  if(start<snapshot.start||end>snapshot.end||snapshot.full.slice(start,end)!==patch.old)throw Error("Замена выходит за пределы выделения.");
  const value=snapshot.full.slice(0,start)+patch.new+snapshot.full.slice(end);
  if(value.length>SIRENA_WORKSPACE_MAX_TOTAL)throw Error("Правка превышает лимит текстового файла.");
  if(/\.json$/i.test(snapshot.path)){try{JSON.parse(value);}catch(_){throw Error("После замены JSON-файл некорректен.");}}
  return{value,start,end:start+patch.new.length};
}
function resetSirenaWorkspacePatch(message=""){
  const state=sirenaWorkspacePatchState; sirenaWorkspacePatchState=null;
  if(state?.timer)clearTimeout(state.timer);
  state?.controller?.abort();
  const ui=sirenaWorkspacePatchUI;
  if(ui){ui.panel.hidden=true;ui.panel.style.display="none";ui.source.textContent="";ui.target.textContent="";ui.task.value="";ui.before.textContent="";ui.after.textContent="";ui.compare.hidden=true;ui.status.textContent="";ui.send.disabled=false;ui.task.disabled=false;ui.apply.disabled=true;}
  if(message&&state)setSirenaWorkspaceStatus(message,true);
}
function initSirenaWorkspacePatchUI(attachButton){
  if(sirenaWorkspacePatchUI)return;
  const open=document.createElement("button");open.type="button";open.className="option";open.id="workspacePatchOpen";open.textContent="Предложить правку";
  open.title="Выдели код и запроси одну точную замену через Qwen. Без записи или запуска.";
  attachButton.after(open);
  const undo=document.createElement("button");undo.type="button";undo.className="option";undo.id="workspacePatchUndo";undo.textContent="Отменить последнюю правку ИИ";
  undo.title="Восстановить черновик до последней правки. Доступно только до следующего изменения или сохранения.";
  undo.hidden=true;undo.style.display="none";undo.onclick=undoSirenaWorkspacePatch;open.after(undo);
  const panel=document.createElement("section");panel.id="workspacePatchPanel";panel.hidden=true;
  panel.setAttribute("aria-label","Одна правка Qwen");
  panel.style.cssText="display:flex;flex-direction:column;gap:8px;min-width:0;border:1px solid var(--border);border-radius:10px;padding:10px;";
  panel.style.display="none";
  const target=document.createElement("div");target.id="workspacePatchTarget";target.className="settings-help";
  const info=document.createElement("small");info.className="settings-help";info.textContent="Qwen 3.8 27B · Groq · 1 запрос. Отправится только выделение ниже и задача. Проверь отсутствие секретов: проверка формата не находит все ключи.";
  const source=document.createElement("pre");source.id="workspacePatchSource";source.setAttribute("aria-label","Точный текст для отправки");
  const preStyle="white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;margin:0;padding:8px;border:1px solid var(--border);border-radius:6px;font-size:12px;";
  source.style.cssText=preStyle;
  const task=document.createElement("textarea");task.id="workspacePatchTask";task.className="tool-input";task.rows=2;task.maxLength=SIRENA_WORKSPACE_PATCH_TASK_MAX;task.placeholder="Что изменить в выделении?";task.setAttribute("aria-label","Задача для одной правки");
  const confirmText=document.createElement("small");confirmText.className="settings-help";confirmText.textContent="Предложение проверяется только на точное совпадение. Код не сохраняется и не запускается.";
  const controls=document.createElement("div");controls.style.cssText="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px";
  const button=(id,label,cls="option")=>{const b=document.createElement("button");b.type="button";b.id=id;b.className=cls;b.textContent=label;return b;};
  const send=button("workspacePatchSend","Предложить · 1 запрос","primary-btn"),cancel=button("workspacePatchDiscard","Отменить"),apply=button("workspacePatchApply","В черновик редактора","primary-btn");apply.disabled=true;
  controls.append(send,cancel,apply);
  const status=document.createElement("div");status.id="workspacePatchStatus";status.setAttribute("role","status");status.setAttribute("aria-live","polite");status.className="settings-help";
  const compare=document.createElement("div");compare.id="workspacePatchCompare";compare.hidden=true;
  const oldLabel=document.createElement("small");oldLabel.textContent="До";const before=document.createElement("pre");before.id="workspacePatchBefore";before.style.cssText=preStyle;
  const newLabel=document.createElement("small");newLabel.textContent="После";const after=document.createElement("pre");after.id="workspacePatchAfter";after.style.cssText=preStyle;
  compare.append(oldLabel,before,newLabel,after);
  panel.append(target,info,source,task,confirmText,controls,status,compare);
  $("workspaceStatus").before(panel);
  const ui={panel,source,target,task,send,cancel,apply,status,compare,before,after,undo};sirenaWorkspacePatchUI=ui;
  open.onclick=()=>{
    if(sirenaWorkspacePatchState?.controller)return;
    resetSirenaWorkspacePatch();
    try{
      const provider=sirenaWorkspacePatchSelectedProvider(),snapshot=sirenaWorkspacePatchSnapshot();
      clearSirenaWorkspacePatchUndo();
      sirenaWorkspacePatchState={snapshot,provider,proposal:null,controller:null};
      panel.hidden=false;panel.style.display="flex";target.textContent=snapshot.path+" · "+snapshot.source.length+" символов · "+(provider==="auto"?"Auto → Qwen":"Qwen");
      source.textContent=snapshot.source;task.focus();
    }catch(error){setSirenaWorkspaceStatus(error.message,true);}
  };
  cancel.onclick=()=>resetSirenaWorkspacePatch("Предложение отменено. Файл не изменён.");
  send.onclick=async()=>{
    const state=sirenaWorkspacePatchState;
    if(!state||state.controller||state.proposal)return;
    const instruction=task.value;
    try{
      if(!sirenaWorkspacePatchCurrent(state.snapshot))throw Error("Файл изменился. Открой новую правку.");
      if(sirenaWorkspacePatchSelectedProvider()!==state.provider)throw Error("Выбрана другая модель. Открой новую правку.");
      if(!instruction.trim()||instruction.length>SIRENA_WORKSPACE_PATCH_TASK_MAX||!sirenaWorkspacePatchTextSafe(instruction)||sirenaWorkspacePatchLooksPrivate(instruction))
        throw Error("Введи короткую задачу без ключей и учётных данных.");
    }catch(error){status.textContent=error.message;return;}
    const controller=new AbortController();state.controller=controller;
    state.timer=setTimeout(()=>controller.abort(),45000);send.disabled=true;task.disabled=true;status.textContent="Qwen предлагает одну замену…";
    try{
      let access;
      try{access=await sirenaGenerationAccess(controller.signal);}catch(_){throw Error("Нет доступа к модели. Проверь вход в SIRENA.");}
      if(sirenaWorkspacePatchState!==state||!sirenaWorkspacePatchCurrent(state.snapshot)||controller.signal.aborted)throw Error("Правка отменена.");
      // Only task and the selected exact span leave the browser. Path, full
      // editor baseline, other files, chat history and proposed code stay local.
      let response;
      try{response=await fetch(API_BASE+"/chat",{method:"POST",...access,credentials:"omit",cache:"no-store",redirect:"error",signal:controller.signal,
        body:JSON.stringify({workspace_patch:true,provider:state.provider,task:instruction,selection:state.snapshot.source})});}
      catch(_){throw Error("Не удалось связаться с SIRENA. Повтори запрос вручную позже.");}
      const data=await response.json().catch(()=>null);
      if(controller.signal.aborted||sirenaWorkspacePatchState!==state||!sirenaWorkspacePatchCurrent(state.snapshot))throw Error("Файл изменился или запрос отменён.");
      if(!response.ok||data?.success!==true){
        if(response.status===429)throw Error("Лимит Qwen исчерпан. Повтори позже вручную.");
        if(response.status===401||response.status===403)throw Error("Нет доступа к модели. Проверь вход и выбранную модель.");
        throw Error("Qwen не вернул завершённую правку. Файл не изменён.");
      }
      if(data.provider!=="qwen"||data.model!=="qwen/qwen3.8-27b"||data.incomplete===true||data.fallback_from)throw Error("Не подтверждена выбранная модель.");
      if(data.patch?.unsupported===true&&Object.keys(data.patch).length===1)throw Error("Эту задачу нельзя выполнить одной точной заменой. Выдели меньший фрагмент или уточни задачу.");
      sirenaWorkspacePatchCandidate(state.snapshot,data.patch);
      state.proposal={old:data.patch.old,new:data.patch.new};
      before.textContent=state.proposal.old;after.textContent=state.proposal.new;compare.hidden=false;apply.disabled=false;
      status.textContent="Совпадение проверено. Код не запускался; сохранишь его отдельно.";
      apply.focus();
    }catch(error){
      if(sirenaWorkspacePatchState===state){
        // Only locally generated messages are used. No remote response text
        // can become persisted chat/history or an executable preview.
        status.textContent=controller.signal.aborted?"Запрос остановлен или истекло время ожидания. Файл не изменён.":String(error.message||"Правка не создана.");
      }
    }finally{
      clearTimeout(state.timer);state.timer=null;state.controller=null;
      if(sirenaWorkspacePatchState===state){send.disabled=Boolean(state.proposal);task.disabled=Boolean(state.proposal);}
    }
  };
  apply.onclick=()=>{
    const state=sirenaWorkspacePatchState;if(!state?.proposal||state.controller)return;
    try{
      if(!sirenaWorkspacePatchCurrent(state.snapshot))throw Error("Файл изменился. Правка не применена; открой новую.");
      const result=sirenaWorkspacePatchCandidate(state.snapshot,state.proposal),editor=$("workspaceFileContent");
      // Do not call workspaceSave/Operation, preview, game test or chat.
      const beforeSelection={start:editor.selectionStart,end:editor.selectionEnd,direction:editor.selectionDirection};
      if(typeof clearSirenaWorkspaceDiff==="function")clearSirenaWorkspaceDiff();
      editor.value=result.value;editor.setSelectionRange(result.start,result.end);
      clearSirenaWorkspacePatchUndo();
      const snapshot=state.snapshot;
      // Store the actual DOM value (textarea normalizes newlines) and metadata
      // against which all later undo attempts must match exactly.
      const post=editor.value,start=editor.selectionStart,end=editor.selectionEnd;
      sirenaWorkspacePatchUndo={before:snapshot.full,...beforeSelection,
        after:{path:snapshot.path,scope:snapshot.scope,epoch:snapshot.epoch,recordVersion:snapshot.recordVersion,full:post,start,end,source:post.slice(start,end)}};
      undo.hidden=false;undo.style.display="";
      resetSirenaWorkspacePatch();editor.focus();
      setSirenaWorkspaceStatus("Правка внесена только в черновик редактора. Проверь код и нажми «Сохранить», если всё верно.");
    }catch(error){resetSirenaWorkspacePatch(error.message);}
  };
  task.addEventListener("keydown",event=>{
    if((event.ctrlKey||event.metaKey)&&event.key==="Enter"){event.preventDefault();if(!send.disabled)send.click();}
    if(event.key==="Escape"){event.preventDefault();cancel.click();}
  });
  $("workspaceFileContent").addEventListener("input",()=>{clearSirenaWorkspacePatchUndo();resetSirenaWorkspacePatch("Текст изменён. Предложение отменено.");});
  $("workspaceFilePath").addEventListener("input",()=>{clearSirenaWorkspacePatchUndo();resetSirenaWorkspacePatch("Путь изменён. Предложение отменено.");});
  document.addEventListener("sirena-account-changing",()=>{clearSirenaWorkspacePatchUndo();resetSirenaWorkspacePatch();});
  window.addEventListener("pagehide",clearSirenaWorkspacePatchUndo);
}
