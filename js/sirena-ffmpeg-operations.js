"use strict";

async function runSirenaFFmpegConcat(args,onProgress,signal){
 const ids=Array.isArray(args.inputs)?args.inputs.map(value=>String(value||"").trim()):[];
 if(ids.length<2||ids.length>8||ids.some(id=>!id||id.length>180)||new Set(ids).size!==ids.length)throw Error("Для concat передай от 2 до 8 уникальных file_id.");
 if(typeof sirenaLargeFileReadBlob!=="function")throw Error("Локальное чтение файлов недоступно.");
 const stored=[];
 let totalInputBytes=0;
 for(const id of ids){
  const file=await sirenaLargeFileReadBlob(id,250*1024*1024);
  if(!String(file.mime_type||"").startsWith("video/mp4"))throw Error("Concat принимает только MP4-сегменты, созданные SIRENA.");
  if(!(file.blob instanceof Blob)||file.blob.size<=0)throw Error("Один из MP4-сегментов пуст.");
  totalInputBytes+=file.blob.size;
  if(totalInputBytes>250*1024*1024)throw Error("Общий размер сегментов превышает безопасный лимит 250 МБ.");
  stored.push(file);
 }
 const outputName=String(args.output||"sirena_full_short.mp4");
 if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(outputName)||outputName.startsWith("."))throw Error("Имя итогового файла должно заканчиваться на .mp4 и не содержать путь.");
 if(outputName==="sirena_concat_list.txt"||/^sirena_concat_input_\d+\.mp4$/i.test(outputName))throw Error("Это имя зарезервировано для временных файлов concat.");
 const quality=String(args.quality||"balanced");
 if(!["small","balanced","high"].includes(quality))throw Error("quality должен быть small, balanced или high.");
 const crf=quality==="small"?"29":quality==="high"?"20":"24";
 signal?.throwIfAborted();
 const engine=await ensureSirenaFFmpeg(onProgress,signal),inputPaths=[],listName="sirena_concat_list.txt";
 try{
  for(let i=0;i<stored.length;i++){
   const path="sirena_concat_input_"+i+".mp4";
   signal?.throwIfAborted();
   await engine.writeFile(path,new Uint8Array(await stored[i].blob.arrayBuffer()));
   inputPaths.push(path);
  }
  const listText=inputPaths.map(path=>"file '"+path+"'").join("\n")+"\n";
  await engine.writeFile(listName,new TextEncoder().encode(listText));
  const baseArgs=["-y","-f","concat","-safe","0","-i",listName];
  let exitCode=-1,outputBytes=null;
  try{
   exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c","copy","-movflags","+faststart",outputName],110000,signal);
   if(exitCode===0)outputBytes=await engine.readFile(outputName);
  }catch(_){signal?.throwIfAborted();}
  signal?.throwIfAborted();
  if(exitCode!==0||!outputBytes||outputBytes.byteLength<=0||outputBytes.byteLength>100*1024*1024){
   try{await engine.deleteFile(outputName);}catch(_){}
   exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c:v","libx264","-preset","ultrafast","-crf",crf,"-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-movflags","+faststart",outputName],110000,signal);
   if(exitCode!==0){
    try{await engine.deleteFile(outputName);}catch(_){}
    exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c:v","mpeg4","-q:v",quality==="high"?"2":quality==="small"?"6":"4","-c:a","aac","-b:a","128k","-movflags","+faststart",outputName],110000,signal);
   }
   if(exitCode!==0)throw Error("FFmpeg не смог объединить сегменты даже после повторного кодирования.");
   outputBytes=await engine.readFile(outputName);
  }
  signal?.throwIfAborted();
  if(!outputBytes||outputBytes.byteLength<=0)throw Error("FFmpeg вернул пустой MP4.");
  if(outputBytes.byteLength>100*1024*1024)throw Error("Итоговый MP4 превышает лимит 100 МБ. Уменьши качество или количество сегментов.");
  return {operation:"concat",name:outputName,blob:new Blob([outputBytes.slice().buffer],{type:"video/mp4"}),bytes:outputBytes.byteLength,segments:stored.length};
 }finally{
  const cleanup=[...inputPaths,listName,outputName];
  for(const path of cleanup){try{await engine.deleteFile(path);}catch(_){}}
  sirenaFFmpegProgressHandler=null;
 }
}

