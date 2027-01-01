"use strict";

// Explicit quality is a user choice, never an automatic device promotion.
// Keep normal/mobile defaults unchanged. Square Full HD means 1080×1080.
function sirenaVideoQualitySettings(format,quality="auto",compact=false){
  if(!["auto","hd30","fullhd30"].includes(quality))throw Error("Неизвестный режим качества видео.");
  if(quality!=="auto"){
    const memory=Number(navigator.deviceMemory);
    if(quality==="fullhd30"&&Number.isFinite(memory)&&memory>0&&memory<=2)throw Error("Full HD требует больше памяти. Выбери 720p или Авто на этом устройстве.");
    const edge=quality==="fullhd30"?1080:720,long=quality==="fullhd30"?1920:1280;
    return {width:format==="16:9"?long:edge,height:format==="1:1"?edge:format==="16:9"?edge:long,fps:30,quality};
  }
  const [width,height]=format==="16:9"?(compact?[960,540]:[1280,720]):format==="1:1"?(compact?[540,540]:[720,720]):(compact?[540,960]:[720,1280]);
  return {width,height,fps:compact?20:24,quality};
}

// Only a user-selected matching preset can exceed the legacy limits.
function validateSirenaVideoQuality(width,height,fps,quality){
  const legacy=width<=1280&&height<=1280&&width*height<=921600&&fps<=24;
  if(legacy&&(quality==null||quality==="auto"))return false;
  if(!["hd30","fullhd30"].includes(quality))throw Error("Повышенное разрешение и 30 FPS нужно выбрать в Animations.");
  const format=width===height?"1:1":width>height?"16:9":"9:16";
  const expected=sirenaVideoQualitySettings(format,quality);
  if(width!==expected.width||height!==expected.height||fps!==expected.fps)throw Error("Разрешение и FPS должны соответствовать выбранному режиму качества.");
  return true;
}

/**
 * High quality only: encode one second at a time in the same FFmpeg worker.
 * The original deterministic frame timeline is untouched; frames are never
 * duplicated, resized, sampled or regenerated. Keep JPEG storage bounded and
 * concatenate equal-codec MP4 chunks only once at the end.
 */
async function runSirenaHighQualityVideoRender(normalized,groups,onProgress,signal){
  const {width,height,fps,frameCount,filename}=normalized;
  const MIB=1024*1024,maxFrameBytes=6*MIB,maxBatchBytes=32*MIB,maxOutputBytes=100*MIB;
  signal?.throwIfAborted();
  const engine=await ensureSirenaFFmpeg(null,signal),pendingFrames=[],chunks=[],owned=new Set();
  let bytesInBatch=0,encodedBytes=0,written=0,encoded=0,codec=null;
  const logs=[],log=({message})=>{if(message){logs.push(String(message));if(logs.length>30)logs.shift();}};
  const outputName="sirena_hd_output.mp4",listName="sirena_hd_chunks.txt";
  const report=()=>onProgress?.(Math.min(.96,(written+encoded)/(2*frameCount)*.94));
  async function remove(path){try{await engine.deleteFile(path);}catch(_){}owned.delete(path);}
  async function encodeBatch(){
    if(!pendingFrames.length)return;
    signal?.throwIfAborted();
    const count=pendingFrames.length,name="sirena_hd_chunk_"+String(chunks.length).padStart(3,"0")+".mp4";
    owned.add(name);
    const base=["-y","-framerate",String(fps),"-start_number","0","-i","sirena_hd_frame_%03d.jpg","-frames:v",String(count)];
    const encoders={
      h264:["-c:v","libx264","-preset","ultrafast","-crf","20"],
      mpeg4:["-c:v","mpeg4","-q:v","3"]
    };
    // Resolve the codec once; subsequent chunks must use the same codec.
    const choices=codec?[codec]:["h264","mpeg4"];
    let exit=-1;
    for(const choice of choices){
      logs.length=0;
      exit=await execSirenaFFmpeg(engine,[...base,...encoders[choice],"-pix_fmt","yuv420p","-video_track_timescale",String(fps*1000),name],110000,signal);
      if(exit===0){codec=choice;break;}
      await remove(name);owned.add(name);
    }
    if(exit!==0)throw Error("Не удалось закодировать видео в высоком качестве. Попробуй режим Авто. "+logs.slice(-3).join(" | ").slice(0,300));
    signal?.throwIfAborted();
    const data=await engine.readFile(name);
    signal?.throwIfAborted();
    if(!(data instanceof Uint8Array)||!data.length)throw Error("FFmpeg не создал сегмент MP4.");
    encodedBytes+=data.byteLength;
    if(encodedBytes>maxOutputBytes)throw Error("Видео превышает лимит 100 МБ. Уменьши длительность или качество.");
    chunks.push(name);
    for(const path of pendingFrames)await remove(path);
    pendingFrames.length=0;bytesInBatch=0;encoded+=count;report();
  }
  async function writeFrame(_frame,blob){
    signal?.throwIfAborted();
    if(blob.size>maxFrameBytes||bytesInBatch+blob.size>maxBatchBytes)throw Error("Кадры этой сцены превышают безопасный объём памяти. Выбери 720p/Авто.");
    const bytes=new Uint8Array(await blob.arrayBuffer());
    signal?.throwIfAborted();
    const name="sirena_hd_frame_"+String(pendingFrames.length).padStart(3,"0")+".jpg";
    owned.add(name);await engine.writeFile(name,bytes);
    pendingFrames.push(name);bytesInBatch+=bytes.byteLength;written++;report();
    // Whole-second chunk boundaries preserve exact timestamp alignment.
    if(pendingFrames.length===fps)await encodeBatch();
  }
  engine.on("log",log);
  try{
    signal?.throwIfAborted();
    for(const group of groups){
      if(group.mode==="3d")await renderSirenaThreeSceneFrames(group.scenes.map(normalizeSirenaThreeScene),width,height,fps,writeFrame,null,signal);
      else await renderSirenaTwoSceneFrames(group.scenes,width,height,fps,writeFrame,null,signal);
    }
    await encodeBatch();
    if(written!==frameCount||encoded!==frameCount||!chunks.length)throw Error("Количество кадров не совпало с планом.");
    // Single chunk also uses concat demuxer; faststart, no re-encoding.
    owned.add(listName);owned.add(outputName);
    await engine.writeFile(listName,new TextEncoder().encode(chunks.map(name=>"file '"+name+"'").join("\n")+"\n"));
    signal?.throwIfAborted();
    const exit=await execSirenaFFmpeg(engine,["-y","-f","concat","-safe","0","-i",listName,"-c","copy","-movflags","+faststart",outputName],110000,signal);
    if(exit!==0)throw Error("FFmpeg не смог собрать MP4 без изменения качества.");
    signal?.throwIfAborted();
    const output=await engine.readFile(outputName);
    signal?.throwIfAborted();
    if(!(output instanceof Uint8Array)||!output.length||output.byteLength>maxOutputBytes)throw Error("Итоговый MP4 пуст или больше 100 МБ.");
    onProgress?.(1);
    return {name:filename,blob:new Blob([output.slice().buffer],{type:"video/mp4"}),bytes:output.byteLength,frames:frameCount,duration:frameCount/fps};
  }finally{
    engine.off("log",log);
    for(const path of owned)await remove(path);
    sirenaFFmpegProgressHandler=null;
  }
}
