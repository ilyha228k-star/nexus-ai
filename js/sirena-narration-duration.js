"use strict";

// Read only bounded local headers; never load the audio payload or a codec to
// measure ordinary PCM WAVE files. Unsupported audio containers use browser
// metadata/seek below; malformed WAVE fails closed.
async function sirenaPcmWaveDuration(blob,signal){
  const read=async(offset,length)=>{
    signal?.throwIfAborted();
    const bytes=new Uint8Array(await blob.slice(offset,offset+length).arrayBuffer());
    signal?.throwIfAborted();
    if(bytes.length!==length)throw Error("Файл WAV повреждён или не завершён.");
    return bytes;
  };
  const word=(bytes,offset=0)=>String.fromCharCode(...bytes.subarray(offset,offset+4));
  const u32=(bytes,offset=0)=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(offset,true);
  const waveHint=/^audio\/(?:x-)?(?:wav|wave)$/i.test(blob.type)||/\.wav$/i.test(blob.name||"");
  if(blob.size<12){if(waveHint)throw Error("Файл WAV повреждён.");return null;}
  const header=await read(0,12),container=word(header),kind=word(header,8);
  if(container!=="RIFF"||kind!=="WAVE"){
    if(["RF64","RIFX"].includes(container)&&kind==="WAVE")return null;
    if(waveHint)throw Error("Файл WAV повреждён или имеет неизвестный формат.");
    return null;
  }
  const end=8+u32(header,4);
  if(end<12||end>blob.size)throw Error("Файл WAV повреждён или не завершён.");
  let offset=12,fmt=null,dataBytes=null;
  for(let count=0;offset<end;count++){
    if(count>=128||offset+8>end)throw Error("Не удалось надёжно прочитать длительность WAV.");
    const chunk=await read(offset,8),name=word(chunk),size=u32(chunk,4),start=offset+8,next=start+size+(size%2);
    if(next>end)throw Error("Файл WAV повреждён или не завершён.");
    if(name==="fmt "){
      if(fmt||size<16)throw Error("Некорректный заголовок WAV.");
      const b=await read(start,16),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
      fmt={tag:v.getUint16(0,true),channels:v.getUint16(2,true),sampleRate:v.getUint32(4,true),byteRate:v.getUint32(8,true),blockAlign:v.getUint16(12,true),bits:v.getUint16(14,true)};
    }else if(name==="data"){
      if(dataBytes!==null||!size)throw Error("Некорректная звуковая дорожка WAV.");
      dataBytes=size;
    }
    offset=next;
  }
  if(!fmt||dataBytes===null)throw Error("Файл WAV не содержитполной звуковой дорожки.");
  // Extensible/compressed WAVE may be valid, but its byteRate alone does not
  // determine sample count. Never estimate from that unverified header.
  if(fmt.tag!==1&&fmt.tag!==3)return null;
  const validBits=fmt.tag===1?[8,16,24,32]:[32,64];
  if(!validBits.includes(fmt.bits)||fmt.channels<1||fmt.channels>32||fmt.sampleRate<1000||fmt.sampleRate>384000||
    fmt.blockAlign!==fmt.channels*fmt.bits/8||fmt.byteRate!==fmt.blockAlign*fmt.sampleRate||dataBytes%fmt.blockAlign)
    throw Error("Некорректные параметры PCM WAV.");
  const seconds=dataBytes/fmt.byteRate;
  if(!Number.isFinite(seconds)||seconds<=0)throw Error("Не удалось определить длительность озвучки.");
  return seconds;
}

// For other supported audio containers use a detached HTMLAudioElement.
// Never play audio. Verify a readable finite duration by seeking near its end.
async function sirenaReadNarrationDuration(blob,signal){
  signal?.throwIfAborted();
  if(!(blob instanceof Blob)||blob.size<=0||blob.size>100*1024*1024)throw Error("Озвучка пуста или превышает лимит 100 МБ.");
  const pcm=await sirenaPcmWaveDuration(blob,signal);
  signal?.throwIfAborted();
  if(pcm!==null)return pcm;
  const media=document.createElement("audio"),url=URL.createObjectURL(blob);
  try{
    return await new Promise((resolve,reject)=>{
      let finished=false,initial=null,target=null;
      const invalid=()=>new Error("Не удалось надёжно определить длительность озвучки. Выбери поддерживаемый аудиофайл, например PCM WAV.");
      const finish=(fn,value)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener("abort",abort);fn(value);};
      const abort=()=>finish(reject,signal.reason||new DOMException("Stopped","AbortError"));
      const fail=()=>finish(reject,invalid());
      const timer=setTimeout(fail,10000);
      signal?.addEventListener("abort",abort,{once:true});
      if(signal?.aborted){abort();return;}
      media.onerror=fail;
      media.onloadedmetadata=()=>{
        const duration=media.duration;
        if(!Number.isFinite(duration)||duration<=0){fail();return;}
        initial=duration;
        target=Math.max(0,duration-.05);
        // A metadata duration must be finite and stable. For a sub-50ms
        // file no meaningful end seek exists; wait for actual loaded data.
        if(target===0){if(media.readyState>=2)checked();else media.onloadeddata=checked;return;}
        try{media.currentTime=target;}catch(_){fail();}
      };
      function checked(){
        const d=media.duration;
        if(initial===null||!Number.isFinite(d)||Math.abs(d-initial)>.005||
          Math.abs(media.currentTime-target)>.10){fail();return;}
        if(media.readyState<2){media.onloadeddata=checked;media.oncanplay=checked;return;}
        finish(resolve,Math.max(initial,d));
      }
      media.onseeked=checked;
      media.preload="metadata";media.src=url;
    });
  }finally{
    media.onloadedmetadata=media.onloadeddata=media.onseeked=media.oncanplay=media.onerror=null;
    media.removeAttribute("src");media.load();URL.revokeObjectURL(url);
  }
}
function sirenaNarrationFitsDuration(narration,video){
  return Number.isFinite(narration)&&narration>0&&Number.isFinite(video)&&video>0&&narration<=video+1e-6;
}
function sirenaNarrationTooLongMessage(narration,video){
  const fmt=n=>Number(n.toFixed(3)).toLocaleString("ru-RU",{maximumFractionDigits:3});
  return "Озвучка длиннее видео ("+fmt(narration)+" сек против "+fmt(video)+" сек). Выбери длиннее видео или укороти аудио. Запись не обрезана.";
}