async function runSirenaFFmpegMuxAudio(args,payload,onProgress,signal,runtime={}){
 const videoId=String(args.video_id||"").trim(),audioId=String(args.audio_id||"").trim(),audioInput=String(args.audio_input||"").trim();
 if(!/^[A-Za-z0-9_-]{1,180}$/.test(videoId)||Boolean(audioId)===Boolean(audioInput)||(audioId&&(!/^[A-Za-z0-9_-]{1,180}$/.test(audioId)||videoId===audioId)))throw Error("Для mux_audio нужны video_id и ровно один источник аудио: audio_id или audio_input.");
 const video=await sirenaLargeFileReadBlob(videoId,250*1024*1024);
 let audio;
 if(audioId){
  audio=await sirenaLargeFileReadBlob(audioId,100*1024*1024);
 }else{
  if(!audioInput||audioInput.length>180||audioInput.includes("/")||audioInput.includes("\\\\"))throw Error("Укажи точное имя прикреплённого аудиофайла или audio_id.");
  const attachment=Array.isArray(payload?.attachments)?payload.attachments.find(item=>item.name===audioInput):null;
  if(!attachment)throw Error("Аудиофайл не найден среди прикреплённых файлов.");
  if(!String(attachment.mime_type||"").startsWith("audio/"))throw Error("audio_input должен быть аудиофайлом.");
  const bytes=sirenaBase64ToBytes(attachment.data);
  if(bytes.byteLength>100*1024*1024)throw Error("Аудиофайл превышает лимит 100 МБ.");
  audio={id:null,name:audioInput,size:bytes.byteLength,mime_type:attachment.mime_type,blob:new Blob([bytes],{type:attachment.mime_type})};
 }
 if(video.mime_type!=="video/mp4")throw Error("video_id должен указывать на MP4-файл.");
 if(!String(audio.mime_type||"").startsWith("audio/"))throw Error("audio_id или audio_input должен указывать на аудиофайл.");
 const outputName=String(args.output||"sirena_final_with_audio.mp4");
 if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(outputName)||outputName.startsWith("."))throw Error("Имя итогового файла должно заканчиваться на .mp4 и не содержать путь.");
 if(video.blob.size+audio.blob.size>300*1024*1024)throw Error("Общий размер видео и аудио превышает лимит 300 МБ.");
 const audioExtension=(String(audio.name||"").match(/\.([a-z0-9]{1,8})$/i)||[])[1]||({"audio/mpeg":"mp3","audio/mp3":"mp3","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/mp4":"m4a","audio/webm":"webm"}[audio.mime_type]||"mp3");
 signal?.throwIfAborted();
 // Only the trusted local Content Flow bridge opts in, after checking the
 // assembled video's decoded duration. Infinite apad's default 4096-sample
 // packets can overrun short final containers (e.g. 189ms at 24kHz).
 // Finite silence pads to the measured duration, never clips the input.
 let audioPadding="apad";
 if(runtime.audioMuxTarget!==undefined){
  const target=runtime.audioMuxTarget;
  if(!Number.isFinite(target)||target<1.85||target>180.15)throw Error("Не удалось подтвердить длительность итогового видео.");
  const actual=await sirenaReadNarrationDuration(audio.blob,signal);signal?.throwIfAborted();
  if(!sirenaNarrationFitsDuration(actual,target))throw Error(sirenaNarrationTooLongMessage(actual,target));
  audioPadding="apad=whole_dur="+(Math.ceil(target*1000000)/1000000).toFixed(6);
 }
 const engine=await ensureSirenaFFmpeg(onProgress,signal),videoPath="sirena_mux_video.mp4",audioPath="sirena_mux_audio."+audioExtension;
 try{
  await engine.writeFile(videoPath,new Uint8Array(await video.blob.arrayBuffer()));
  await engine.writeFile(audioPath,new Uint8Array(await audio.blob.arrayBuffer()));
  const baseArgs=["-y","-i",videoPath,"-i",audioPath,"-map","0:v:0","-map","1:a:0"];
  let exitCode=-1,outputBytes=null;
  try{
   exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c:v","copy","-c:a","aac","-b:a","192k","-af",audioPadding,"-shortest","-movflags","+faststart",outputName],110000,signal);
   if(exitCode===0)outputBytes=await engine.readFile(outputName);
  }catch(_){signal?.throwIfAborted();}
  signal?.throwIfAborted();
  if(exitCode!==0||!outputBytes||outputBytes.byteLength<=0||outputBytes.byteLength>100*1024*1024){
   try{await engine.deleteFile(outputName);}catch(_){}
   exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c:v","libx264","-preset","ultrafast","-crf","24","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-af",audioPadding,"-shortest","-movflags","+faststart",outputName],110000,signal);
   if(exitCode!==0)throw Error("FFmpeg не смог объединить видео и аудио.");
   outputBytes=await engine.readFile(outputName);
  }
  signal?.throwIfAborted();
  if(!outputBytes||outputBytes.byteLength<=0)throw Error("FFmpeg вернул пустой MP4.");
  if(outputBytes.byteLength>100*1024*1024)throw Error("Итоговый MP4 превышает лимит 100 МБ.");
  return {operation:"mux_audio",name:outputName,blob:new Blob([outputBytes.slice().buffer],{type:"video/mp4"}),bytes:outputBytes.byteLength};
 }finally{
  for(const path of [videoPath,audioPath,outputName]){try{await engine.deleteFile(path);}catch(_){}}
  sirenaFFmpegProgressHandler=null;
 }
}

