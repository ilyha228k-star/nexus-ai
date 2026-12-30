"use strict";

function sirenaMimeForName(name){const ext=String(name||"").split(".").pop().toLowerCase(),types={pdf:"application/pdf",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp",svg:"image/svg+xml",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",mp4:"video/mp4",webm:"video/webm",zip:"application/zip",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",json:"application/json",html:"text/html",css:"text/css",js:"text/javascript",txt:"text/plain",csv:"text/csv"};return types[ext]||"application/octet-stream";}
function sirenaBase64ToBytes(value){const clean=String(value||"").replace(/\s/g,"");if(!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)||clean.length%4!==0)throw Error("Некорректные base64-данные.");const raw=atob(clean),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;}
const SIRENA_LARGE_DB="sirena_large_file_store_v1",SIRENA_LARGE_MAX_FILE=1024*1024*1024,SIRENA_LARGE_CHUNK=4096;
const sirenaLargeDbPromises=new Map();
function sirenaLargeDb(scope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB)){
 if(sirenaLargeDbPromises.has(scope))return sirenaLargeDbPromises.get(scope);
 const promise=new Promise((resolve,reject)=>{
  if(!("indexedDB" in window)){reject(Error("IndexedDB не поддерживается этим браузером."));return;}
  const req=indexedDB.open(scope,2);
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("files")){const store=db.createObjectStore("files",{keyPath:"id"});store.createIndex("name","name",{unique:false});}if(!db.objectStoreNames.contains("chunks")){const chunks=db.createObjectStore("chunks",{keyPath:"key"});chunks.createIndex("fileId","fileId",{unique:false});}};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error("Не удалось открыть локальное хранилище."));
 });
 sirenaLargeDbPromises.set(scope,promise);promise.catch(()=>sirenaLargeDbPromises.delete(scope));return promise;
}
