"use strict";

// Local, explicit read-only comparison. No model, file mutation or persistence.
const SIRENA_DIFF_MAX_CHARS=300000;
const SIRENA_DIFF_MAX_LINES=10000;
const SIRENA_DIFF_MAX_CELLS=500000;
const SIRENA_DIFF_MAX_ROWS_SIDE=125;
const SIRENA_DIFF_MAX_CHARS_SIDE=32768;
const SIRENA_DIFF_MAX_LINE_PREVIEW=2048;
const sirenaDiffNormalize=value=>value.replace(/\r\n?/g,"\n");
function sirenaDiffLines(value){
  // Retain each line terminator so a final newline-only edit is not lost.
  return value.match(/[^\n]*\n|[^\n]+$/g)||[];
}
function sirenaWorkspaceComputeDiff(saved,draft){
  if(typeof saved!=="string"||typeof draft!=="string"||saved.length>SIRENA_DIFF_MAX_CHARS||draft.length>SIRENA_DIFF_MAX_CHARS)
    throw Error("Сравнение доступно для текста до 300 000 символов.");
  saved=sirenaDiffNormalize(saved);draft=sirenaDiffNormalize(draft);
  const a=sirenaDiffLines(saved),b=sirenaDiffLines(draft);
  if(a.length>SIRENA_DIFF_MAX_LINES||b.length>SIRENA_DIFF_MAX_LINES)throw Error("Сравнение доступно для файлов до 10 000 строк.");
  const result={equal:saved===draft,coarse:false,added:0,removed:0,rows:[],omitted:0,truncated:0,
    newlineChanged:saved.endsWith("\n")!==draft.endsWith("\n"),beforeLines:a.length,afterLines:b.length};
  if(result.equal)return result;
  let start=0,endA=a.length,endB=b.length;
  while(start<endA&&start<endB&&a[start]===b[start])start++;
  while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
  const m=endA-start,n=endB-start;
  const budget={before:{rows:0,chars:0},after:{rows:0,chars:0}};
  const append=(side,index,line)=>{
    const limit=budget[side];
    if(limit.rows>=SIRENA_DIFF_MAX_ROWS_SIDE||limit.chars>=SIRENA_DIFF_MAX_CHARS_SIDE){result.omitted++;return;}
    const content=line.endsWith("\n")?line.slice(0,-1):line;
    let clip=Math.min(content.length,SIRENA_DIFF_MAX_LINE_PREVIEW,SIRENA_DIFF_MAX_CHARS_SIDE-limit.chars);
    // Avoid splitting a surrogate pair at a preview cap.
    if(clip<content.length&&clip>0&&/[\uD800-\uDBFF]/.test(content[clip-1]))clip--;
    const shortened=clip<content.length;
    if(shortened)result.truncated++;
    result.rows.push({side,line:index+1,text:content.slice(0,clip),truncated:shortened});
    limit.rows++;limit.chars+=clip;
  };
  const remove=i=>{result.removed++;append("before",start+i,a[start+i]);};
  const add=j=>{result.added++;append("after",start+j,b[start+j]);};
  if(!m||!n){
    for(let i=0;i<m;i++)remove(i);
    for(let j=0;j<n;j++)add(j);
    return result;
  }
  const cells=(m+1)*(n+1);
  if(cells>SIRENA_DIFF_MAX_CELLS){
    // Common prefix/suffix are exact; not every line in the changed middle
    // is necessarily different. Do not invent a count of changes.
    result.coarse=true;result.added=null;result.removed=null;
    result.beforeBlock={first:start+1,last:endA};result.afterBlock={first:start+1,last:endB};
    for(let i=start;i<endA;i++)append("before",i,a[i]);
    for(let i=start;i<endB;i++)append("after",i,b[i]);
    return result;
  }
  // Intern line strings so the capped LCS performs numeric comparisons only.
  const ids=new Map();
  const token=value=>{let id=ids.get(value);if(id===undefined){id=ids.size+1;ids.set(value,id);}return id;};
  const aa=a.slice(start,endA).map(token),bb=b.slice(start,endB).map(token);
  const width=n+1,dp=new Uint16Array(cells);
  for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--){
    const p=i*width+j;
    dp[p]=aa[i]===bb[j]?dp[p+width+1]+1:Math.max(dp[p+1],dp[p+width]);
  }
  let i=0,j=0;
  while(i<m&&j<n){
    if(aa[i]===bb[j]){i++;j++;}
    else if(dp[(i+1)*width+j]>=dp[i*width+j+1])remove(i++);
    else add(j++);
  }
  while(i<m)remove(i++);
  while(j<n)add(j++);
  return result;
}

