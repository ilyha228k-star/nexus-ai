"use strict";

async function sirenaLargeFileReadBlob(id,maxBytes=250*1024*1024){
 const key=String(id||"").trim();if(!key||key.length>180)throw Error("Некорректный id файла.");
 const scope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB),epoch=sirenaWorkspaceSessionToken(),db=await sirenaLargeDb(scope);
 const file=await new Promise((resolve,reject)=>{const tx=db.transaction("files","readonly"),req=tx.objectStore("files").get(key);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error||Error("Не удалось прочитать файл."));});
 if(!file)throw Error("Файл не найден в локальном хранилище: "+key);
 if(file.complete===false)throw Error("Файл ещё не завершён: "+file.name);
 const limit=Math.max(1,Number(maxBytes)||250*1024*1024);
 if(Number(file.size||0)>limit)throw Error("Файл превышает лимит чтения "+Math.round(limit/1024/1024)+" МБ.");
 let blob=file.blob;
 if(!blob){
  const chunks=await new Promise((resolve,reject)=>{const tx=db.transaction("chunks","readonly"),req=tx.objectStore("chunks").index("fileId").getAll(key);req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error||Error("Не удалось прочитать фрагменты файла."));});
  chunks.sort((a,b)=>Number(a.index)-Number(b.index));
  if(chunks.length!==Number(file.chunk_count||0))throw Error("Файл повреждён: не хватает фрагментов.");
  blob=new Blob(chunks.map(chunk=>chunk.blob),{type:file.mime_type||sirenaMimeForName(file.name)});
 }
 if(blob.size>limit)throw Error("Файл превышает лимит чтения "+Math.round(limit/1024/1024)+" МБ.");
 if(scope!==sirenaWorkspaceStorageKey(SIRENA_LARGE_DB)||epoch!==sirenaWorkspaceSessionToken())throw Error("Сессия была изменена.");
 return {id:file.id,name:file.name,size:Number(file.size||blob.size),mime_type:file.mime_type||blob.type||sirenaMimeForName(file.name),complete:file.complete!==false,blob};
}


// Read and mutate metadata inside one readwrite transaction. IndexedDB serializes
// overlapping transactions across agents/tabs, so appends cannot reuse an index
// and finalize/delete cannot resurrect stale metadata.
function sirenaLargeFileMutate(db,id,assertCurrent,mutate){
 return new Promise((resolve,reject)=>{
  assertCurrent();
  const tx=db.transaction(["files","chunks"],"readwrite"),files=tx.objectStore("files"),chunks=tx.objectStore("chunks");
  const req=files.get(id);let result, failure;
  const cancel=()=>{failure=Error("Сессия была изменена.");try{tx.abort();}catch(_){}};
  const cleanup=()=>document.removeEventListener("sirena-account-changing",cancel);
  document.addEventListener("sirena-account-changing",cancel,{once:true});
  req.onsuccess=()=>{
   try{assertCurrent();const file=req.result;if(!file)throw Error("Файл не найден: "+id);
    result=mutate(file,files,chunks);
   }catch(e){failure=e;try{tx.abort();}catch(_){}}
  };
  tx.oncomplete=()=>{cleanup();try{assertCurrent();resolve(result);}catch(e){reject(e);}};
  tx.onabort=()=>{cleanup();reject(failure||tx.error||Error("Запись отменена."));};
  tx.onerror=()=>{failure=failure||tx.error||req.error||Error("Ошибка записи.");};
 });
}

