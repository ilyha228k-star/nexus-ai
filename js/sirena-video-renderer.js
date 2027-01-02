"use strict";

/* One frame timeline and encoder for 2D, 3D, and mixed shots. Camera/vector
 * drawing is the only mode-specific work; the MP4 has a single format/FPS. */
function drawSirenaTwoSceneFrame(ctx,scene,localTime,width,height){
  const progress=Math.max(0,Math.min(1,localTime/scene.duration));
  drawSirenaSceneBackground(ctx,scene,width,height);
  for(const layer of (scene.layers||[]))drawSirena2DLayer(ctx,layer,progress,width,height,localTime);
  drawSirenaSceneCaptions(ctx,scene.captions,localTime,width,height);
}
async function renderSirenaTwoSceneFrames(scenes,width,height,fps,onFrame,onProgress,signal){
  for(const scene of scenes){signal?.throwIfAborted();await prepareSirenaVectorArt(scene);}
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvas недоступен.");
  const totalDuration=scenes.reduce((sum,scene)=>sum+scene.duration,0);
  const frameCount=Math.ceil(totalDuration*fps-1e-7);
  let sceneIndex=0,sceneStart=0;
  try{
    for(let frame=0;frame<frameCount;frame++){
      signal?.throwIfAborted();
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time+1e-7>=sceneStart+Number(scenes[sceneIndex].duration)){
        sceneStart+=Number(scenes[sceneIndex].duration);sceneIndex++;
      }
      const scene=scenes[sceneIndex],localTime=Math.max(0,time-sceneStart);
      drawSirenaTwoSceneFrame(ctx,scene,localTime,width,height);
      // Higher JPEG quality is important for text and flat vector outlines.
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось получить кадр Canvas.")),"image/jpeg",.94));
      signal?.throwIfAborted();
      await onFrame(frame,blob);
      if(onProgress)onProgress((frame+1)/frameCount);
    }
  }finally{canvas.width=1;canvas.height=1;}
  return {frames:frameCount,duration:totalDuration};
}

function groupSirenaVideoShots(scenes,fps){
  const groups=[];let elapsed=0,previousFrames=0;
  for(const scene of scenes){
    elapsed+=scene.duration;
    const boundary=Math.ceil(elapsed*fps-1e-7),frames=boundary-previousFrames;
    previousFrames=boundary;
    if(!frames)continue;
    const duration=frames/fps;
    const shot={...scene,duration,captions:(scene.captions||[]).map(cue=>({...cue,end:Math.min(cue.end,duration)})).filter(cue=>cue.end>cue.start)};
    const mode=isSirenaThreeScene(shot)?"3d":"2d";
    if(groups.length&&groups.at(-1).mode===mode){groups.at(-1).scenes.push(shot);groups.at(-1).frames+=frames;}
    else groups.push({mode,scenes:[shot],frames});
  }
  return groups;
}

