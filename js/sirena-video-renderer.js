"use strict";

async function runSirenaVideoRender(args, onProgress, signal) {
  const normalized=normalizeSirenaVideoRenderArgs(args);
  args=normalized;
  const scenes=normalized.scenes;
  if (scenes.some(isSirenaThreeScene)) return runSirenaThreeVideoRender(args,onProgress,signal);
  const {width,height,fps,totalDuration,frameCount,filename}=normalized;
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvas недоступен.");
  const engine=await ensureSirenaFFmpeg(),frameNames=[],ffmpegLogs=[],clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
  // Сохраняем stderr/stdout FFmpeg: иначе код 1 скрывает настоящую причину сбоя.
  const logHandler=({message})=>{if(message){ffmpegLogs.push(String(message));if(ffmpegLogs.length>80)ffmpegLogs.shift();}};
  engine.on("log",logHandler);
  const drawLayer=(layer,p)=>drawSirena2DLayer(ctx,layer,p,width,height);
  let sceneIndex=0,sceneStart=0;
  try{
    for(let frame=0;frame<frameCount;frame++){
      signal?.throwIfAborted();
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time>=sceneStart+Number(scenes[sceneIndex].duration)){sceneStart+=Number(scenes[sceneIndex].duration);sceneIndex++;}
      const scene=scenes[sceneIndex],progress=clamp((time-sceneStart)/Number(scene.duration),0,1);
      ctx.fillStyle=String(scene.background||"#101522");ctx.fillRect(0,0,width,height);
      for(const layer of (scene.layers||[]))drawLayer(layer,progress);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось получить кадр Canvas.")),"image/jpeg",.78));
      const bytes=new Uint8Array(await blob.arrayBuffer()),name="sirena_frame_"+String(frame).padStart(5,"0")+".jpg";
      await engine.writeFile(name,bytes);frameNames.push(name);if(onProgress)onProgress((frame+1)/frameCount*.72);
    }
    signal?.throwIfAborted();
    const outputName="sirena_render_output.mp4";
    // В некоторых сборках ffmpeg.wasm libx264 отсутствует. Пробуем его первым,
    // а затем используем более совместимый MPEG-4 Part 2, сохраняя контейнер MP4.
    let exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-c:v","libx264","-preset","ultrafast","-crf","24","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    if(exitCode!==0){
      try{await engine.deleteFile(outputName);}catch(_){}
      ffmpegLogs.length=0;
      exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-c:v","mpeg4","-q:v","5","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    }
    if(exitCode!==0){
      const detail=ffmpegLogs.slice(-12).join(" | ").slice(-1400);
      throw Error("FFmpeg не смог закодировать MP4 даже резервным кодеком (код "+exitCode+"). "+(detail||"Лог FFmpeg пуст."));
    }
    if(onProgress)onProgress(.95);
    const output=await engine.readFile(outputName);if(!(output instanceof Uint8Array)||!output.length)throw Error("FFmpeg не создал MP4.");
    if(output.byteLength>100*1024*1024)throw Error("MP4 превышает лимит 100 МБ.");
    return {name:filename,blob:new Blob([output.slice().buffer],{type:"video/mp4"}),bytes:output.byteLength,frames:frameCount,duration:totalDuration};
  }finally{engine.off("log",logHandler);for(const name of frameNames){try{await engine.deleteFile(name);}catch(_){}}try{await engine.deleteFile("sirena_render_output.mp4");}catch(_){}}
}
