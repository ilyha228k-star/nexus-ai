"use strict";

// Read only the MP4 box headers needed to establish that a real audio track
// exists (a video player's loadedmetadata alone cannot prove this).
async function inspectSirenaMp4Tracks(blob,signal){
  if(blob?.type!=="video/mp4"||blob.size<32)return {video:false,audio:false};
  const read=async(start,count)=>{
    signal?.throwIfAborted();
    return new Uint8Array(await blob.slice(start,start+count).arrayBuffer());
  };
  const boxes=async(start,end)=>{
    const list=[];let offset=start;
    for(let i=0;i<4096&&offset+8<=end;i++){
      const block=await read(offset,16);if(block.length<8)break;
      const view=new DataView(block.buffer,block.byteOffset,block.byteLength),type=String.fromCharCode(...block.slice(4,8));
      let size=view.getUint32(0),header=8;
      if(size===1){if(block.length<16)break;size=Number(view.getBigUint64(8));header=16;}
      else if(size===0)size=end-offset;
      if(!Number.isSafeInteger(size)||size<header||offset+size>end)break;
      list.push({type,start:offset+header,end:offset+size});offset+=size;
    }
    return list;
  };
  const top=await boxes(0,blob.size),moov=top.find(box=>box.type==="moov");
  if(!moov)return {video:false,audio:false};
  const tracks={video:false,audio:false};
  for(const trak of (await boxes(moov.start,moov.end)).filter(box=>box.type==="trak")){
    const mdia=(await boxes(trak.start,trak.end)).find(box=>box.type==="mdia");
    if(!mdia)continue;
    const hdlr=(await boxes(mdia.start,mdia.end)).find(box=>box.type==="hdlr");
    if(!hdlr||hdlr.end-hdlr.start<12)continue;
    const kind=String.fromCharCode(...await read(hdlr.start+8,4));
    if(kind==="vide")tracks.video=true;
    if(kind==="soun")tracks.audio=true;
  }
  return tracks;
}

// Verify the actual container, decoded media and requested duration, never the
// agent's file name or claims alone. Optional format and audio expectations are
// used when the render reports reliable geometry / a narration source.
async function checkSirenaFinalVideo(blob,seconds,signal,{audio=false,format=null}={}){
  if(blob?.type!=="video/mp4"||blob.size<32)return false;
  const header=new Uint8Array(await blob.slice(4,8).arrayBuffer());
  if(String.fromCharCode(...header)!=="ftyp")return false;
  if(audio&&!(await inspectSirenaMp4Tracks(blob,signal)).audio)return false;
  signal?.throwIfAborted();
  const url=URL.createObjectURL(blob),video=document.createElement("video");
  try{
    return await new Promise(resolve=>{
      let done=false;
      const timer=setTimeout(()=>finish(false),12000),cancel=()=>finish(false);
      function finish(valid){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener("abort",cancel);resolve(valid);}
      signal?.addEventListener("abort",cancel,{once:true});
      if(signal?.aborted){cancel();return;}
      video.onerror=cancel;
      video.onloadeddata=()=>{
        const d=video.duration;
        const matches=seconds?Math.abs(d-seconds)<=.15:d>=120&&d<=180;
        if(!matches||!video.videoWidth||!video.videoHeight)return finish(false);
        const ratio={"9:16":9/16,"16:9":16/9,"1:1":1}[format];
        if(ratio&&Math.abs(video.videoWidth/video.videoHeight-ratio)>.025)return finish(false);
        video.onseeked=()=>finish(video.readyState>=2&&video.currentTime>=d-.25);
        video.currentTime=Math.max(0,d-.15);
        if(d<=.15)finish(video.readyState>=2);
      };
      video.muted=true;video.preload="auto";video.src=url;
    });
  }finally{
    video.onloadeddata=video.onseeked=video.onerror=null;
    video.removeAttribute("src");video.load();URL.revokeObjectURL(url);
  }
}