async function sirenaLargeFileOperation(args){
 const scope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB),epoch=sirenaWorkspaceSessionToken(),op=String(args.operation||"list").toLowerCase(),db=await sirenaLargeDb(scope),filesStore="files",chunksStore="chunks";
 const request=(store,method,value)=>new Promise((resolve,reject)=>{const tx=db.transaction(store,method==="get"||method==="getAll"?"readonly":"readwrite"),s=tx.objectStore(store),r=method==="get"?s.get(value):method==="getAll"?s.getAll():method==="put"?s.put(value):s.delete(value);if(method==="get"||method==="getAll"){r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}else{tx.oncomplete=()=>resolve(r.result);tx.onabort=()=>reject(tx.error||Error("Запись отменена."));tx.onerror=()=>reject(tx.error||r.error);}});
 const getFile=id=>request(filesStore,"get",id);
 const assertCurrent=()=>{if(scope!==sirenaWorkspaceStorageKey(SIRENA_LARGE_DB)||epoch!==sirenaWorkspaceSessionToken())throw Error("Сессия была изменена.");};
 assertCurrent();
 if(op==="list"){const all=await request(filesStore,"getAll");assertCurrent();return{success:true,storage:"browser-indexeddb-local",max_file_bytes:SIRENA_LARGE_MAX_FILE,files:all.map(f=>({id:f.id,name:f.name,size:f.size,mime_type:f.mime_type,created_at:f.created_at,complete:f.complete!==false})),count:all.length,note:"Общее локальное хранилище агентов этой сессии в текущем браузере."};}
 if(op==="create"){
  const name=String(args.name||"").trim(),mime=String(args.mime_type||sirenaMimeForName(name)||"application/octet-stream");
  if(!name||name.length>180||/[\\/\\\\]/.test(name))throw Error("Имя файла должно быть коротким и не содержать пути.");
  const id=(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2)),meta={id,name,size:0,mime_type:mime,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),complete:false,chunk_count:0};
  await request(filesStore,"put",meta);assertCurrent();await renderSirenaLargeFiles();return{success:true,id,name,size:0,operation:"create",next:"append"};
 }
 const id=String(args.id||"");if(!id||id.length>180)throw Error("Укажи корректный id файла.");
 if(op==="append"){
  const encoding=String(args.encoding||"base64"),raw=String(args.content||"");if(!raw||raw.length>6000)throw Error("Фрагмент пустой или больше 6000 символов.");
  let bytes;if(encoding==="base64"){if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw))throw Error("Некорректный base64 фрагмент.");const bin=atob(raw);bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);}else if(encoding==="utf8")bytes=new TextEncoder().encode(raw);else throw Error("encoding должен быть base64 или utf8.");
  return sirenaLargeFileMutate(db,id,assertCurrent,(file,files,chunks)=>{
   if(file.complete)throw Error("Файл уже завершён. Создай новый файл для дополнительных данных.");
   if(file.size+bytes.byteLength>SIRENA_LARGE_MAX_FILE)throw Error("Превышен лимит 1 ГБ на файл.");
   const firstIndex=Number(file.chunk_count||0);let chunksAdded=0;
   for(let offset=0;offset<bytes.byteLength;offset+=SIRENA_LARGE_CHUNK){const part=bytes.slice(offset,Math.min(bytes.byteLength,offset+SIRENA_LARGE_CHUNK)),index=firstIndex+chunksAdded;chunks.add({key:id+":"+index,fileId:id,index,blob:new Blob([part]),size:part.byteLength});chunksAdded++;}
   file.size+=bytes.byteLength;file.chunk_count=firstIndex+chunksAdded;file.updated_at=new Date().toISOString();files.put(file);
   return{success:true,id,chunk_index:firstIndex,chunks_added:chunksAdded,chunk_bytes:bytes.byteLength,total_bytes:file.size,complete:false};
  });
 }
 if(op==="finalize"){
  const result=await sirenaLargeFileMutate(db,id,assertCurrent,(file,files)=>{
   file.complete=true;file.updated_at=new Date().toISOString();files.put(file);
   return{success:true,id,name:file.name,size:file.size,complete:true};
  });
  await renderSirenaLargeFiles();return result;
 }
 if(op==="delete"){
  const result=await sirenaLargeFileMutate(db,id,assertCurrent,(file,files,chunks)=>{
   const cursor=chunks.index("fileId").openCursor(IDBKeyRange.only(id));cursor.onsuccess=()=>{const c=cursor.result;if(c){c.delete();c.continue();}};
   files.delete(id);return{success:true,id,deleted:true};
  });
  await renderSirenaLargeFiles();return result;
 }
 const file=await getFile(id);assertCurrent();if(!file)throw Error("Файл не найден: "+id);
 if(op==="info")return{success:true,...file,blob:undefined};
 if(op==="read_chunk"){
  const index=Number(args.index),count=file.blob?Math.ceil(file.size/SIRENA_LARGE_CHUNK):Number(file.chunk_count||0);if(!Number.isInteger(index)||index<0||index>=count)throw Error("Некорректный индекс фрагмента.");
  let blob;if(file.blob){blob=file.blob.slice(index*SIRENA_LARGE_CHUNK,(index+1)*SIRENA_LARGE_CHUNK);}else{const part=await request(chunksStore,"get",id+":"+index);if(!part)throw Error("Фрагмент не найден.");blob=part.blob;}
  const bytes=new Uint8Array(await blob.arrayBuffer());assertCurrent();let binary="";for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);return{success:true,id,index,bytes:bytes.length,encoding:"base64",content:btoa(binary),total_bytes:file.size,chunk_count:file.blob?Math.ceil(file.size/SIRENA_LARGE_CHUNK):file.chunk_count};
 }
 if(op==="read_text"){
  const offset=Math.max(0,Math.floor(Number(args.offset)||0)),limit=Math.max(1,Math.min(3000,Math.floor(Number(args.limit)||3000)));
  let blob;if(file.blob)blob=file.blob;else{const parts=[];for(let i=0;i<Number(file.chunk_count||0);i++){const part=await request(chunksStore,"get",id+":"+i);if(!part)throw Error("Не хватает фрагмента "+i);parts.push(part.blob);}blob=new Blob(parts,{type:file.mime_type||"text/plain"});}
  const bytes=new Uint8Array(await blob.slice(offset,Math.min(file.size,offset+limit+4)).arrayBuffer());assertCurrent();let take=Math.min(limit,bytes.length);if(take<bytes.length)while(take<bytes.length&&(bytes[take]&192)===128)take++;const text=new TextDecoder("utf-8").decode(bytes.subarray(0,take)),nextOffset=offset+take;return{success:true,id,name:file.name,offset,next_offset:nextOffset,complete:nextOffset>=file.size,text,total_bytes:file.size,mime_type:file.mime_type};
 }
 if(op==="download"){
  if(file.complete===false)throw Error("Сначала заверши создание файла операцией finalize.");
  let blob;if(file.blob)blob=file.blob;else{const parts=[];for(let i=0;i<Number(file.chunk_count||0);i++){const part=await request(chunksStore,"get",id+":"+i);if(!part)throw Error("Не хватает фрагмента "+i+"; файл повреждён.");parts.push(part.blob);}blob=new Blob(parts,{type:file.mime_type||"application/octet-stream"});}
  if(scope!==sirenaWorkspaceStorageKey(SIRENA_LARGE_DB)||epoch!==sirenaWorkspaceSessionToken())throw Error("Сессия была изменена.");
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.style.display="none";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30*60*1000);return{success:true,download_started:true,id,name:file.name,size:file.size};
 }
 throw Error("Поддерживаются list, create, append, finalize, info, read_chunk, download, delete.");
}
