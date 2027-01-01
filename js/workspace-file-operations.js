"use strict";

const SIRENA_WORKSPACE_KEY="sirena_file_workspace_v1", SIRENA_WORKSPACE_MAX_FILES=100, SIRENA_WORKSPACE_MAX_TOTAL=300000;
function sirenaWorkspaceStorageKey(base){return typeof sirenaStorageKey==="function"?sirenaStorageKey(base):base;}
let sirenaWorkspaceFiles=[], sirenaWorkspaceSelected="";
function sirenaWorkspaceValidPath(p){
 // Permit ordinary Cyrillic/Unicode and spaces without opening traversal or
 // platform-specific absolute paths. Keep legacy safe ASCII paths valid.
 return typeof p==="string"&&p.length>0&&p.length<=180&&!/[\\<>:"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(p)&&
  p.split("/").every(x=>x&&x!=="."&&x!==".."&&x===x.trim()&&!x.endsWith(" "));
}
function sirenaWorkspaceLoad(){
 try {
  const a=JSON.parse(localStorage.getItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY))||"[]");
  sirenaWorkspaceFiles=Array.isArray(a)?a.filter(f=>f&&sirenaWorkspaceValidPath(f.path)&&typeof f.content==="string"&&(!f.encoding||["base64","utf8"].includes(f.encoding))).slice(0,SIRENA_WORKSPACE_MAX_FILES):[];
 } catch(_) {sirenaWorkspaceFiles=[];}
 renderSirenaWorkspace();
}
function sirenaWorkspaceSave(next=sirenaWorkspaceFiles){
 if(next.length>SIRENA_WORKSPACE_MAX_FILES||next.reduce((n,f)=>n+f.content.length,0)>SIRENA_WORKSPACE_MAX_TOTAL)throw Error("Лимит: 100 файлов и 300 000 символов суммарно.");
 // Write first: quota errors must never leave a phantom mutation in memory.
 localStorage.setItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY),JSON.stringify(next));
 sirenaWorkspaceFiles=next;
 scheduleCloudSave();
 renderSirenaWorkspace();
}
function sirenaWorkspaceOperation(a, options={}){
 const op=String(a.operation||""),p=String(a.path||""),encoding=String(a.encoding||"utf8"),mime=String(a.mime_type||sirenaMimeForName(p));
 if(!["list","read","write","append","delete"].includes(op))throw Error("Неизвестная операция.");
 if(op==="list")return{files:sirenaWorkspaceFiles.map(f=>({path:f.path,size:f.content.length,encoding:f.encoding||"utf8",mime_type:f.mime_type||"text/plain"})),count:sirenaWorkspaceFiles.length};
 if(!sirenaWorkspaceValidPath(p))throw Error("Некорректный относительный путь.");
 if(!["base64","utf8"].includes(encoding))throw Error("encoding должен быть base64 или utf8.");
 const i=sirenaWorkspaceFiles.findIndex(f=>f.path===p);
 if(op==="read"){
  if(i<0)throw Error("Файл не найден: "+p);
  const f=sirenaWorkspaceFiles[i],source=f.content,offset=Math.min(source.length,Math.max(0,Math.floor(Number(a.offset)||0))),limit=Math.max(500,Math.min(9000,Math.floor(Number(a.limit)||9000))),content=source.slice(offset,offset+limit),nextOffset=offset+content.length;
  return{path:p,content,encoding:f.encoding||"utf8",mime_type:f.mime_type||"text/plain",offset,next_offset:nextOffset,complete:nextOffset>=source.length,total_size:source.length};
 }
 const next=sirenaWorkspaceFiles.slice();
 if(op==="write"||op==="append"){
  const c=String(a.content??"");
  const max=options.ui?SIRENA_WORKSPACE_MAX_TOTAL:12000;
  if(c.length>max||(op==="append"&&!c))throw Error("Фрагмент превышает лимит "+max+" символов или пуст для append.");
  if(op==="append"&&i<0)throw Error("Для append сначала создай файл операцией write.");
  if(op==="append"&&(next[i].encoding||"utf8")!==encoding)throw Error("encoding фрагмента должен совпадать с encoding файла.");
  const combined=op==="append"?next[i].content+c:c;
  if(encoding==="base64")sirenaBase64ToBytes(combined);
  const f={path:p,content:combined,encoding,mime_type:a.mime_type?mime:(op==="append"?next[i].mime_type||mime:mime),updatedAt:Date.now()};
  if(i<0)next.push(f);else next[i]=f;
  sirenaWorkspaceSave(next);
  return{success:true,path:p,size:combined.length,encoding,mime_type:f.mime_type,operation:op};
 }
 if(i<0)throw Error("Файл не найден: "+p);
 next.splice(i,1);
 sirenaWorkspaceSave(next);
 return{success:true,path:p};
}

// Explicit response-card import: build a complete candidate before writing any
// files. Each click creates a fresh project folder, never silently overwrites.
function sirenaWorkspaceImportArtifacts(artifacts,maxFiles=12){
 if(!Array.isArray(artifacts)||!artifacts.length||artifacts.length>maxFiles)throw Error("Нет файлов проекта.");
 const names=new Set();
 for(const file of artifacts){
  const key=String(file.name||"").toLowerCase();
  if(!sirenaWorkspaceValidPath(file.name)||names.has(key)||typeof file.source!=="string")throw Error("Некорректный или повторяющийся путь проекта.");
  if(!["base64","utf8"].includes(file.encoding))throw Error("Некорректная кодировка файла.");
  if(file.encoding==="base64")sirenaBase64ToBytes(file.source);
  names.add(key);
 }
 for(const name of names){const parts=name.split("/");parts.pop();while(parts.length){if(names.has(parts.join("/")))throw Error("Файл конфликтует с папкой проекта.");parts.pop();}}
 const roots=new Set(sirenaWorkspaceFiles.map(file=>file.path.split("/")[0].toLowerCase()));
 let folder="sirena-project",n=2;while(roots.has(folder))folder="sirena-project-"+n++;
 const timestamp=Date.now();
 const records=artifacts.map(file=>({path:folder+"/"+file.name,content:file.source,encoding:file.encoding,mime_type:sirenaMimeForName(file.name),updatedAt:timestamp}));
 if(records.some(file=>!sirenaWorkspaceValidPath(file.path)))throw Error("Путь импортированного файла слишком длинный.");
 const entry=records.find(file=>/(^|\/)index\.html?$/i.test(file.path))||records.find(file=>/\.html?$/i.test(file.path))||records[0];
 sirenaWorkspaceSave([...sirenaWorkspaceFiles,...records]);
 return{folder,entry,count:records.length};
}

// Match the deepest generated-project boundary even after a whole workspace
// archive was reopened into a new outer folder.
function sirenaWorkspaceProjectRoot(path){
 const parts=String(path||"").split("/");parts.pop();let root="";
 for(let i=0;i<parts.length;i++)if(/^sirena-project(?:-\d+)?$/i.test(parts[i]))root=parts.slice(0,i+1).join("/")+"/";
 return root;
}