let sirenaWorkspaceDiffState=null,sirenaWorkspaceDiffUI=null;
function sirenaWorkspaceDiffHostVisible(){
  return $("toolsView")?.classList.contains("active")||($("extensionsView")?.classList.contains("active")&&$("pluginsPane")?.classList.contains("active"));
}
function sirenaWorkspaceDiffScopeCurrent(){
  return !sirenaWorkspaceTreeAuthPending()&&(sirenaAuth?.currentUser?.uid||null)===sirenaLocalWorkspaceUid;
}
function clearSirenaWorkspaceDiff(){
  sirenaWorkspaceDiffState=null;
  const ui=sirenaWorkspaceDiffUI;
  if(!ui)return;
  ui.panel.hidden=true;ui.panel.style.display="none";
  ui.info.textContent="";ui.warning.textContent="";ui.rows.replaceChildren();
  ui.open.setAttribute("aria-expanded","false");
}
function sirenaWorkspaceDiffCurrent(snapshot){
  if(!snapshot||!sirenaWorkspaceDiffHostVisible()||!sirenaWorkspaceDiffScopeCurrent()||
     snapshot.scope!==sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)||snapshot.epoch!==sirenaWorkspaceSessionToken())return false;
  const editor=$("workspaceFileContent"),record=sirenaWorkspaceFiles.find(f=>f.path===snapshot.path);
  return !!record&&typeof record.content==="string"&&record.content.length<=SIRENA_DIFF_MAX_CHARS&&editor.value.length<=SIRENA_DIFF_MAX_CHARS&&
    !editor.readOnly&&sirenaWorkspaceSelected===snapshot.path&&$("workspaceFilePath").value===snapshot.path&&
    sirenaWorkspaceEditorBaseline.path===snapshot.path&&JSON.stringify(record)===snapshot.recordVersion&&editor.value===snapshot.draft;
}
function refreshSirenaWorkspaceDiff(){
  if(sirenaWorkspaceDiffState&&!sirenaWorkspaceDiffCurrent(sirenaWorkspaceDiffState))clearSirenaWorkspaceDiff();
}
function sirenaWorkspaceDiffSnapshot(){
  if(!sirenaWorkspaceDiffHostVisible()||!sirenaWorkspaceDiffScopeCurrent())throw Error("Сначала открой Мастерскую в текущем аккаунте.");
  const path=$("workspaceFilePath").value,editor=$("workspaceFileContent");
  const record=sirenaWorkspaceFiles.find(f=>f.path===path);
  if(!sirenaWorkspaceValidPath(path)||!record||record.encoding==="base64"||editor.readOnly||
    !sirenaWorkspaceTextFile(path,record.mime_type)||sirenaWorkspaceSelected!==path||sirenaWorkspaceEditorBaseline.path!==path)
    throw Error("Для сравнения выбери сохранённый текстовый файл без изменения пути.");
  // Legacy hydration is not guaranteed to obey the normal Workspace quota.
  // Refuse before copying/serializing a potentially oversized stored record.
  if(typeof record.content!=="string"||record.content.length>SIRENA_DIFF_MAX_CHARS||editor.value.length>SIRENA_DIFF_MAX_CHARS)
    throw Error("Сравнение доступно для текста до 300 000 символов.");
  const saved=sirenaWorkspaceText(record),draft=editor.value,recordVersion=JSON.stringify(record);
  return{path,saved,draft,recordVersion,scope:sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),epoch:sirenaWorkspaceSessionToken(),
    stale:recordVersion!==sirenaWorkspaceEditorBaseline.record};
}
function initSirenaWorkspaceDiffUI(attachButton){
  if(sirenaWorkspaceDiffUI||!attachButton)return;
  const open=document.createElement("button");open.type="button";open.id="workspaceDiffOpen";open.className="option";open.textContent="Сравнить с сохранённым";
  open.setAttribute("aria-controls","workspaceDiffPanel");open.setAttribute("aria-expanded","false");
  attachButton.after(open);
  const panel=document.createElement("section");panel.id="workspaceDiffPanel";panel.hidden=true;panel.setAttribute("aria-label","Сравнение черновика и сохранённого файла");
  panel.style.cssText="display:none;flex-direction:column;gap:8px;min-width:0;padding:10px;border:1px solid var(--border);border-radius:10px;";
  const head=document.createElement("div");head.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap";
  const title=document.createElement("strong");title.textContent="Сохранённый файл → черновик";
  const close=document.createElement("button");close.type="button";close.className="option";close.id="workspaceDiffClose";close.textContent="Закрыть";
  head.append(title,close);
  const info=document.createElement("div");info.id="workspaceDiffInfo";info.setAttribute("role","status");info.className="settings-help";
  const warning=document.createElement("div");warning.id="workspaceDiffWarning";warning.className="settings-help";warning.setAttribute("role","status");
  const rows=document.createElement("div");rows.id="workspaceDiffRows";rows.setAttribute("role","region");rows.setAttribute("aria-label","Строки сравнения");rows.tabIndex=0;
  rows.style.cssText="display:flex;flex-direction:column;gap:2px;max-height:360px;overflow:auto;min-width:0";
  const note=document.createElement("small");note.className="settings-help";note.textContent="Только чтение на устройстве. Ничего не отправляется, не сохраняется и не отменяется.";
  panel.append(head,info,warning,rows,note);$("workspaceStatus").before(panel);
  sirenaWorkspaceDiffUI={open,panel,info,warning,rows};
  const dismiss=()=>{clearSirenaWorkspaceDiff();open.focus();};
  close.onclick=dismiss;
  panel.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();dismiss();}});
  open.onclick=()=>{
    clearSirenaWorkspaceDiff();
    try{
      const snapshot=sirenaWorkspaceDiffSnapshot(),diff=sirenaWorkspaceComputeDiff(snapshot.saved,snapshot.draft);
      // Recheck the exact selected file, local account and text before exposing rows.
      if(!sirenaWorkspaceDiffCurrent(snapshot))throw Error("Файл или аккаунт изменился. Повтори сравнение.");
      sirenaWorkspaceDiffState={path:snapshot.path,draft:snapshot.draft,recordVersion:snapshot.recordVersion,scope:snapshot.scope,epoch:snapshot.epoch};
      info.textContent=diff.equal?"Текст совпадает с сохранённым файлом.":diff.coarse?
         "Большой изменённый блок: сохранённые строки "+diff.beforeBlock.first+"–"+diff.beforeBlock.last+", черновик "+diff.afterBlock.first+"–"+diff.afterBlock.last+". Построчная разбивка недоступна; добавления и удаления не подсчитаны.":
         "Добавлено строк: "+diff.added+" · удалено строк: "+diff.removed;
      const warnings=[];
      if(snapshot.stale)warnings.push("Сохранённая версия изменилась после открытия. Показана текущая сохранённая версия, а черновик не изменён.");
      if(diff.newlineChanged)warnings.push("Изменён перевод строки в конце файла.");
      if(diff.omitted)warnings.push("Не показано строк: "+diff.omitted+".");
      if(diff.truncated)warnings.push("Укорочено длинных строк: "+diff.truncated+".");
      warning.textContent=warnings.join(" ");
      for(const row of diff.rows){
        const el=document.createElement("pre");
        el.className="workspace-diff-line";
        el.dataset.side=row.side;
        el.style.cssText="min-width:0;margin:0;padding:4px 6px;border-inline-start:2px solid "+(row.side==="before"?"#df8b94":"#78c6a3")+";white-space:pre-wrap;overflow-wrap:anywhere;font:12px ui-monospace,monospace";
        const sign=diff.coarse?(row.side==="before"?"До ":"После "):(row.side==="before"?"− ":"+ ");
        el.textContent=sign+row.line+" | "+row.text+(row.truncated?" … [строка укорочена]":"");
        rows.append(el);
      }
      panel.hidden=false;panel.style.display="flex";open.setAttribute("aria-expanded","true");close.focus();
    }catch(error){clearSirenaWorkspaceDiff();setSirenaWorkspaceStatus(error.message,true);}
  };
  $("workspaceFileContent").addEventListener("input",clearSirenaWorkspaceDiff);
  $("workspaceFilePath").addEventListener("input",clearSirenaWorkspaceDiff);
  document.addEventListener("sirena-account-changing",clearSirenaWorkspaceDiff);
  window.addEventListener("pagehide",clearSirenaWorkspaceDiff);
}