// Optional review pilot: only ordinary, bounded procedural 2D. SVG decoding
// and non-system fonts are excluded rather than changed for the preview.
function sirenaPlanFrameLayerEligible(layer,depth=0){
  if(depth>4||!layer||!["text","circle","ellipse","rect","line","polygon","path","rig"].includes(layer.type)||layer.motionDesign)return false;
  if(layer.type==="text"&&layer.fontWeight!==undefined&&!/^(?:[1-9]00|normal|bold|bolder|lighter)$/.test(String(layer.fontWeight)))return false;
  if(layer.type==="text"&&layer.fontFamily!==undefined){
    const families=String(layer.fontFamily).split(",").map(f=>f.trim().replace(/^(?:"([^"]+)"|'([^']+)')$/,"$1$2").toLowerCase());
    if(!families.length||families.some(f=>!["arial","sans-serif","serif","monospace","system-ui","georgia","times new roman","courier new","verdana","tahoma","trebuchet ms","helvetica"].includes(f)))return false;
  }
  return layer.type!=="rig"||Array.isArray(layer.layers)&&layer.layers.every(child=>sirenaPlanFrameLayerEligible(child,depth+1));
}
function sirenaPlanFramePreviewEligible(scenes,width,height,fps,quality){
  return quality==="auto"&&Number.isInteger(width)&&Number.isInteger(height)&&width>=2&&height>=2&&
    width*height<=921600&&Math.max(width,height)<=1280&&[20,24].includes(fps)&&
    scenes?.length===2&&scenes[0].duration===8&&scenes[1].duration===7&&scenes.every(scene=>
      !isSirenaThreeScene(scene)&&!scene.motionDesignCompiled&&!scene.interfaceDesignCompiled&&
      Array.isArray(scene.layers)&&scene.layers.length&&scene.layers.every(layer=>sirenaPlanFrameLayerEligible(layer)));
}
function disposeSirenaPlanFramePreviews(frames){
  for(const frame of frames||[])if(frame?.canvas){frame.canvas.width=1;frame.canvas.height=1;}
}
async function renderSirenaPlanMidpointFrames(scenes,width,height,fps,quality,signal){
  if(!sirenaPlanFramePreviewEligible(scenes,width,height,fps,quality))throw Error("Предпросмотр этих сцен недоступен.");
  signal?.throwIfAborted();
  const frames=[],scratch=document.createElement("canvas");scratch.width=width;scratch.height=height;
  const scale=Math.min(1,480/Math.max(width,height),270/Math.min(width,height));
  const tw=Math.max(1,Math.round(width*scale)),th=Math.max(1,Math.round(height*scale));
  try{
    const ctx=scratch.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvas недоступен.");
    for(const [index,scene] of scenes.entries()){
      // Yield to Stop/view/account cancellation before each bounded draw.
      await new Promise(resolve=>setTimeout(resolve,0));signal?.throwIfAborted();
      // Use the same per-scene validation and frame-rounded timeline as the
      // actual video job. Clone only when the user explicitly requests frames.
      const normalized=normalizeSirenaVideoRenderArgs({scenes:[structuredClone(scene)],width,height,fps,quality});
      const group=groupSirenaVideoShots(normalized.scenes,fps)[0];
      if(group.mode!=="2d"||group.scenes.length!==1)throw Error("Предпросмотр 2D недоступен.");
      const localTime=Math.min(group.frames-1,Math.floor(group.frames/2))/fps;
      drawSirenaTwoSceneFrame(ctx,group.scenes[0],localTime,width,height);
      const canvas=document.createElement("canvas");canvas.width=tw;canvas.height=th;
      frames.push({canvas,scene:index+1,time:localTime});
      const thumb=canvas.getContext("2d",{alpha:false});if(!thumb)throw Error("Canvas недоступен.");
      // Absolute text, shadows and strokes must be drawn at actual video
      // pixels first; only the finished raster is resized for the small card.
      thumb.drawImage(scratch,0,0,tw,th);signal?.throwIfAborted();
    }
    return frames;
  }catch(error){disposeSirenaPlanFramePreviews(frames);throw error;}
  finally{scratch.width=1;scratch.height=1;}
}

async function runSirenaVideoRender(args,onProgress,signal,runtime={}){
  if(typeof sirenaNativeNeedsReload!=="undefined"&&sirenaNativeNeedsReload)throw Error("Перезагрузи вкладку: предыдущий браузерный кодировщик не подтвердил остановку.");
  const normalized=normalizeSirenaVideoRenderArgs(args);
  const {width,height,fps,frameCount,filename}=normalized;
  const groups=groupSirenaVideoShots(normalized.scenes,fps);
  if(groups.some(group=>group.mode==="3d")&&(width<320||height<320||fps<12)){
    throw Error("3D-рендер требует размер кадра не менее 320×320 и минимум 12 FPS.");
  }
  signal?.throwIfAborted();
  if(normalized.highQuality)return runSirenaHighQualityVideoRender(normalized,groups,onProgress,signal);
  const native=runtime.preferNative===true&&typeof sirenaNativePrepare==="function"?await sirenaNativePrepare(normalized,groups,signal):null;
  if(native)return runSirenaNativeVideoRender(normalized,groups,native,onProgress,signal);
  const engine=await ensureSirenaFFmpeg(null,signal),frameNames=[],ffmpegLogs=[];
  signal?.throwIfAborted();
  const logHandler=({message})=>{if(message){ffmpegLogs.push(String(message));if(ffmpegLogs.length>80)ffmpegLogs.shift();}};
  engine.on("log",logHandler);
  let written=0;
  try{
    for(const group of groups){
      const writeFrame=async(_frame,blob)=>{
        signal?.throwIfAborted();
        const bytes=new Uint8Array(await blob.arrayBuffer()),name="sirena_frame_"+String(written).padStart(5,"0")+".jpg";
        signal?.throwIfAborted();
        await engine.writeFile(name,bytes);frameNames.push(name);written++;
        if(onProgress)onProgress(written/frameCount*.72);
      };
      if(group.mode==="3d"){
        const scenes=group.scenes.map(normalizeSirenaThreeScene);
        await renderSirenaThreeSceneFrames(scenes,width,height,fps,writeFrame,null,signal);
      }else await renderSirenaTwoSceneFrames(group.scenes,width,height,fps,writeFrame,null,signal);
    }
    if(written!==frameCount)throw Error("Количество кадров не совпало с планом ("+written+"/"+frameCount+").");
    signal?.throwIfAborted();
    const outputName="sirena_render_output.mp4";
    const base=["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-frames:v",String(frameCount)];
    let exitCode=await execSirenaFFmpeg(engine,[...base,"-c:v","libx264","-preset","ultrafast","-crf","20","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000,signal);
    if(exitCode!==0){
      try{await engine.deleteFile(outputName);}catch(_){}
      ffmpegLogs.length=0;
      exitCode=await execSirenaFFmpeg(engine,[...base,"-c:v","mpeg4","-q:v","3","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000,signal);
    }
    if(exitCode!==0)throw Error("FFmpeg не смог закодировать MP4 (код "+exitCode+"). "+ffmpegLogs.slice(-10).join(" | ").slice(-1200));
    signal?.throwIfAborted();
    if(onProgress)onProgress(.95);
    const output=await engine.readFile(outputName);
    signal?.throwIfAborted();
    if(!(output instanceof Uint8Array)||!output.length)throw Error("FFmpeg не создал MP4.");
    if(output.byteLength>100*1024*1024)throw Error("MP4 превышает лимит 100 МБ.");
    if(onProgress)onProgress(1);
    return {name:filename,blob:new Blob([output.slice().buffer],{type:"video/mp4"}),bytes:output.byteLength,frames:frameCount,duration:frameCount/fps};
  }finally{
    engine.off("log",logHandler);
    for(const name of frameNames){try{await engine.deleteFile(name);}catch(_){}}
    try{await engine.deleteFile("sirena_render_output.mp4");}catch(_){}
    sirenaFFmpegProgressHandler=null;
  }
}