async function runSirenaFFmpegMixAudio(args,payload,onProgress,signal){
 const videoId=String(args.video_id||"").trim();
 const audioIds=Array.isArray(args.audio_ids)?args.audio_ids.map(value=>String(value||"").trim()):[];
 const audioInputs=Array.isArray(args.audio_inputs)?args.audio_inputs.map(value=>String(value||"").trim()):[];
 if(!/^[A-Za-z0-9_-]{1,180}$/.test(videoId)||Boolean(audioIds.length)===Boolean(audioInputs.length))throw Error("Для mix_audio нужны video_id и один список аудиофайлов: audio_ids или audio_inputs.");
 const sources=audioIds.length?audioIds:audioInputs;
 if(sources.length<2||sources.length>3||sources.some(value=>!value||value.length>180)||new Set(sources).size!==sources.length)throw Error("Для mix_audio передай от 2 до 3 уникальных аудиофайлов.");
 const video=await sirenaLargeFileReadBlob(videoId,250*1024*1024);
 if(video.mime_type!=="video/mp4")throw Error("video_id должен указывать на MP4-файл.");
 const audios=[];
 for(let i=0;i<sources.length;i++){
  let audio;
  if(audioIds.length){
   audio=await sirenaLargeFileReadBlob(sources[i],100*1024*1024);
  }else{
   const name=sources[i];
   if(name.includes("/")||name.includes("\\\\"))throw Error("audio_inputs должны содержать точные имена файлов без путей.");
   const attachment=Array.isArray(payload?.attachments)?payload.attachments.find(item=>item.name===name):null;
   if(!attachment||!String(attachment.mime_type||"").startsWith("audio/"))throw Error("Аудиофайл не найден среди прикреплённых файлов: "+name);
   const bytes=sirenaBase64ToBytes(attachment.data);
   if(bytes.byteLength>100*1024*1024)throw Error("Один аудиофайл превышает лимит 100 МБ.");
   audio={id:null,name,mime_type:attachment.mime_type,blob:new Blob([bytes],{type:attachment.mime_type})};
  }
  if(!String(audio.mime_type||"").startsWith("audio/"))throw Error("Все источники mix_audio должны быть аудиофайлами.");
  audios.push(audio);
 }
 const totalBytes=video.blob.size+audios.reduce((sum,audio)=>sum+audio.blob.size,0);
 if(totalBytes>400*1024*1024)throw Error("Общий размер видео и аудио превышает лимит 400 МБ.");
 const volumes=Array.isArray(args.volumes)?args.volumes.map(Number):audios.map(()=>1);
 if(volumes.length!==audios.length||volumes.some(value=>!Number.isFinite(value)||value<0||value>2))throw Error("volumes должен содержать громкость 0-2 для каждого аудиофайла.");
 const outputName=String(args.output||"sirena_mixed_audio.mp4");
 if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(outputName)||outputName.startsWith("."))throw Error("Имя итогового файла должно заканчиваться на .mp4 и не содержать путь.");
 const extFor=audio=>((String(audio.name||"").match(/\.([a-z0-9]{1,8})$/i)||[])[1]||({"audio/mpeg":"mp3","audio/mp3":"mp3","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/mp4":"m4a","audio/webm":"webm"}[audio.mime_type]||"mp3"));
 signal?.throwIfAborted();
 const engine=await ensureSirenaFFmpeg(onProgress,signal),videoPath="sirena_mix_video.mp4",audioPaths=audios.map((audio,index)=>"sirena_mix_audio_"+index+"."+extFor(audio));
 try{
  await engine.writeFile(videoPath,new Uint8Array(await video.blob.arrayBuffer()));
  for(let i=0;i<audios.length;i++)await engine.writeFile(audioPaths[i],new Uint8Array(await audios[i].blob.arrayBuffer()));
  const filters=audios.map((audio,index)=>"["+String(index+1)+":a]volume="+volumes[index]+"[sirena_audio_"+index+"]");
  const labels=audios.map((audio,index)=>"[sirena_audio_"+index+"]").join("");
  const filterComplex=filters.join(";")+";"+labels+"amix=inputs="+audios.length+":duration=longest:dropout_transition=2:normalize=0,apad[sirena_mix]";
  const baseArgs=["-y","-i",videoPath,...audioPaths.flatMap(path=>["-i",path]),"-filter_complex",filterComplex,"-map","0:v:0","-map","[sirena_mix]"];
  let exitCode=-1,outputBytes=null;
  try{
   exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c:v","copy","-c:a","aac","-b:a","192k","-shortest","-movflags","+faststart",outputName],110000,signal);
   if(exitCode===0)outputBytes=await engine.readFile(outputName);
  }catch(_){signal?.throwIfAborted();}
  signal?.throwIfAborted();
  if(exitCode!==0||!outputBytes||outputBytes.byteLength<=0||outputBytes.byteLength>100*1024*1024){
   try{await engine.deleteFile(outputName);}catch(_){}
   exitCode=await execSirenaFFmpeg(engine,[...baseArgs,"-c:v","libx264","-preset","ultrafast","-crf","24","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-shortest","-movflags","+faststart",outputName],110000,signal);
   if(exitCode!==0)throw Error("FFmpeg не смог смешать аудиодорожки с видео.");
   outputBytes=await engine.readFile(outputName);
  }
  signal?.throwIfAborted();
  if(!outputBytes||outputBytes.byteLength<=0)throw Error("FFmpeg вернул пустой MP4.");
  if(outputBytes.byteLength>100*1024*1024)throw Error("Итоговый MP4 превышает лимит 100 МБ.");
  return {operation:"mix_audio",name:outputName,blob:new Blob([outputBytes.slice().buffer],{type:"video/mp4"}),bytes:outputBytes.byteLength,audioTracks:audios.length};
 }finally{
  for(const path of [videoPath,...audioPaths,outputName]){try{await engine.deleteFile(path);}catch(_){}}
  sirenaFFmpegProgressHandler=null;
 }
}

