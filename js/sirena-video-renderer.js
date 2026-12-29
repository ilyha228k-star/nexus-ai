"use strict";

async function runSirenaVideoRender(args, onProgress) {
  const scenes=Array.isArray(args.scenes)?args.scenes:[];
  if (scenes.some(isSirenaThreeScene)) return runSirenaThreeVideoRender(args,onProgress);
  const width=Number(args.width||720),height=Number(args.height||1280),fps=Number(args.fps||24);
  const totalDuration=scenes.reduce((n,s)=>n+Number(s.duration||0),0),frameCount=Math.ceil(totalDuration*fps);
  if(!scenes.length||frameCount<1||frameCount>192||width*height>921600)throw Error("Параметры рендера превышают лимит этой версии.");
  const filename=String(args.filename||"sirena_render.mp4");
  if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(filename))throw Error("Некорректное имя MP4.");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvas недоступен.");
  const engine=await ensureSirenaFFmpeg(),frameNames=[],ffmpegLogs=[],clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
  // Сохраняем stderr/stdout FFmpeg: иначе код 1 скрывает настоящую причину сбоя.
  const logHandler=({message})=>{if(message){ffmpegLogs.push(String(message));if(ffmpegLogs.length>80)ffmpegLogs.shift();}};
  engine.on("log",logHandler);
  const drawLayer=(layer,p)=>{
    const start=Number(layer.start||0),end=layer.end===undefined?1:Number(layer.end);if(p<start||p>end)return;
    const q=end>start?clamp((p-start)/(end-start),0,1):1;
    const xn=layer.fromX!==undefined||layer.toX!==undefined?lerp(Number(layer.fromX??layer.x??.5),Number(layer.toX??layer.x??.5),q):Number(layer.x??.5);
    const yn=layer.fromY!==undefined||layer.toY!==undefined?lerp(Number(layer.fromY??layer.y??.5),Number(layer.toY??layer.y??.5),q):Number(layer.y??.5);
    ctx.save();ctx.globalAlpha=clamp(Number(layer.opacity??1),0,1);ctx.translate(xn*width,yn*height);
    if(layer.rotation)ctx.rotate(Number(layer.rotation)*Math.PI/180*p);
    const color=String(layer.color||"#fff");
    if(layer.type==="text"){
      const size=clamp(Number(layer.fontSize||54),12,180);ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="700 "+size+"px Arial,sans-serif";
      const words=String(layer.text||"").split(/\s+/),lines=[];let line="";
      for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>width*.84&&line){lines.push(line);line=word;}else line=test;}if(line)lines.push(line);
      const shown=lines.slice(0,5),lh=size*1.16;shown.forEach((txt,n)=>ctx.fillText(txt,0,(n-(shown.length-1)/2)*lh));
    }else if(layer.type==="circle"){ctx.beginPath();ctx.arc(0,0,clamp(Number(layer.r||.08),.002,.45)*Math.min(width,height),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
    else if(layer.type==="rect"){const w=clamp(Number(layer.w||.25),.001,1)*width,h=clamp(Number(layer.h||.12),.001,1)*height;ctx.fillStyle=color;ctx.fillRect(-w/2,-h/2,w,h);}
    else if(layer.type==="line"){ctx.strokeStyle=color;ctx.lineWidth=clamp(Number(layer.w||.004),.001,.05)*Math.min(width,height);ctx.beginPath();ctx.moveTo(-width*.25,0);ctx.lineTo(width*.25,0);ctx.stroke();}
    ctx.restore();
  };
  let sceneIndex=0,sceneStart=0;
  try{
    for(let frame=0;frame<frameCount;frame++){
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time>=sceneStart+Number(scenes[sceneIndex].duration)){sceneStart+=Number(scenes[sceneIndex].duration);sceneIndex++;}
      const scene=scenes[sceneIndex],progress=clamp((time-sceneStart)/Number(scene.duration),0,1);
      ctx.fillStyle=String(scene.background||"#101522");ctx.fillRect(0,0,width,height);
      for(const layer of (scene.layers||[]))drawLayer(layer,progress);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось получить кадр Canvas.")),"image/jpeg",.78));
      const bytes=new Uint8Array(await blob.arrayBuffer()),name="sirena_frame_"+String(frame).padStart(5,"0")+".jpg";
      await engine.writeFile(name,bytes);frameNames.push(name);if(onProgress)onProgress((frame+1)/frameCount*.72);
    }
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
