"use strict";

// Optional silent video encoder. Feature discovery is local, and the small
// unmodified muxer is lazy, same-origin and independent of the FFmpeg CDN.
// Keep existing encoding for unsupported devices and complex frame groups.
let sirenaNativeMuxerPromise;
let sirenaNativeDisabled=false,sirenaNativeNeedsReload=false;
function sirenaNativeWait(promise,signal,timeoutMs=0){
  if(signal?.aborted){Promise.resolve(promise).catch(()=>{});signal.throwIfAborted();}
  return new Promise((resolve,reject)=>{
    let finished=false,timer;
    const finish=(fn,value)=>{if(finished)return;finished=true;if(timer)clearTimeout(timer);signal?.removeEventListener("abort",abort);fn(value);};
    const abort=()=>finish(reject,signal.reason||new DOMException("Stopped","AbortError"));
    if(timeoutMs)timer=setTimeout(()=>finish(reject,Error("WebCodecs initialization timed out.")),timeoutMs);
    signal?.addEventListener("abort",abort,{once:true});
    Promise.resolve(promise).then(value=>finish(resolve,value),error=>finish(reject,error));
  });
}
// Only completed, standalone silent plans may opt in. Any draft or recovery
// remains on the established FFmpeg path; never mix encoder bitstreams in concat.
function sirenaNativeJobIsDraft(job){
  return !job||job.partial||job.characterDraft||job.salvageDraft||job.templateDraft||
    job.blockActorDraft||job.mechanismDraft||job.sculptureDraft||job.povDraft||job.stickProgress||
    job.reviewState==="unavailable"||Boolean(job.recoveredScenes?.length);
}
function sirenaNativeStandaloneArgsEligible(args){
  const scene=args?.scenes?.length===1?args.scenes[0]:null;
  return Boolean(args?.filename==="sirena.mp4"&&args.quality==="auto"&&scene&&
    Number.isFinite(scene.duration)&&scene.duration>=2&&scene.duration<=8&&
    Array.isArray(scene.layers)&&scene.layers.length>0&&!isSirenaThreeScene(scene));
}
function sirenaNativeStandalonePlanEligible(options,seconds,parts,quality,planned,job,visualDraft=false){
  return Boolean(options?.voice===false&&!options.narrationId&&quality==="auto"&&
    Number.isFinite(seconds)&&seconds>=2&&seconds<=8&&parts?.length===1&&parts[0]===seconds&&
    planned?.length===1&&Math.abs(planned[0].duration-seconds)<1e-7&&
    !visualDraft&&!sirenaNativeJobIsDraft(job)&&
    sirenaNativeStandaloneArgsEligible({filename:"sirena.mp4",quality,scenes:planned}));
}
function sirenaNativeEligible(normalized,groups){
  return !sirenaNativeDisabled&&!sirenaNativeNeedsReload&&typeof VideoEncoder==="function"&&typeof createImageBitmap==="function"&&
    window.isSecureContext===true&&!normalized.highQuality&&normalized.frameCount<=192&&
    normalized.width%2===0&&normalized.height%2===0&&groups.length===1&&groups[0].mode==="2d";
}
async function sirenaNativePrepare(normalized,groups,signal){
  if(!sirenaNativeEligible(normalized,groups))return null;
  signal?.throwIfAborted();
  const {width,height,fps}=normalized;
  const bitrate=Math.max(650000,Math.min(8000000,Math.round(width*height*fps*.13)));
  const candidates=["avc1.4d0034","avc1.42001f"];
  let supported=false;
  for(const codec of candidates){try{const value=await sirenaNativeWait(VideoEncoder.isConfigSupported({codec,width,height,framerate:fps,bitrate,avc:{format:"avc"}}),signal,2500);if(value.supported){supported=true;break;}}catch(_){}}
  signal?.throwIfAborted();if(!supported)return null;
  try{
    if(!sirenaNativeMuxerPromise)sirenaNativeMuxerPromise=import(new URL("./vendor/mediabunny/mediabunny-1.66.8.min.mjs",location.href).href).catch(error=>{sirenaNativeMuxerPromise=null;throw error;});
    const lib=await sirenaNativeWait(sirenaNativeMuxerPromise,signal,12000);signal?.throwIfAborted();
    if(typeof lib.Output!=="function"||typeof lib.canEncodeVideo!=="function"||!await sirenaNativeWait(lib.canEncodeVideo("avc",{width,height,bitrate,frameRate:fps}),signal,5000))return null;
    signal?.throwIfAborted();
    return {lib,bitrate};
  }catch(error){signal?.throwIfAborted();return null;}
}
async function runSirenaNativeVideoRender(normalized,groups,prepared,onProgress,signal){
  const {width,height,fps,frameCount,filename}=normalized;
  const {lib,bitrate}=prepared;
  const target=new lib.BufferTarget(), output=new lib.Output({format:new lib.Mp4OutputFormat(),target});
  const source=new lib.VideoSampleSource({codec:"avc",bitrate,keyFrameInterval:1});
  output.addVideoTrack(source,{frameRate:fps});let written=0,overflow=false,cancelPromise=null,failure=null;
  const unwatch=target.on("write",({end})=>{if(end>100*1024*1024)overflow=true;});
  const abort=()=>{if(!cancelPromise&&output.state!=="finalized"&&output.state!=="canceled"){try{cancelPromise=Promise.resolve(output.cancel());}catch(error){cancelPromise=Promise.reject(error);}}return cancelPromise||Promise.resolve();};
  const onAbort=()=>{abort().catch(()=>{});};
  async function phase(action,timeout){try{signal?.throwIfAborted();return await sirenaNativeWait(action(),signal,timeout);}catch(error){signal?.throwIfAborted();throw Object.assign(Error("Браузерный кодировщик не завершил обработку."),{nativeCodecFailure:true});}}
  signal?.addEventListener("abort",onAbort,{once:true});
  try{
    signal?.throwIfAborted();await phase(()=>output.start(),15000);
    for(const group of groups){
      await renderSirenaTwoSceneFrames(group.scenes,width,height,fps,async(_frame,blob)=>{
        signal?.throwIfAborted();if(overflow)throw Error("MP4 превышает лимит 100 МБ.");
        const pendingBitmap=createImageBitmap(blob);let bitmap;try{bitmap=await sirenaNativeWait(pendingBitmap,signal,15000);}catch(error){pendingBitmap.then(b=>b.close(),()=>{});throw error;}
        let sample=null;
        try{signal?.throwIfAborted();sample=new lib.VideoSample(bitmap,{timestamp:written/fps,duration:1/fps});await phase(()=>source.add(sample,written===0?{keyFrame:true}:undefined),20000);}
        finally{sample?.close();bitmap.close();}
        signal?.throwIfAborted();written++;
        if(onProgress)onProgress(Math.min(.9,written/frameCount*.9));
      },null,signal);
    }
    if(written!==frameCount)throw Error("Количество кадров не совпало с планом.");
    signal?.throwIfAborted();await phase(()=>output.finalize(),30000);
    signal?.throwIfAborted();const buffer=target.buffer;
    if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<=0||overflow||buffer.byteLength>100*1024*1024)throw Error("Некорректный или слишком большой MP4 WebCodecs.");
    const blob=new Blob([buffer],{type:"video/mp4"});onProgress?.(1);
    return {name:filename,blob,bytes:blob.size,frames:frameCount,duration:frameCount/fps,encoder:"webcodecs"};
  }catch(error){failure=error;if(error.nativeCodecFailure)sirenaNativeDisabled=true;signal?.throwIfAborted();throw error;}
  finally{
    signal?.removeEventListener("abort",onAbort);try{unwatch?.();}catch(_){}
    if(output.state!=="finalized"||cancelPromise){
      try{await sirenaNativeWait(abort(),undefined,5000);if(output.state!=="canceled"&&output.state!=="finalized")sirenaNativeNeedsReload=true;}
      catch(_){sirenaNativeNeedsReload=true;}
    }
    if(failure?.nativeCodecFailure&&!signal?.aborted){
      failure.message=sirenaNativeNeedsReload?"Браузерный кодировщик не остановился. Перезагрузи вкладку перед новой генерацией.":"Браузерный кодировщик не завершился. Повтори генерацию — будет использован FFmpeg.";
    }
  }
}