function splitSirenaContentDuration(duration){
  const seconds=/мин|min/i.test(String(duration))?Math.max(120,Math.min(180,(Number.parseInt(duration,10)||2)*60)):Number.parseInt(duration,10);
  if(!Number.isFinite(seconds)||seconds<2||seconds>180)throw Error("Недопустимая длительность Animations.");
  const parts=[];
  let left=seconds;
  while(left>8){parts.push(8);left-=8;}
  if(left===1&&parts.length){parts[parts.length-1]--;left++;}
  if(left)parts.push(left);
  return {seconds,parts};
}
function sirenaContentMode(options){
  const style=String(options.style||""),idea=String(options.idea||"");
  if(/2D Meets 3D/i.test(style))return "mixed";
  if(/3d|3д|3D|Blender|Roblox|Cinematic Blocks|Miniatures/i.test(style))return "3d";
  if(/2d|2д|Cartoon|Vector|Cutout|Hand.drawn|Stick Figures|Motion|Typography|Logo/i.test(style))return "2d";
  if(/\b3d\b|3д|тр[её]хмер|объ[её]мн|пространств/i.test(idea))return "3d";
  if(/\b2d\b|2д|двумер|мультфильм|рисован|motion design/i.test(idea))return "2d";
  return "auto";
}
function parseSirenaShotPlan(reply,parts,options,mode,width,height){
  const text=String(reply||""),start=text.indexOf("{"),end=text.lastIndexOf("}");
  if(start<0||end<=start)throw Error("Модель не вернула структурированный план сцен.");
  let plan;
  try{plan=JSON.parse(text.slice(start,end+1));}catch(_){throw Error("Некорректный JSON сцен от модели.");}
  const scenes=plan.scenes;
  if(!Array.isArray(scenes)||scenes.length!==parts.length)throw Error("Число сцен не соответствует таймлайну.");
  const clean=scenes.map((scene,index)=>{
    if(!scene||typeof scene!=="object")throw Error("Некорректная сцена.");
    const duration=parts[index],has3d=Array.isArray(scene.objects)&&scene.objects.length>0,has2d=Array.isArray(scene.layers)&&scene.layers.length>0;
    if((mode==="3d"&&!has3d)||(mode==="2d"&&!has2d)||(mode==="2d"&&has3d)||(!has3d&&!has2d))throw Error("Сцена не соответствует выбранной технике.");
    const safeScene={...scene,duration,captions:[]};
    if(options.captions){
      // These are shot-local caption cues, not an implied transcription of a
      // user-supplied narration audio track.
      if(Array.isArray(scene.captions))safeScene.captions=scene.captions.slice(0,16);
      else if(String(scene.caption||scene.narration||"").trim()){
        safeScene.captions=[{text:String(scene.caption||scene.narration).trim().slice(0,170),start:Math.min(.15,duration*.1),end:Math.max(.2,duration-.12)}];
      }
    }
    // Apply the same limits before any frame is allocated; don't let a JSON
    // response bypass the ordinary video_render guards.
    return normalizeSirenaVideoRenderArgs({scenes:[safeScene],width,height,fps:24}).scenes[0];
  });
  return {scenes:clean,continuity:String(plan.continuity||"").slice(0,600)};
}