async function runSirenaFFmpegForAgent(args, payload, onProgress, signal, runtime={}) {
  if (String(args.operation || '').toLowerCase() === 'mix_audio') return runSirenaFFmpegMixAudio(args, payload, onProgress, signal);
  if (String(args.operation || '').toLowerCase() === 'mux_audio') return runSirenaFFmpegMuxAudio(args, payload, onProgress, signal, runtime);
  if (String(args.operation || '').toLowerCase() === 'concat') return runSirenaFFmpegConcat(args, onProgress, signal);
  signal?.throwIfAborted();
  const operation = String(args.operation || "");
  const inputName = String(args.input || "");
  const attachment = Array.isArray(payload && payload.attachments)
    ? payload.attachments.find(file => file && file.name === inputName)
    : null;
  if (!attachment || typeof attachment.data !== "string") throw new Error("Не нашёл вложенный файл с точным именем: " + inputName);
  const allowedMime = ["video/mp4","video/webm","video/quicktime","video/x-matroska","audio/mpeg","audio/mp3","audio/mp4","audio/wav","audio/x-wav","audio/ogg","audio/webm"];
  if (!allowedMime.includes(attachment.mime_type)) throw new Error("Этот тип файла не поддерживается FFmpeg.");
  const size = Math.floor(attachment.data.length * 3 / 4);
  if (size > 8 * 1024 * 1024) throw new Error("Файл больше лимита FFmpeg — 8 МБ.");
  const extension = (inputName.match(/\.([a-z0-9]{1,8})$/i) || [,"mp4"])[1].toLowerCase();
  const inputPath = "sirena_input." + extension;
  const start = Number(args.start || 0);
  const duration = Number(args.duration || (operation === "gif" ? 5 : 10));
  if (!Number.isFinite(start) || start < 0 || start > 86400) throw new Error("Некорректное время начала.");
  if (!Number.isFinite(duration) || duration <= 0 || duration > (operation === "gif" ? 15 : 3600)) throw new Error("Некорректная длительность.");
  const quality = String(args.quality || "balanced");
  const crf = quality === "small" ? "32" : quality === "high" ? "21" : "27";
  const defaults = { compress:"compressed.mp4", trim:"trimmed." + extension, extract_audio:"audio.m4a", thumbnail:"thumbnail.jpg", gif:"clip.gif" };
  if (!Object.prototype.hasOwnProperty.call(defaults, operation)) throw new Error("Неизвестная операция FFmpeg.");
  const outputName = String(args.output || defaults[operation]);
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(outputName) || outputName.startsWith(".")) throw new Error("Некорректное имя выходного файла.");
  const expectedExt = { compress:"mp4", trim:extension, extract_audio:"m4a", thumbnail:"jpg", gif:"gif" }[operation];
  if (!outputName.toLowerCase().endsWith("." + expectedExt)) throw new Error("Для этой операции нужен выходной формат ." + expectedExt + ".");
  let command;
  if (operation === "compress") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Сжатие требует видеофайл.");
    command = ["-i",inputPath,"-c:v","libx264","-preset","ultrafast","-crf",crf,"-c:a","aac","-b:a","128k","-movflags","+faststart",outputName];
  } else if (operation === "trim") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Обрезка требует видеофайл.");
    command = ["-ss",String(start),"-i",inputPath,"-t",String(duration),"-c","copy",outputName];
  } else if (operation === "extract_audio") {
    command = ["-i",inputPath,"-vn","-c:a","aac","-b:a","128k",outputName];
  } else if (operation === "thumbnail") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Превью-кадр требует видеофайл.");
    command = ["-ss",String(start),"-i",inputPath,"-frames:v","1","-q:v","2",outputName];
  } else {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("GIF можно сделать только из видео.");
    command = ["-ss",String(start),"-t",String(duration),"-i",inputPath,"-vf","fps=10,scale=480:-1:flags=lanczos",outputName];
  }
  const binary = atob(attachment.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  signal?.throwIfAborted();
  const engine = await ensureSirenaFFmpeg(onProgress,signal);
  try {
    await engine.writeFile(inputPath, bytes);
    const exitCode = await execSirenaFFmpeg(engine,command, 100000, signal);
    if (exitCode !== 0) throw new Error("FFmpeg завершился с кодом " + exitCode + ". Возможно, формат или кодек не поддерживается.");
    const output = await engine.readFile(outputName);
    if (!(output instanceof Uint8Array) || !output.length) throw new Error("FFmpeg не создал выходной файл.");
    if (output.byteLength > 100 * 1024 * 1024) throw new Error("Выходной файл превышает лимит 100 МБ.");
    const mime = { mp4:"video/mp4",m4a:"audio/mp4",jpg:"image/jpeg",gif:"image/gif",webm:"video/webm",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg" }[expectedExt] || "application/octet-stream";
    const blob = new Blob([output.slice().buffer], { type:mime });
    try { await engine.deleteFile(inputPath); } catch (_) {}
    try { await engine.deleteFile(outputName); } catch (_) {}
    return { name:outputName, blob, bytes:output.byteLength, operation };
  } catch (error) {
    try { await engine.deleteFile(inputPath); } catch (_) {}
    try { await engine.deleteFile(outputName); } catch (_) {}
    throw error;
  } finally {
    sirenaFFmpegProgressHandler = null;
  }
}