function createSirenaVideoJob(options,output,status,signal){
  const {seconds,parts}=splitSirenaContentDuration(options.duration);
  const mode=sirenaContentMode(options);
  const short2D=seconds===15&&mode==="2d"&&!options.voice;
  const [width,height]=options.format==="16:9"?[1280,720]:options.format==="1:1"?[720,720]:[720,1280];
  const segments=new Map(),assembled=new Map();
  const session=new AbortController(),liveSignal=AbortSignal.any([signal,session.signal]);
  let timer,readyTimer;
  const warning=options.voice&&!options.narrationId?"Озвучка не добавлена: встроенный генератор речи пока недоступен; прикрепи готовый аудиофайл.":null;
  function deadline(ms){clearTimeout(timer);timer=setTimeout(()=>session.abort(new DOMException("Render timeout","TimeoutError")),ms);}
  function known(id){return segments.get(id)||assembled.get(id);}
  function hasCaption(scene){
    return Boolean(scene?.captions?.length||(scene?.layers||[]).some(layer=>layer.type==="text"&&String(layer.text||"").trim()&&Number(layer.y??.5)>=.70));
  }
  function panelNotice(title,message,kind="warning"){
    job.ui?.addEvent?.(title,message,kind);
    if(job.ui?.panel)job.ui.panel.hidden=false;
  }
  const job={
    final:null,draftReady:null,completionMessage:"Задача завершена.",
    onRequest(event){
      status.textContent=event.name==="video_render"?"Рендер видео…":"Обработка видео…";deadline(110000);
    },
    onReady(done){clearTimeout(readyTimer);readyTimer=setTimeout(done,1000);},
    async accept(event,result,id,activeSignal){
      if(job.final||/preview|animatic|style[_-]?frame/i.test(result.name))return false;
      if(event.name==="video_render"){
        const args=event.arguments||{},shotList=args.scenes||[];
        segments.set(id,{id,agent:event.agent,duration:result.duration,args,captions:shotList.length>0&&shotList.every(hasCaption),geometry:Number.isFinite(Number(args.width))&&Number.isFinite(Number(args.height))});
        if(activeSignal===liveSignal)deadline(35000);
        return false;
      }
      const args=event.arguments||{};let candidate;
      if(args.operation==="concat"){
        if(!Array.isArray(args.inputs)||args.inputs.length<2||!args.inputs.every(key=>known(key)))return false;
        const info=args.inputs.map(key=>known(key));
        candidate={id,name:result.name,captions:info.every(item=>item.captions),geometry:info.every(item=>item.geometry),duration:info.reduce((sum,item)=>sum+Number(item.duration||0),0)};
        assembled.set(id,candidate);
      }else if(args.operation==="mux_audio"){
        const original=assembled.get(args.video_id);
        if(!options.voice||!options.narrationId||args.audio_id!==options.narrationId||!original)return false;
        candidate={...original,id,name:result.name};
      }else return false;
      const wantsAudio=args.operation==="mux_audio";
      const durationTarget=/мин|min/i.test(String(options.duration))?null:seconds;
      if(!/\.mp4$/i.test(result.name)||!await checkSirenaFinalVideo(result.blob,durationTarget,activeSignal,{audio:wantsAudio,format:candidate.geometry?options.format:null}))return false;
      activeSignal.throwIfAborted();
      if(options.narrationId&&options.voice&&!wantsAudio){
        job.draftReady=candidate;
        return false;
      }
      job.final={...candidate,audio:wantsAudio};
      return true;
    },
    async run(request){
      const providedNarration=options.voice&&options.narrationId;
      const supplemental=short2D?
        "Animations: разработчик вызывает video_render дважды, 8 и 7 секунд, одинаковые 24 fps и "+width+"x"+height+". Затем concat по фактическим file_id. Остальные агенты не дублируют рендер.\n":
        "Animations: построй последовательные сегменты по "+parts.join("+")+" секунд, "+width+"x"+height+", 24 fps. Создавай реальные объекты и движение.\n";
      request.requestMessage=supplemental+
        (options.voice?"Речевого синтеза нет. "+(providedNarration?"Браузер добавит прикреплённую озвучку после concat, не пытайся искать или генерировать новые аудиофайлы.":"Сделай визуальный черновик без звука; не утверждай, что озвучил его.")+"\n":"")+
        request.requestMessage;
      // Longer projects require hierarchical assembly, not a worker-side
      // concat call beyond its 8-input contract.
      if(parts.length<=8){
        deadline(short2D?45000:85000);
        try{await trySirenaChatSpecialRoutes({...request,signal:liveSignal,videoJob:job});}
        catch(error){signal.throwIfAborted();}
        finally{clearTimeout(timer);clearTimeout(readyTimer);session.abort();}
      }else ensureLocalPanel(request);
      signal.throwIfAborted();
      if(!job.final&&!job.draftReady)await recover(request);
      if(!job.final&&job.draftReady){
        signal.throwIfAborted();
        status.textContent="Добавляю прикреплённую озвучку…";
        try{await execute("ffmpeg_process",{operation:"mux_audio",video_id:job.draftReady.id,audio_id:options.narrationId,output:"sirena_voice.mp4"});}
        catch(error){signal.throwIfAborted();await publishDraft("Не удалось добавить прикреплённую озвучку.");}
        if(!job.final)await publishDraft("Не получилось подтвердить аудиодорожку в MP4.");
      }
      if(!job.final||!output.querySelector(".sirena-generated-artifact-video"))throw Error("Итоговый MP4 не получен.");
      if(warning){job.completionMessage="Видеочерновик готов, без озвучки.";panelNotice("Озвучка не добавлена",warning);}
      if(options.captions&&!job.final.captions)panelNotice("Субтитры","Не удалось подтвердить подписи во всех сценах. Видео доступно как результат с неполными субтитрами.");
      if(options.captions&&providedNarration&&job.final.captions)panelNotice("Субтитры","Подписи синхронизированы со сценами; это не автоматическая расшифровка прикреплённой записи.","status");
      if(job.ui?.state)job.ui.state.textContent=job.completionMessage;
      job.ui?.head?.classList.add("complete");
      if(job.ui?.panel)job.ui.panel.hidden=false;
    }
  };

  function ensureLocalPanel(request){
    if(!job.ui)job.ui=createMultiAiLivePanel(request.typing,output);
    if(job.ui.panel)job.ui.panel.hidden=false;
  }
  async function publishDraft(reason){
    if(job.final)return;
    const file=await sirenaLargeFileReadBlob(job.draftReady.id,100*1024*1024);
    signal.throwIfAborted();
    job.final={...job.draftReady,audio:false};
    const url=URL.createObjectURL(file.blob);
    job.ui.addArtifact("Черновик без озвучки",job.draftReady.name+" · "+formatFileSize(file.blob.size),url,job.draftReady.name,"video/mp4");
    job.completionMessage="Видеочерновик готов, без озвучки.";
    panelNotice("Озвучка не добавлена",reason);
  }

  function compatible(a,b){return ["width","height","fps"].every(k=>a.args[k]===b.args[k]);}
  function reusableSegments(){
    const entries=[...segments.values()];
    for(let start=0;start<entries.length;start++){
      const first=entries[start];
      if(!first.geometry&&options.captions)continue;
      const same=entries.slice(start).filter(item=>item.agent===first.agent&&compatible(item,first));
      let sum=0;const ids=[];
      for(const item of same){
        const duration=Number(item.duration);
        if(!Number.isFinite(duration)||duration<=0)break;
        sum+=duration;ids.push(item.id);
        if(Math.abs(sum-seconds)<=.15&&ids.length>=2)return ids;
        if(sum>seconds+.15)break;
      }
    }
    return null;
  }
  async function recover(request){
    ensureLocalPanel(request);
    let ids=reusableSegments();
    if(!ids){
      status.textContent="Подготавливаю сцены…";
      const planned=[];let continuity="";
      const batchSize=mode==="3d"?2:mode==="mixed"?2:3;
      for(let start=0;start<parts.length;start+=batchSize){
        signal.throwIfAborted();
        const requested=parts.slice(start,start+batchSize);
        status.textContent="План сцен "+(start+1)+"–"+(start+requested.length)+" из "+parts.length+"…";
        const prompt="Верни только JSON без markdown. Браузер сам рендерит видео. Формат {scenes:[...],continuity:\"короткая заметка для следующей сцены\"}. "+
          "Видеопроект: кадр "+options.format+", стиль "+(options.style||"подбери")+", техника "+mode+", всего "+seconds+" секунд. "+
          "Сейчас сцены "+(start+1)+"–"+(start+requested.length)+" из "+parts.length+", длительности ровно "+requested.join(", ")+" сек. "+
          "Сохраняй персонажей, предметы, пропорции, цвет, траектории; меняй ракурсы/планы, развивай историю. "+(continuity?"Предыдущие планы: "+continuity+". ":"")+
          "2D: scene.background HEX, backgroundGradient опционально 2-5 цветов, layers 8–24 выразительных объектов. type circle(r), rect(w,h,radius), ellipse(rx,ry), polygon(points), path(path,viewBox,w,h), line(x1,y1,x2,y2), text(text,fontSize). Нормализованные x,y,w,h; color HEX; fromX/toX, fromY/toY, fromScale/toScale, fromRotation/toRotation, fromOpacity/toOpacity, easing smooth. "+
          "3D: scene.objects 8–24 конкретных предметов типа box/sphere/cylinder/cone/torus/plane/tree/rock/mountain; position,scale,rotation/fromRotation/toRotation (радианы), fromPosition/toPosition, color,roughness,metalness; environment skyColor,horizonColor,groundColor,terrain,weather; camera fromPosition/toPosition/fromTarget/toTarget,fov; lights. Не делай пустой фон с одним шаром. "+
          (options.captions?"Каждая сцена должна иметь caption: краткая содержательная фраза до 90 символов на языке идеи; не описывай код. ":"")+
          "Замысел пользователя: "+options.idea.slice(0,2800);
        const plan=await requestSirenaChatApi({requestMessage:prompt,attachmentData:start===0?request.attachmentData:[],history:[],signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])});
        signal.throwIfAborted();
        const parsed=parseSirenaShotPlan(plan.reply,requested,options,mode,width,height);
        planned.push(...parsed.scenes);continuity=parsed.continuity;
      }
      ids=[];
      for(const [i,scene] of planned.entries()){
        signal.throwIfAborted();
        status.textContent="Рендер сцены "+(i+1)+" из "+planned.length+"…";
        ids.push(await execute("video_render",{width,height,fps:24,filename:"segment_"+(i+1)+".mp4",scenes:[scene]}));
      }
    }
    // Each concat call has bounded memory and at most eight local files. Longer
    // projects use a reduction tree; only the full-duration MP4 may be final.
    let round=0;
    while(ids.length>1){
      signal.throwIfAborted();
      const next=[];
      for(let i=0;i<ids.length;i+=8){
        const group=ids.slice(i,i+8);
        if(group.length===1){next.push(group[0]);continue;}
        status.textContent="Сборка MP4…";
        next.push(await execute("ffmpeg_process",{operation:"concat",inputs:group,quality:"high",output:ids.length<=8?"sirena.mp4":"join_"+round+"_"+i+".mp4"}));
      }
      ids=next;round++;
    }
  }
  async function execute(name,args){
    signal.throwIfAborted();
    const toolSignal=AbortSignal.any([signal,AbortSignal.timeout(240000)]),ui=job.ui;
    let id,reason;
    await handleMultiAiToolRequest({type:"tool_request",name,arguments:args,agent:"sirena-local"},{
      ...ui,payload:{},gateId:"animations",videoJob:job,signal:toolSignal,
      isActive:()=>!toolSignal.aborted&&output.isConnected,
      sendToolResult:(_,success,raw,error)=>{
        if(success)id=JSON.parse(raw).file_id;
        else reason=error||"Ошибка обработки MP4.";
      }
    });
    toolSignal.throwIfAborted();
    if(!id)throw Error(reason||"Ошибка обработки MP4.");
    return id;
  }
  return job;
}
