"use strict";

// Read only the MP4 box headers needed to establish that a real audio track
// exists (a video player's loadedmetadata alone cannot prove this).
async function inspectSirenaMp4Tracks(blob,signal,{timing=false}={}){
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
    const mediaBoxes=await boxes(mdia.start,mdia.end);
    const hdlr=mediaBoxes.find(box=>box.type==="hdlr");
    if(!hdlr||hdlr.end-hdlr.start<12)continue;
    const kind=String.fromCharCode(...await read(hdlr.start+8,4));
    if(kind==="vide"){
      tracks.video=true;
      if(timing){
        const headerBox=mediaBoxes.find(box=>box.type==="mdhd"),minf=mediaBoxes.find(box=>box.type==="minf");
        const tbl=minf&&(await boxes(minf.start,minf.end)).find(box=>box.type==="stbl");
        const stts=tbl&&(await boxes(tbl.start,tbl.end)).find(box=>box.type==="stts");
        if(headerBox&&stts&&stts.end-stts.start>=8){
          const head=await read(headerBox.start,Math.min(24,headerBox.end-headerBox.start));
          const scaleOffset=head[0]===1?20:head[0]===0?12:-1;
          const scale=scaleOffset>=0&&head.length>=scaleOffset+4?new DataView(head.buffer,head.byteOffset,head.byteLength).getUint32(scaleOffset):0;
          const sttsHead=await read(stts.start,8),entries=new DataView(sttsHead.buffer,sttsHead.byteOffset,sttsHead.byteLength).getUint32(4);
          if(scale>0&&entries>0&&entries<=4096&&stts.end-stts.start>=8+entries*8){
            const values=await read(stts.start+8,entries*8),view=new DataView(values.buffer,values.byteOffset,values.byteLength);let samples=0,ticks=0;
            for(let i=0;i<entries;i++){const count=view.getUint32(i*8),delta=view.getUint32(i*8+4);samples+=count;ticks+=count*delta;}
            if(samples>0&&ticks>0&&Number.isSafeInteger(samples)&&Number.isSafeInteger(ticks))tracks.videoTiming={samples,fps:samples*scale/ticks};
          }
        }
      }
    }
    if(kind==="soun")tracks.audio=true;
  }
  return tracks;
}

// Verify the actual container, decoded media and requested duration, never the
// agent's file name or claims alone. Optional format and audio expectations are
// used when the render reports reliable geometry / a narration source.
async function checkSirenaFinalVideo(blob,seconds,signal,{audio=false,format=null,quality=null,onDuration=null}={}){
  if(blob?.type!=="video/mp4"||blob.size<32)return false;
  const header=new Uint8Array(await blob.slice(4,8).arrayBuffer());
  if(String.fromCharCode(...header)!=="ftyp")return false;
  if(audio||quality){
    const tracks=await inspectSirenaMp4Tracks(blob,signal,{timing:!!quality});
    if(audio&&!tracks.audio)return false;
    if(quality&&(!tracks.videoTiming||Math.abs(tracks.videoTiming.fps-quality.fps)>.15||Math.abs(tracks.videoTiming.samples-Math.round(seconds*quality.fps))>1))return false;
  }
  signal?.throwIfAborted();
  const url=URL.createObjectURL(blob),video=document.createElement("video");
  try{
    return await new Promise(resolve=>{
      let done=false;
      const timer=setTimeout(()=>finish(false),12000),cancel=()=>finish(false);
      function finish(valid){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener("abort",cancel);if(valid&&typeof onDuration==="function"&&Number.isFinite(video.duration))onDuration(video.duration);resolve(valid);}
      signal?.addEventListener("abort",cancel,{once:true});
      if(signal?.aborted){cancel();return;}
      video.onerror=cancel;
      video.onloadeddata=()=>{
        const d=video.duration;
        const matches=seconds?Math.abs(d-seconds)<=.15:d>=120&&d<=180;
        if(!matches||!video.videoWidth||!video.videoHeight)return finish(false);
        if(quality&&(video.videoWidth!==quality.width||video.videoHeight!==quality.height))return finish(false);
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
function sirenaMotionDesignStyle(options){
 const name=String(options?.style||"").trim();
 const canonical=typeof sirenaContentCanonicalStyle==="function"?sirenaContentCanonicalStyle(name)||name:name;
 return canonical==="Kinetic Typography"?"kinetic":canonical==="SaaS / Keynote Motion"||name==="Logo Reveals"?"keynote":canonical==="App Promos"?"app":null;
}
function sirenaMotionDesignPrompt(style){
 const base="MOTION DESIGN: 2D layers, no character rig required. Every text has exact text, x/y anchor, w/h fraction box, fontSize as .02–.23 fraction of short edge, fontWeight 400–900, textAlign left/center/right, color HEX. x is text anchor for left/right, center otherwise; y is midpoint. Leave 8% outer safe area. Use staggered keys [{t:0,opacity:0,y:.60},{t:.15,opacity:1,y:.55},{t:1,opacity:1,y:.55}] with easing smooth for entrance and hold. Time t is scene fraction, start/end constrain layer visibility. Text must remain readable; do not invent features or statistics. ";
 const byStyle={
  kinetic:"Typography editorial: 1–3 meaningful words or short phrases per beat, 2–3 sizes, strong contrast, generous whitespace, purposeful emphasis with color/scale. Animate the exact wording in sequential beats; no generic chart, phone mockup or mascot. Hold each reading beat after reveal; use explicit keys, not continuous floating.",
  keynote:"One product task: title, structured UI panel with labelled rows/controls, pointer as original path/circle, actual before→action→after state. 1 main panel, one accent, restrained secondary labels. A logo request may use just original/supplied mark and purposeful reveal; don't add fabricated UI.",
  app:"Show a purposeful mobile app screen, not a blank phone rectangle. Screen hierarchy: short heading, 2–4 readable controls/content items, one demonstrated action via pointer/ripple or changed element, final state visibly different. Use consistent screen bounds, padding and colors. If user supplied specific copy preserve it; no fake store ratings."
 };
 return byStyle[style]?base+byStyle[style]:"";
}
function sirenaKineticCompactPrompt(options){
 const still=sirenaKineticStaticIntent(options.idea);
 return 'KINETIC TYPOGRAPHY compact schema: {"scenes":[{"layers":[{"type":"motionDesign","v":1,"phrases":["FIRST PHRASE","NEXT PHRASE"],"palette":["#14252d","#f8faf9","#c8ef69"],"align":"left","layout":"poster","motion":"rise","accent":[1]}]}],"continuity":"palette / next beat"}. Replace sample phrases with the actual requested words verbatim (case, punctuation, order); choose 1–4 phrases of up to 96 chars each (220 total). Pick 3 readable contrasting HEX colors [background,text,emphasis], alignment left/center/right, layout stack/poster/replace, motion rise/slide/pop, accent indexes 0-based. '+(still?'User wants static: use motion none and layout stack/poster, no animation. ':'One readable beat at a time, decisive reveal and final hold. Do not use motion none. ')+'One motionDesign layer only; no invented copy, extra labels, primitive layers, assets, links, code or markdown. Keep continuation short (max 60 chars); target ≤300 output tokens.';
}
// Restrict compact UI planning to one explicitly described simple interaction.
function sirenaInterfaceCompactEligible(options,seconds,request={}){
 const style=sirenaMotionDesignStyle(options),idea=String(options.idea||""),name=String(options.style||"");
 const plain=idea.replace(/"[^"\r\n]*"|“[^”\r\n]*”|«[^»\r\n]*»/gu,"");
 return ["app","keynote"].includes(style)&&name!=="Logo Reveals"&&seconds>=3&&seconds<=5&&idea.length<=450&&
  /(?:\bapp\b|\binterface\b|\bUI\b|\bscreen\b|\bdashboard\b|приложени|интерфейс|экран|панель)/i.test(plain)&&
  /(?:\btap\b|\bclick\b|\bselect\b|\bchoose\b|\bcomplete\b|\btoggle\b|нажм|нажат|выб[еир]|переключ|отмет)/i.test(plain)&&
  !/(?:logo|логотип|\bchart\b|график|\bvideo\b|видео|\bphoto\b|фото|\bimage\b|изображен|\bmap\b|карт[ауеы]|\bmultiple\b|несколько|\bsecond screen\b|второй экран|\bthen tap\b|затем нажм|\bscroll\b|прокрут|\bdrag\b|перетащ|\bcomplex\b|сложн|\b3d\b|3д)/i.test(plain)&&
  !sirenaKineticStaticIntent(idea)&&!options.references?.length&&!request.attachmentData?.length&&!request.largeAttachmentRefs?.length&&!options.videoReferenceFrames;
}
function sirenaInterfaceCompactPrompt(style){
 return 'One simple '+(style==="app"?"mobile app phone screen":"desktop product UI card")+' interaction. Compact JSON {"scenes":[{"layers":[{"type":"interfaceDesign","v":1,"title":"actual heading","rows":["actual option","actual action"],"select":1,"result":"actual updated state","palette":["#14252d","#f8faf9","#14252d","#00634f"],"layout":"'+(style==="app"?"phone":"panel")+'","motion":"tap"}]}],"continuity":"short beat"}. Model chooses all exact copy, 2–3 rows (max 42 chars each), title max 60, zero-based action index, visibly changed result max 42, palette HEX [background,surface,ink,accent] contrasting on surface, layout '+(style==="app"?"phone":"panel or split")+', tap or reveal. Preserve every quoted phrase verbatim, no invented product claims, stats, ratings, images, links, code or additional layers. If this does not fit the complete requested scene, use ordinary 2D data layers instead (text/rect/path/circle with normalized x,y,w,h,hex color, keys). No markdown. Target ≤350 output tokens.';
}
function checkSirenaMotionDesignScene(scene,options,width,height){
 const style=sirenaMotionDesignStyle(options);if(!style)return;
 const texts=prepareSirenaMotionDesignText(scene,width,height);
 const logo=style==="keynote"&&/логотип|логотипа|\blogo\b|значок|\bmark\b/i.test(String(options.idea||""));
 if(!texts&&!logo)throw Error("SIRENA_MOTION_LAYOUT: отсутствует читаемый текст; нужен смысловой блок или содержимое интерфейса.");
 let geometry=0,moving=false;
 const times=[.02,.12,.24,.39,.57,.76,.94];
 const visit=(node,local=false)=>{
  if(!["text","rig"].includes(node.type))geometry++;
  const poses=times.map(t=>sirenaRigPose(node,t,t*scene.duration,local));
  const first=poses[0];
  if(poses.some(p=>(!p)!==(!first)||p&&first&&(Math.abs(p.opacity-first.opacity)>.08||Math.abs(p.x-first.x)>.007||Math.abs(p.y-first.y)>.007||Math.abs(p.scale-first.scale)>.025||Math.abs(p.rotation-first.rotation)>2)))moving=true;
  for(const child of node.layers||[])visit(child,true);
  // A logo may animate named groups inside a sanitized SVG while its outer
  // layer stays still. Count those local tracks as real motion, not geometry.
  for(const track of node.tracks||[]){
   const p=times.map(t=>sirenaRigPose(track,t,t*scene.duration,true)),a=p[0];
   if(p.some(b=>(!b)!==(!a)||b&&a&&(Math.abs(b.opacity-a.opacity)>.08||Math.abs(b.x-a.x)>.007||Math.abs(b.y-a.y)>.007||Math.abs(b.scale-a.scale)>.025||Math.abs(b.rotation-a.rotation)>2)))moving=true;
  }
 };
 for(const node of scene.layers||[])visit(node);
 if((style==="app"||style==="keynote"&&!logo)&&geometry<3)throw Error("SIRENA_MOTION_LAYOUT: интерфейс пуст. Нужны осмысленные компоненты экрана, действие и новый результат.");
 const still=/без движения|неподвижн|статическ|\bstatic\b|\bstill\b|no motion/i.test(String(options.idea||""));
 if(!moving&&!still&&scene.duration>=2)throw Error("SIRENA_MOTION_LAYOUT: сцена полностью статична. Добавь последовательное изменение положения/прозрачности/масштаба или состояния интерфейса.");
}

function sirenaContentMode(options){
  const style=String(options.style||""),idea=String(options.idea||"");
  if(sirenaMotionDesignStyle(options))return "2d";
  if(/2D Meets 3D|^Ricks Clips Style$/i.test(style))return "mixed";
  if(/3d|3д|3D|Blender|Roblox|Cinematic Blocks|Miniatures/i.test(style))return "3d";
  if(/2d|2д|Cartoon|Vector|Cutout|Hand.drawn|Stick Figures|Motion|Typography|Logo/i.test(style))return "2d";
  if(/\b3d\b|3д|тр[её]хмер|объ[её]мн|пространств/i.test(idea))return "3d";
  if(/^Toon Stories$/i.test(style))return "2d";
  if(/\b2d\b|2д|двумер|мультфильм|рисован|motion design/i.test(idea))return "2d";
  return "auto";
}
// Adapters for harmless, common provider schema variants. Do not execute
// code or accept arbitrary data; every adapted layer still passes validation.
function adaptSirenaPlannedLayer(layer,width,height){
  if(!layer||typeof layer!=="object")return layer;
  const clean={...layer};
  if(clean.type==="shape"&&["circle","ellipse","rect","line","polygon","path","text"].includes(clean.shape))clean.type=clean.shape;
  if(["circle","ellipse"].includes(layer.type)){
    if(clean.x===undefined&&clean.cx!==undefined)clean.x=clean.cx;
    if(clean.y===undefined&&clean.cy!==undefined)clean.y=clean.cy;
  }
  const motionKeys=["fromX","toX","fromY","toY","fromScale","toScale","fromRotation","toRotation","fromOpacity","toOpacity","easing","start","end"];
  for(const nested of [layer.animation,layer.motion])if(nested&&typeof nested==="object"&&!Array.isArray(nested)){
    for(const key of motionKeys)if(clean[key]===undefined&&nested[key]!==undefined)clean[key]=nested[key];
  }
  delete clean.animation;delete clean.motion;
  function anchorAbsolutePoints(points){
    const xs=points.map(point=>point[0]),ys=points.map(point=>point[1]);
    const left=Math.min(...xs),top=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-top;
    if(w<=0||h<=0)return null;
    const x=left+w/2,y=top+h/2;
    // Treat the scene coordinates as the first-frame shape; preserve the
    // supplied motion delta rather than applying the absolute offset twice.
    for(const [axis,center] of [["X",x],["Y",y]]){
      const base=clean["from"+axis]??clean[axis.toLowerCase()];
      const last=clean["to"+axis];
      clean[axis.toLowerCase()]=center;
      if(base!==undefined&&last!==undefined&&Number.isFinite(Number(base))&&Number.isFinite(Number(last))){
        clean["from"+axis]=center;clean["to"+axis]=center+Number(last)-Number(base);
      }else{delete clean["from"+axis];delete clean["to"+axis];}
    }
    clean.w=w;clean.h=h;
    return {left,top,w,h};
  }
  if(clean.type==="polygon"&&typeof clean.points==="string"&&clean.points.length<=6000){
    // Accept SVG-style point pairs ("0.3,0.6 0.4,0.5 ..."), no expressions.
    const pairs=clean.points.trim().split(/\s+/);
    const points=pairs.map(pair=>pair.split(",").map(value=>/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?Number(value):NaN));
    if(points.length>=3&&points.length<=256&&points.every(point=>point.length===2&&point.every(Number.isFinite))){
      clean.points=points;
      // An SVG point string with no explicit geometry is usually expressed
      // in whole-frame normalized coordinates; convert to the renderer's local box.
      if(layer.w===undefined&&layer.h===undefined&&layer.x===undefined&&layer.y===undefined&&points.every(point=>point.every(value=>value>=0&&value<=1))){
        const bounds=anchorAbsolutePoints(points);
        if(bounds)clean.points=points.map(([x,y])=>[(x-bounds.left)/bounds.w,(y-bounds.top)/bounds.h]);
      }
    }
  }
  if(clean.type==="path"&&typeof clean.path==="string"&&clean.path.length<=12000&&
     layer.x===undefined&&layer.y===undefined&&/^\s*0[ ,]+0[ ,]+100[ ,]+100\s*$/.test(String(layer.viewBox||""))&&
     /^[MLZ0-9+.,\s-]+$/.test(clean.path)){
    // Reconcile the exact simple normalized absolute M/L/Z path variant
    // observed from the free provider; avoid guessing arbitrary SVG curves.
    const numbers=(clean.path.match(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)/g)||[]).map(Number);
    if(numbers.length>=6&&numbers.length%2===0&&numbers.every(n=>n>=0&&n<=1)){
      const points=[];for(let i=0;i<numbers.length;i+=2)points.push([numbers[i],numbers[i+1]]);
      const b=anchorAbsolutePoints(points);
      if(b)clean.viewBox=[b.left,b.top,b.w,b.h].join(" ");
    }
  }
  if(clean.type==="text"&&Number(clean.fontSize)>0&&Number(clean.fontSize)<=1)clean.fontSize=Math.round(Number(clean.fontSize)*Math.min(width,height));
  return clean;
}
// Some planners return a group of ordinary 2D shapes, with movement
// targeted by child name. Expand only this bounded declarative variant.
function adaptSirenaPlannedLayers(layers,width,height,depth=0){
  if(depth>2||layers.length>80)throw Error("Слишком сложная группа 2D-слоёв.");
  const flat=[];
  for(const layer of layers){
    if(layer?.type!=="group"){flat.push(adaptSirenaPlannedLayer(layer,width,height));continue;}
    if(!Array.isArray(layer.layers)||!layer.layers.length||layer.layers.length>48)throw Error("Некорректная группа 2D-слоёв.");
    const tracks=Array.isArray(layer.animation)?layer.animation:[];
    if(tracks.length>80)throw Error("Слишком много дорожек движения группы.");
    const key=String(layer.id??layer.name??"");
    const groupTrack=tracks.find(track=>key&&String(track?.target??"")===key);
    if(groupTrack&&["fromRotation","toRotation","fromScale","toScale","fromOpacity","toOpacity"].some(field=>groupTrack[field]!==undefined))throw Error("Группа поддерживает только перенос; задавай поворот и масштаб каждого слоя.");
    if(["x","y","rotation","scale","fromX","toX","fromY","toY"].some(field=>layer[field]!==undefined))throw Error("Используй координаты и движение отдельных фигур, а не трансформацию группы.");
    const children=layer.layers.map(child=>{
      if(!child||typeof child!=="object")return child;
      const motion=tracks.find(track=>String(track?.target??"")===String(child.id??child.name??"")&&Boolean(child.id??child.name));
      const clean=adaptSirenaPlannedLayer({...child,animation:motion?{...motion,...(child.animation&&typeof child.animation==="object"?child.animation:{})}:child.animation},width,height);
      if(groupTrack){
        for(const axis of ["X","Y"]){
          const from=Number(groupTrack["from"+axis]),to=Number(groupTrack["to"+axis]);
          if(Number.isFinite(from)&&Number.isFinite(to)){
            const start=Number(clean["from"+axis]??clean[axis.toLowerCase()]??.5);
            const end=Number(clean["to"+axis]??clean[axis.toLowerCase()]??.5);
            clean["from"+axis]=start;clean["to"+axis]=end+to-from;
          }
        }
      }
      return clean;
    });
    flat.push(...adaptSirenaPlannedLayers(children,width,height,depth+1));
    if(flat.length>80)throw Error("Слишком много слоёв после раскрытия группы.");
  }
  return flat;
}
// Require the authored block rig only for explicitly human/avatar-led Roblox
// stories, not a vehicle/animal scene or other 3D styles. Unknown subjects keep
// the legacy planner; we do not silently replace them with a human.
function sirenaBlockActorEligible(options){
  const style=String(options.style||""),idea=String(options.idea||"");
  const explicit=/аватар|игрок|человек|мальчик|девочк|сотрудник|школьник|прохож|avatar|player|person|boy|girl|worker|student/i.test(idea);
  const generic=/персонаж|геро[йяиюев]|character|hero/i.test(idea);
  const nonHuman=/(?:^|[^а-яё])кот(?:ы|а|у|ом|е|ик[а-я]*|ён[а-я]*)?(?:$|[^а-яё])|кошк|собак|животн|пеликан|птиц|робот|машин[ауеы]|dog|cat|bird|animal|robot|vehicle/i.test(idea);
  return /^(?:Roblox Story Shorts|Roblox Crush Animation)$/i.test(style)&&(explicit||(generic&&!nonHuman))&&
    !/без персонаж|no characters?|without characters?/i.test(idea);
}
function resolveSirenaBlockCast(objects,registry,elapsed,required){
  const next=new Map(registry),seen=new Set();
  const cast=objects.map(item=>{
    if(item?.type!=="character")return item;
    const old=next.get(item.actorId);
    const merged={...item,phase:elapsed};
    // A later shot may refer to actorId only; it inherits the exact authored
    // appearance and height, and starts at the previously planned endpoint.
    if(old){
      if(item.appearance!==undefined&&(!item.appearance||typeof item.appearance!=="object"||Array.isArray(item.appearance)))throw Error("Некорректная внешность персонажа.");
      merged.appearance={...old.appearance,...(item.appearance||{})};
      merged.height=item.height??old.height;
      merged.position=item.position??item.fromPosition??old.toPosition;
    }
    const a=normalizeSirenaBlockActor(merged);
    if(seen.has(a.actorId))throw Error("Повторяющийся actorId в сцене.");
    if(old&&sirenaBlockActorIdentity(a)!==sirenaBlockActorIdentity(old))throw Error("Сохрани внешность 3D-персонажа "+a.actorId+"; используй actorId без новой палитры.");
    if(!old&&next.size>=6)throw Error("До шести персонажей в одном видеопроекте.");
    seen.add(a.actorId);next.set(a.actorId,a);return a;
  });
  if(required&&!seen.size)throw Error("Для Roblox-истории с героем нужен цельный type:character, а не отдельные кубы/сферы.");
  if(required&&registry.size&&![...seen].some(id=>registry.has(id)))throw Error("Продолжи существующего героя через actorId; не создавай новый облик.");
  return {objects:cast,registry:next};
}
function sirenaBlockCastPrompt(registry){
  if(!registry.size)return "";
  return "Готовые 3D actorId и последняя позиция: "+Array.from(registry,([id,a])=>id+" "+JSON.stringify(a.toPosition)).join("; ")+". Повторяй actorId, опусти appearance/height, не меняй облик. ";
}
function sirenaMouseSubject(idea){
  const text=String(idea||"");
  return /(?:мыш[ьикуеа]|мышк|mouse)/i.test(text)&&/компьютер|беспровод|оптич|колес|клик|датчик|перифер|computer|wireless|optical|scroll|click|sensor/i.test(text);
}
// Optional compact family for explicit abstract geometry, never a repair by
// substituting a generic sculpture for a requested product, person or story.
function sirenaSculptureEligible(options){
  if(String(options?.style||"")!=="3D Render Animation"||options.videoReferenceFrames||options.references?.length||options.sculptureTextOnly===false)return false;
  const idea=String(options.idea||"");
  const abstract=/абстракт|геометрическ|кинетическ|скульптур|переплет[её]н|спирал|орнамент|abstract|geometric|kinetic|sculptur|interlock|spiral|pattern|\bhelix\b|\bribbons?\b/i.test(idea);
  const specific=/человек|персонаж|геро[йя]|животн|кошк|птиц|машин|автомобил|телефон|смартфон|мыш[ьи]|наушник|бутыл|товар|бренд|логотип|реклам|сюжет|истори[яю]|лес|город|океан|вод[ау]|жидкост|разрез|механизм|мыло|пес[оа]к|брос[оа]|person|character|animal|cat\b|bird\b|car\b|vehicle|phone|mouse|headphones|bottle|product|brand|logo|advert|story|forest|city|ocean|water|liquid|fluid|mechanism|cutaway|\bsoap\b|\bsand\b/i.test(idea);
  return abstract&&!specific;
}
function sirenaSculptureSchemaPrompt(){
  return "Для абстрактной геометрии доступен один type:sculpture, form orbit (вложенные волнистые ленты)/stack (слои)/helix (объёмные спирали), count 2–4, lobes 2–5, width .25–1, wave/twist 0–1, palette [1–4 HEX], materials [ceramic/enamel/metal/matte] (1–4), trim boolean, core pearl/none (pearl только orbit), pedestal disc/none, motion counter/spin/pulse (качание), cycles 1–2, phase 0–1, view threeQuarter/front/top. Выбирай параметры/форму по идее, НЕ копируй пример и не подменяй предмет. Один sculpture без других objects, без lights/camera/environment (студия/камера выбираются из её параметров). background HEX по задумке. Только если подходящая абстракция; иначе обычный 3D план.";
}
function buildSirenaCompactSculpturePrompt(idea,format,duration,captions){
  return "Верни ровно один небольшой валидный JSON с двойными кавычками, без Markdown: {scenes:[{background:'#RRGGBB',objects:[{type:'sculpture',form:...,count:...,palette:[...],materials:[...],motion:...,view:...}]}],continuity:'кратко'}. "+sirenaSculptureSchemaPrompt()+" Выбирай разные разумные поля, не заполняй лишнее. Если идея не реализуется этой семьёй, верни только {unsupported:true}; не подменяй. Формат "+format+", "+duration+" сек. "+(captions?"Короткий caption на языке идеи если нужен. ":"")+"Идея: "+idea;
}
// Explicit educational gear-train ideas only. Other machines, products,
 // directions with specified engineering parameters, and assets keep 3D raw.
function sirenaToonContract(options){
 const style=String(options.style||""),seconds=Number.parseInt(String(options.duration||"5"),10),idea=String(options.idea||"").toLowerCase();
 if(style!=="Toon Stories"||seconds<3||seconds>5||options.experimentalProvider||options.references?.length||options.sculptureTextOnly===false||idea.length>240||/["«»“”]/.test(idea))return null;
 const tokens=idea.match(/[a-zа-яё0-9]+/gu)||[],allowed=/^(?:a|an|the|human|person|s|one|is|by|of|at|on|onto|over|to|from|and|react(?:s|ing)?|surpris(?:e|es|ed|ing)|startl(?:e|es|ed)|unexpected(?:ly)?|funny|short|simple|comedic|scene|animation|animated|show|ball|bounc(?:e|es|ing)|hat|fall(?:s|ing)?|land(?:s|ing)?|head|3d|3д|человек(?:а|у)?|один|мяч(?:а|у|ом)?|прыг[а-яё]*|подпрыг[а-яё]*|отскак[а-яё]*|неожидан[а-яё]*|удив[а-яё]*|реагир[а-яё]*|испуг[а-яё]*|шляп[а-яё]*|пада[а-яё]*|упал[а-яё]*|приземл[а-яё]*|голов[а-яё]*|на|у|и|от|по|с|из|коротк[а-яё]*|прост[а-яё]*|смешн[а-яё]*|анимаци[а-яё]*|покаж[а-яё]*|сцен[а-яё]*)$/u;
 if(!tokens.length||tokens.some(t=>!allowed.test(t)))return null;
 const people=tokens.filter(t=>/^(?:human|person|человек(?:а|у)?)$/u.test(t)),ball=tokens.filter(t=>/^(?:ball|мяч(?:а|у|ом)?)$/u.test(t)),hat=tokens.filter(t=>/^(?:hat|шляп[а-яё]*)$/u.test(t));
 const bounces=tokens.some(t=>/^(?:bounc(?:e|es|ing)|прыг[а-яё]*|подпрыг[а-яё]*|отскак[а-яё]*)$/u.test(t)),react=tokens.some(t=>/^(?:react(?:s|ing)?|surpris(?:e|es|ed|ing)|startl(?:e|es|ed)|удив[а-яё]*|реагир[а-яё]*|испуг[а-яё]*)$/u.test(t)),falls=tokens.some(t=>/^(?:fall(?:s|ing)?|land(?:s|ing)?|пада[а-яё]*|упал[а-яё]*|приземл[а-яё]*)$/u.test(t)),head=tokens.some(t=>/^(?:head|голов[а-яё]*)$/u.test(t));
 if(people.length!==1)return null;
 if(ball.length===1&&!hat.length&&bounces&&react&&!falls&&!head)return {event:"ballBounce"};
 if(hat.length===1&&!ball.length&&falls&&head&&!bounces)return {event:"hatFall"};
 return null;
}
function sirenaToonCompactPrompt(options,c,duration){
 return 'Return one compact JSON scene: {"scenes":[{"objects":[{"type":"toonBeat","actorId":"hero","event":"'+c.event+'","side":"left","view":"full","appearance":{"skin":"#dba47d","shirt":"#d27b51","pants":"#354b63","hair":"#534036","accent":"#d7c490","outfit":"hoodie"},"propColor":"#e7ad42","stage":["#b9d7db","#94abb1"]}]}],"continuity":"short"}. One original 3D cartoon person, preserve exact requested event. Model chooses all HEX colors, outfit hoodie/workwear/casual, side left/right, full/wide camera. One harmless prop, local animation handles anticipation, action, response and final hold. No extra objects, code, links, copied character or dialogue. Frame '+options.format+', '+duration+'s. '+(options.captions?'Optional short caption in the user language. ':'')+'Idea: '+options.idea;
}
function sirenaHybridContract(options){
 const style=String(options.style||""),seconds=Number.parseInt(String(options.duration||"5"),10),idea=String(options.idea||"").toLowerCase();
 if(style!=="Ricks Clips Style"||seconds<3||seconds>5||options.experimentalProvider||options.references?.length||options.sculptureTextOnly===false||idea.length>240||/["«»“”]/.test(idea))return null;
 const tokens=idea.match(/[a-zа-яё0-9]+/gu)||[],allowed=/^(?:a|an|the|human|person|walk(?:s|ing)?|wave(?:s|ing)?|in|on|through|along|at|a|park|street|sidewalk|hand|with|one|simple|short|animation|animated|scene|show|of|человек(?:а)?|один|ид[её]т|гуля(?:ет|ющий)|шага(?:ет|ющий)|маш(?:ет|ущий)|руко[йю]|в|по|на|парк(?:е|у)?|улиц(?:е|у|а)|коротк[а-яё]*|прост[а-яё]*|анимаци[а-яё]*|покаж[а-яё]*|сцен[а-яё]*)$/u;
 if(!tokens.length||tokens.some(t=>!allowed.test(t)))return null;
 const people=tokens.filter(t=>/^(?:person|human|человек(?:а)?)$/u.test(t)),walk=tokens.some(t=>/^(?:walk(?:s|ing)?|ид[её]т|гуля(?:ет|ющий)|шага(?:ет|ющий))$/u.test(t)),wave=tokens.some(t=>/^(?:wave(?:s|ing)?|маш(?:ет|ущий))$/u.test(t)),
 park=tokens.some(t=>/^(?:park|парк(?:е|у)?)$/u.test(t)),street=tokens.some(t=>/^(?:street|sidewalk|улиц(?:е|у|а))$/u.test(t));
 return people.length===1&&walk!==wave&&park!==street?{motion:walk?"walk":"wave",place:park?"park":"street"}:null;
}
function sirenaHybridCompactPrompt(options,c,duration){
 return 'Return one compact JSON scene: {"scenes":[{"objects":[{"type":"hybridActor","actorId":"person","place":"'+c.place+'","motion":"'+c.motion+'","direction":"right","view":"full","outfit":"coat","palette":["#dba47d","#493629","#bd7049","#354d64"],"world":["#b8ddf2","#91ae77","#60936c"]}]}],"continuity":"short"} . Exactly requested '+c.place+' and '+c.motion+'. Choose original character colors [skin,hair,top,pants], world colors [sky,ground,accent], direction left/right, full/wide view, coat/hoodie. Local renderer makes a flat illustrated character on a real 3D ground with depth; no external asset, generated code, extra character or geometry. Frame '+options.format+', '+duration+'s. '+(options.captions?'Optional short caption in the user language. ':'')+'Idea: '+options.idea;
}
function sirenaGearMechanismEligible(options){
 const idea=String(options.idea||""),seconds=Number.parseInt(String(options.duration||"5"),10);
 const words=idea.toLowerCase().match(/[a-zа-яё0-9]+/gu)||[];
 const simple=words.length>0&&words.every(w=>/^(?:a|an|the|of|in|on|to|and|with|for|how|why|do|does|two|three|2|3|simple|basic|educational|schematic|diagram|mechanical|illustration|animation|short|show(?:s|ing)?|explain(?:s|ing)?|demonstrat(?:e|es|ion|ing)|principle|work(?:s|ing)?|gear(?:s)?|spur|train|mesh(?:es|ing)?|turn(?:s|ing)?|rotat(?:e|es|ion|ing)|motion|speed|direction(?:s)?|transmi(?:t|ts|ssion)|different|opposite|sizes?|small|large|big|как|почему|это|и|в|на|для|из|две|двух|три|тр[её]х|прост[а-яё]*|учебн[а-яё]*|наглядн[а-яё]*|схем[а-яё]*|анимаци[а-яё]*|коротк[а-яё]*|покаж[а-яё]*|показ[а-яё]*|объясн[а-яё]*|принцип[а-яё]*|работ[а-яё]*|шестер[её]н[а-яё]*|зубчат[а-яё]*|передач[а-яё]*|зацеплен[а-яё]*|вращ[а-яё]*|движен[а-яё]*|скорост[а-яё]*|направлен[а-яё]*|разн[а-яё]*|противоположн[а-яё]*|размер[а-яё]*|маленьк[а-яё]*|больш[а-яё]*)$/u.test(w));
 return simple&&!options.experimentalProvider&&/^3D Explainer$/i.test(String(options.style||""))&&seconds>=3&&seconds<=5&&idea.length<=320&&!options.references?.length&&options.sculptureTextOnly!==false&&
 /(?:\bgear train\b|\b(?:two|three|2|3) (?:spur )?gears\b|шестер[её]н|зубчат[а-яё]* передач)/i.test(idea)&&
 /(?:\b(?:how|explain|show|demonstrat|principle|mesh|turn|rotate)\w*\b|как|работ|принцип|объясн|покаж|вращен)/i.test(idea)&&
 !/(?:["«»“”]|\b(?:weapon|gun|rifle|missile|military|engine|car|vehicle|motorcycle|clock|watch|robot|pump|pulley|industrial|CAD|engineering|precise|exact|torque|stress|load|materials|drawing|blueprint|design|manufactur|module|inch|mm|rpm|gearbox|ratio|ratioed)\w*\b|оруж|пушк|ракет|двигател|автомобил|мотор|час[ыо]|робот|насос|шкив|точн|чертеж|чертёж|рассчит|крутящ|нагруз|прочност|изготов|модул|миллимет|об\/мин|редуктор|передаточн|\d\s*[:/]\s*\d|\d+\s*(?:teeth|зуб))/i.test(idea);
}
function sirenaGearCompactPrompt(options,format,duration){
 return 'Return compact JSON only: {"scenes":[{"objects":[{"type":"mechanism","family":"gearTrain","mechanismId":"gears","teeth":[12,20],"palette":["#d6a653","#398ca3","#314553"],"drive":"cw","speed":0.4,"view":"oblique","labels":"en"}]}],"continuity":"short"}. Educational schematic only, not engineering or specific real machine. Model chooses 2 or 3 gears with tooth counts from 12,16,20,24; respect requested number, contrasting HEX [input,other gears,support], drive cw/ccw, visual turns/sec .25–.65, front/oblique, ru/en/none labels. Engine handles pitch relation, alternating speed and camera. No extra objects or code. Frame '+format+', '+duration+'s. '+(options.captions?'If needed a short scene caption explaining the actual principle. ':'')+'Idea: '+options.idea;
}
function sirenaMouseMechanismEligible(options){
  return /^(?:3D Explainer|Ultra-realistic 3D Explainer|3D Cutaway)$/i.test(String(options.style||""))&&sirenaMouseSubject(options.idea);
}
function sirenaMouseNeedsDemo(options){
  return sirenaMouseMechanismEligible(options)&&/как работает|как устроен|устройство|разбор|принцип|объясн|explain|how.*works|inside/i.test(String(options.idea||""));
}
function sirenaMouseHasDemo(scenes){
  return scenes.some(scene=>(scene.objects||[]).some(o=>o.type==="mechanism"&&(["scroll","click","track"].includes(o.action)||Math.max(o.fromExplode,o.toExplode)>=.62)));
}
function resolveSirenaMechanismCast(objects,registry,duration,required,idea){
  const next=new Map(registry),seen=new Set();
  const clean=objects.map(item=>{
    if(item?.type!=="mechanism")return item;
    if(item.family==="waterPump"){
      if(objects.length!==1||registry.size||!sirenaWaterPumpIntent({style:"3D Explainer",idea,duration}))throw Error("SIRENA_PUMP: только одна учебная водяная схема.");
      const spec=normalizeSirenaMechanism(item);seen.add(spec.mechanismId);next.set(spec.mechanismId,{spec,duration});return spec;
    }
    if(item.family==="gearTrain"){
      if(!sirenaGearMechanismEligible({style:"3D Explainer",idea})||objects.length!==1||registry.size)throw Error("Учебная зубчатая передача — только одна соответствующая сцена.");
      const spec=normalizeSirenaMechanism(item);seen.add(spec.mechanismId);next.set(spec.mechanismId,{spec,duration});return spec;
    }
    if(idea&&!sirenaMouseSubject(idea))throw Error("opticalMouse подходит только для компьютерной/оптической мыши.");
    const old=next.get(item.mechanismId),merged={...item,phase:old?Math.min(180,old.spec.phase+(old.spec.action==="scroll"?old.duration:0)):0};
    if(old){
      if(item.palette!==undefined&&(!item.palette||typeof item.palette!=="object"||Array.isArray(item.palette)))throw Error("Некорректная палитра механизма.");
      merged.family=item.family??old.spec.family;merged.palette={...old.spec.palette,...(item.palette||{})};merged.size=item.size??old.spec.size;
      merged.position=item.position??old.spec.position;merged.rotation=item.rotation??old.spec.rotation;
      merged.fromExplode=item.fromExplode??old.spec.toExplode;
      if(Math.abs(merged.fromExplode-old.spec.toExplode)>.0001)throw Error("Продолжи механизм с прежнего состояния fromExplode или опусти его.");
    }
    const spec=normalizeSirenaMechanism(merged);
    if(seen.has(spec.mechanismId))throw Error("Повтор mechanismId в сцене.");
    if(old&&sirenaMechanismIdentity(spec)!==sirenaMechanismIdentity(old.spec))throw Error("Сохрани механизм и его палитру через mechanismId.");
    if(!old&&next.size>=2)throw Error("До двух уникальных механизмов в проекте.");
    seen.add(spec.mechanismId);next.set(spec.mechanismId,{spec,duration});return spec;
  });
  if(required&&!seen.size)throw Error("Для объяснения компьютерной мыши используй цельную сборку type:mechanism, family:opticalMouse, а не несвязанные примитивы.");
  if(required&&registry.size&&![...seen].some(id=>registry.has(id)))throw Error("Продолжи существующую сборку через mechanismId.");
  return {objects:clean,registry:next};
}
function sirenaMechanismCastPrompt(registry){
  if(!registry.size)return "";
  return "Текущая сборка: "+Array.from(registry,([id,a])=>id+" explode="+a.spec.toExplode).join("; ")+". Повтори mechanismId, можно опустить palette/size/fromExplode для наследования. ";
}
function sirenaOptionalPlanSpeech(value){
  return typeof value==="string"&&value.length>0&&value.length<=120&&value===value.trim()&&
    /[А-Яа-яЁё]/u.test(value)&&/^[А-Яа-яЁё0-9 ,.!?;:()«»„“”'"…—–-]+$/u.test(value)&&
    !/ {2,}/.test(value)&&value.split(/ +/).length<=16 ? value : "";
}
function parseSirenaShotPlan(reply,parts,options,mode,width,height,registry=new Map(),elapsed=0,threeRegistry=new Map(),mechanismRegistry=new Map()){
  let nextRegistry=new Map(registry),nextThreeRegistry=new Map(threeRegistry),nextMechanismRegistry=new Map(mechanismRegistry);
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
    const marbleIntent=parts.length===1?sirenaMarbleLoopIntent(options,duration):null,marble=has3d?scene.objects.find(o=>o?.type==="marbleLoop"):null;
    if(marbleIntent||marble){
      if(!marbleIntent||!marble||mode!=="3d"||has2d||scene.objects.length!==1||options.artistPass||Object.keys(scene).some(k=>!["objects","duration","continuity"].includes(k))||scene.duration!==undefined&&scene.duration!==duration)throw Error("SIRENA_MARBLE_LOOP: один точный декоративный круг без дополнительных объектов.");
      normalizeSirenaMarbleLoop(marble,marbleIntent);
    }
    const stickProgress=parts.length===1?sirenaStickProgressIntent(options,duration):null,progressLayer=has2d?scene.layers.find(l=>l?.type==="stickProgress"):null;
    if(stickProgress||progressLayer){
      if(!stickProgress||!progressLayer||mode!=="2d"||has3d||scene.layers.length!==1||options.artistPass||Object.keys(scene).some(k=>!["layers","duration","continuity"].includes(k))||scene.duration!==undefined&&scene.duration!==duration)throw Error("SIRENA_STICK_PROGRESS: одна точная сцена двух одинаковых задач без других объектов.");
    }
    const reactionIntent=parts.length===1?sirenaCartoonReactionIntent(options,duration):null,reactionLayer=has2d?scene.layers.find(l=>l?.type==="cartoonReaction"):null;
    if(reactionIntent||reactionLayer){
      if(!reactionIntent||!reactionLayer||mode!=="2d"||has3d||scene.layers.length!==1||options.artistPass||Object.keys(scene).some(k=>!["layers","duration","continuity"].includes(k))||scene.duration!==undefined&&scene.duration!==duration)throw Error("SIRENA_CARTOON_REACTION: одна точная сцена реакции без лишних объектов.");
    }
    const interfaceFlow=parts.length===1?planSirenaInterfaceFlow(options,duration):null,flowLayer=has2d?scene.layers.find(l=>l?.type==="interfaceFlow"):null;
    if(interfaceFlow||flowLayer){
      if(!interfaceFlow||!flowLayer||mode!=="2d"||has3d||scene.layers.length!==1||options.artistPass||Object.keys(scene).some(k=>!["layers","duration","continuity"].includes(k))||scene.duration!==undefined&&scene.duration!==duration)throw Error("SIRENA_INTERFACE_FLOW: один точный интерфейс из двух действий без других слоёв или текста.");
    }
    const handoffContract=parts.length===1&&duration>=4&&duration<=8?sirenaHandoffIntent(options):null,handoff=has3d?scene.objects.find(o=>o?.type==="handoff"):null;
    if(handoff||handoffContract){
      if(!handoff||!handoffContract||mode!=="3d"||scene.objects.length!==1||Object.keys(scene).some(k=>!["objects","duration","continuity"].includes(k))||scene.duration!==undefined&&scene.duration!==duration)throw Error("SIRENA_HANDOFF: строго одна сцена передачи без лишних объектов.");
      const spec=normalizeSirenaHandoff(handoff);
      if(spec.prop!==handoffContract.prop||spec.look!==handoffContract.look||handoffContract.place&&spec.place!==handoffContract.place)throw Error("SIRENA_HANDOFF: сохрани предмет, стиль, место пользователя.");
    }
    const toonContract=parts.length===1&&duration>=3&&duration<=5?sirenaToonContract(options):null,toon=has3d?scene.objects.find(o=>o?.type==="toonBeat"):null;
    if(toon||toonContract){if(!toon||!toonContract||scene.objects.length!==1||has2d||scene.camera||scene.environment||scene.lights||normalizeSirenaToonBeat(toon).event!==toonContract.event)throw Error("SIRENA_TOON_PLAN: сохрани точный комический эпизод без посторонних объектов.");}
    if(options.kineticShot&&(!has2d||has3d||parts.length!==1||scene.layers.length!==1||scene.layers[0]?.type!=="motionDesign"||Object.keys(scene).some(k=>!["layers","continuity","duration"].includes(k))||scene.duration!==undefined&&scene.duration!==duration))throw Error("SIRENA_KINETIC_SEQUENCE: одна точная motionDesign сцена без дополнительного текста или объектов.");
    const safeScene={...scene,duration,captions:[]},hybridContract=parts.length===1&&duration>=3&&duration<=5?sirenaHybridContract(options):null;
    const hybrid=has3d?scene.objects.find(o=>o?.type==="hybridActor"):null;
    if(hybrid||hybridContract){
      if(!hybrid||!hybridContract||scene.objects.length!==1||has2d||scene.camera||scene.environment||scene.lights)throw Error("SIRENA_HYBRID_PLAN: один подходящий бумажный персонаж без подмены сюжета.");
      const spec=normalizeSirenaHybridActor(hybrid);
      if(spec.place!==hybridContract.place||spec.motion!==hybridContract.motion)throw Error("SIRENA_HYBRID_PLAN: сохрани место и действие пользователя.");
    }
    if(has3d){
      const cast=resolveSirenaBlockCast(scene.objects,nextThreeRegistry,elapsed+parts.slice(0,index).reduce((sum,d)=>sum+d,0),sirenaBlockActorEligible(options)&&!handoff);
      nextThreeRegistry=cast.registry;
      const mechanical=resolveSirenaMechanismCast(cast.objects,nextMechanismRegistry,duration,sirenaMouseMechanismEligible(options),options.idea);
      nextMechanismRegistry=mechanical.registry;safeScene.objects=mechanical.objects;
      if(hybrid)Object.assign(safeScene,sirenaHybridWorld(normalizeSirenaHybridActor(hybrid),width,height));
      if(toon)Object.assign(safeScene,sirenaToonWorld(normalizeSirenaToonBeat(toon),width,height));
      if(handoff)Object.assign(safeScene,sirenaHandoffWorld(normalizeSirenaHandoff(handoff),width,height));
      const pump=safeScene.objects.find(o=>o.family==="waterPump"&&o.type==="mechanism"),pumpIntent=parts.length===1?sirenaWaterPumpIntent(options):null;
      if(pump||pumpIntent){
        if(!pump||!pumpIntent||mode!=="3d"||safeScene.objects.length!==1||has2d||scene.duration!==undefined&&scene.duration!==duration||Object.keys(scene).some(k=>!["objects","duration","continuity"].includes(k))||pump.cycles>pumpIntent.maxCycles||pump.cycles===2&&duration<8||pump.labels!=="none"&&pump.labels!==pumpIntent.locale)throw Error("SIRENA_PUMP: одна точная схема воды, читаемое число циклов и язык.");
        safeScene.environment={terrain:false,studio:true,studioPreset:"explainer",skyColor:"#172832",groundColor:"#34464b"};safeScene.camera=sirenaWaterPumpCamera(pump,width,height);
      }
      const gear=safeScene.objects.find(o=>o.family==="gearTrain"&&o.type==="mechanism"),gearEligible=parts.length===1&&duration>=3&&duration<=5&&sirenaGearMechanismEligible(options);
      if(gear||gearEligible){
        if(!gear||!gearEligible||has2d||scene.camera||scene.environment||scene.lights)throw Error("SIRENA_GEAR_PLAN: нужна одна учебная сборка без посторонних объектов, камера и свет из локальной студии.");
        const idea=String(options.idea||""),two=/(?:\b(?:two|2) (?:spur )?gears\b|две шестер|двух шестер)/i.test(idea),three=/(?:\b(?:three|3) (?:spur )?gears\b|три шестер|тр[её]х шестер)/i.test(idea);
        if(two&&gear.teeth.length!==2||three&&gear.teeth.length!==3)throw Error("Сохрани указанное число шестерёнок.");
        if(/\b(?:different|small|large|big)\b|разн[а-яё]*|маленьк[а-яё]*|больш[а-яё]*/i.test(idea)&&new Set(gear.teeth).size<2)throw Error("Покажи различие размеров или скоростей шестерёнок.");
        safeScene.environment={terrain:false,studio:true,studioPreset:"explainer",skyColor:"#14212c",groundColor:"#303f48"};
        safeScene.camera=sirenaGearCamera(gear,width,height);
      }
      const lightPov=safeScene.objects.find(o=>o?.type==="povLightSwitch"),lightIntent=mode==="3d"&&parts.length===1?sirenaPovLightIntent(options):null;
      if(lightPov||lightIntent){
        if(!lightPov||!lightIntent||safeScene.objects.length!==1||has2d||scene.duration!==undefined&&scene.duration!==duration||Object.keys(scene).some(k=>!["objects","duration","continuity"].includes(k)))throw Error("SIRENA_POV_LIGHT: одна точная сцена нажатия выключателя.");
        const clean=normalizeSirenaPovLight(lightPov);if(lightIntent.setting&&clean.setting!==lightIntent.setting)throw Error("SIRENA_POV_LIGHT: сохрани место из идеи.");
        safeScene.objects=[clean];
      }
      const pov=safeScene.objects.find(o=>o?.type==="povCorridor"),povIntent=mode==="3d"&&parts.length===1&&duration>=3&&duration<=5?sirenaPovCorridorIntent(options):null;
      if(pov||povIntent){
        if(!pov||!povIntent||safeScene.objects.length!==1||has2d||scene.camera||scene.environment||scene.lights?.length)throw Error("SIRENA_POV_PLAN: используй одну исходную POV-сцену без замены сюжета, лишних объектов и произвольной камеры.");
        const clean=normalizeSirenaPovCorridor(pov);
        if(clean.action!==povIntent.action||povIntent.setting&&clean.setting!==povIntent.setting||povIntent.lighting&&clean.lighting!==povIntent.lighting)throw Error("Сохрани запрошенные действие, место и освещение POV.");
        safeScene.objects=[clean];
      }
      if(marble)safeScene.objects=[normalizeSirenaMarbleLoop(marble,marbleIntent)];
      if(safeScene.objects.some(o=>o?.type==="sculpture")){
        if(!sirenaSculptureEligible(options))throw Error("Скульптурный набор допустим только для явной абстрактной 3D-анимации.");
        if(safeScene.objects.length!==1)throw Error("Скульптура должна быть одной связной конструкцией.");
        safeScene.objects=safeScene.objects.map(normalizeSirenaSculpture);
      }
    }
    if(Array.isArray(scene.layers)){
      let layers=scene.layers;
      if(options.artistPass&&layers.length===1&&layers[0]?.type==="svg"){const art=layers[0];layers=[{type:"rig",rigId:"hero",x:.5,y:.5,layers:[{...art,x:0,y:0}]}];}
      if(scene.rig?.type==="rig"&&!layers.some(layer=>layer?.type==="rig"))layers=[...layers,scene.rig];
      if(scene.background&&typeof scene.background==="object"){safeScene.background=scene.background.hex;safeScene.backgroundGradient=scene.background.gradient;}
      if(layers[0]?.type==="background"){
        const background=layers[0];
        if(background.animation||background.motion)throw Error("Фон сцены должен быть статическим.");
        safeScene.background=background.color||safeScene.background;
        safeScene.backgroundGradient=background.backgroundGradient||background.gradient||safeScene.backgroundGradient;
        layers=layers.slice(1);
      }
      if(progressLayer){
        const compiled=compileSirenaStickProgress(progressLayer,stickProgress,width,height);
        layers=compiled.layers;safeScene.background=compiled.background;delete safeScene.backgroundGradient;safeScene.stickProgressProof=compiled.proof;
      }
      if(reactionLayer){
        const compiled=compileSirenaCartoonReaction(reactionLayer,reactionIntent,width,height);
        layers=compiled.layers;safeScene.background=compiled.background;delete safeScene.backgroundGradient;safeScene.cartoonReactionProof=compiled.proof;
      }
      if(flowLayer){
        const compiled=compileSirenaInterfaceFlow(flowLayer,interfaceFlow,width,height);
        layers=compiled.layers;safeScene.background=compiled.background;delete safeScene.backgroundGradient;safeScene.interfaceFlowCompiled=true;safeScene.interfaceFlowProof=compiled.proof;
      }
      if(layers.some(layer=>layer?.type==="interfaceDesign")){
        const style=sirenaMotionDesignStyle(options);
        if(!sirenaInterfaceCompactEligible(options,Number.parseInt(String(options.duration||duration),10))||has3d||layers.length!==1||scene.layers.length!==1||options.artistPass)throw Error("SIRENA_MOTION_LAYOUT: компактный интерфейс только для одного простого UI-действия.");
        const compiled=compileSirenaInterfaceDescriptor(layers[0],duration,options,width,height,style);
        layers=compiled.layers;safeScene.background=compiled.background;delete safeScene.backgroundGradient;safeScene.interfaceDesignCompiled=true;
      }
      if(layers.some(layer=>layer?.type==="motionDesign")){
        if(sirenaMotionDesignStyle(options)!=="kinetic"||has3d||layers.length!==1||layers[0].type!=="motionDesign"||options.artistPass||scene.layers.length!==1)throw Error("SIRENA_MOTION_LAYOUT: компактная типографика требует ровно один motionDesign слой в Kinetic Typography.");
        const compiled=compileSirenaKineticDescriptor(layers[0],duration,options);
        if(options.kineticShot){const {palette,align,motion}=layers[0];safeScene.kineticSequenceStyle={palette:palette.slice(),align,motion};}
        layers=compiled.layers;safeScene.background=compiled.background;delete safeScene.backgroundGradient;safeScene.motionDesignCompiled=true;
      }
      if(sirenaContentCanonicalStyle(options.style)==="Motivational Stick Figures"&&layers.some(layer=>layer?.type==="stickActor")){
        const compiled=compileSirenaStickLayers(layers,nextRegistry,width,height);
        layers=compiled.layers;nextRegistry=compiled.registry;
      }
      const resolved=resolveSirenaRigLayers(layers,nextRegistry,elapsed);
      if(nextRegistry.size&&mode!=="3d"&&!has3d&&!resolved.seen.size)throw Error("Используй хотя бы одного существующего персонажа через actor/rigId, не рисуй его заново.");
      nextRegistry=resolved.registry;
      safeScene.layers=adaptSirenaPlannedLayers(resolved.layers,width,height);
      if(!has3d&&!safeScene.layers.length)throw Error("Сцена должна содержать предметные слои, а не только фон.");
    }
    if(options.captions&&!options.kineticShot&&!interfaceFlow&&!reactionIntent&&!marbleIntent&&!stickProgress){
      // These are shot-local caption cues, not an implied transcription of a
      // user-supplied narration audio track.
      if(Array.isArray(scene.captions))safeScene.captions=scene.captions.slice(0,16);
      else if(String(scene.caption||scene.narration||"").trim()){
        safeScene.captions=[{text:String(scene.caption||scene.narration).trim().slice(0,170),start:Math.min(.15,duration*.1),end:Math.max(.2,duration-.12)}];
      }
    }
    // Apply the same limits before any frame is allocated; don't let a JSON
    // response bypass the ordinary video_render guards.
    const checked=normalizeSirenaVideoRenderArgs({scenes:[safeScene],width,height,fps:options.quality&&options.quality!=="auto"?30:24,quality:options.quality}).scenes[0];
    if(has3d)normalizeSirenaThreeScene(checked);
    if(!has3d&&!options.artistPass)checkSirenaMotionDesignScene(checked,options,width,height);
    if(options.kineticShot)validateSirenaKineticSequenceScene(checked,options.kineticShot);
    if(stickProgress)validateSirenaStickProgressScene(checked,stickProgress,safeScene.stickProgressProof,width,height);
    if(reactionIntent)validateSirenaCartoonReactionScene(checked,reactionIntent,safeScene.cartoonReactionProof,width,height);
    if(interfaceFlow)validateSirenaInterfaceFlowScene(checked,interfaceFlow,safeScene.interfaceFlowProof,width,height);
    for(const layer of checked.layers||[]){
      if(layer.type==="path"){
        const box=String(layer.viewBox||"0 0 100 100").trim().split(/[ ,]+/).map(Number);
        if(box.length!==4||box.some(value=>!Number.isFinite(value))||box[2]<=0||box[3]<=0)throw Error("Некорректный viewBox в 2D path.");
      }
    }
    return checked;
  });
  const continuity=[plan.continuity,scenes.at(-1)?.continuity].map(value=>String(value||"").trim()).find(value=>value&&!/^(герой, место, цвета и конец действия|character, place, colors and end of action)[.!]?$/i.test(value))||"";
  return {scenes:clean,continuity:continuity.slice(0,600),registry:nextRegistry,threeRegistry:nextThreeRegistry,mechanismRegistry:nextMechanismRegistry,
    ...(options.suggestSpeech?{speech:sirenaOptionalPlanSpeech(plan.speech)}:{})};
}

// A failed provider may leave a useful accepted shot. Continue its existing
// artwork locally; never invent a new story beat or call this a newly planned
// scene. Camera motion is intentionally modest and geometry stays intact.
function buildSirenaContinuityShot(previous,duration,width,height,fps,quality="auto"){
  const scene=structuredClone(previous),clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  scene.duration=duration;scene.captions=[];
  if(Array.isArray(scene.layers)){
    scene.layers=scene.layers.filter(layer=>Number(layer.end??1)>=1&&Number(layer.toOpacity??layer.opacity??1)>0).map(layer=>{
      const x=Number(layer.toX??layer.x??.5),y=Number(layer.toY??layer.y??.5);
      const scale=clamp(Number(layer.toScale??1),.01,20),rotation=Number(layer.toRotation??layer.rotation??0);
      const opacity=clamp(Number(layer.toOpacity??layer.opacity??1),0,1);
      const vx=rotation-Number(layer.fromRotation??layer.rotation??0);
      const full=layer.type==="rect"&&Number(layer.w)>=.98&&Number(layer.h)>=.98;
      const zoom=full?1:1.045;
      if(layer.type==="rig")return advanceSirenaRigPhase({...layer,start:0,end:1,x,y,fromX:x,toX:.5+(x-.5)*zoom,fromY:y,toY:.5+(y-.5)*zoom,fromScale:scale,toScale:scale,fromRotation:rotation,toRotation:rotation,opacity,fromOpacity:opacity,toOpacity:opacity},previous.duration);
      return {...layer,start:0,end:1,x,y,fromX:x,toX:.5+(x-.5)*zoom,fromY:y,toY:.5+(y-.5)*zoom,
        fromScale:scale,toScale:clamp(scale*zoom,.01,20),fromRotation:rotation,toRotation:rotation+clamp(vx,-360,360),
        opacity,fromOpacity:opacity,toOpacity:opacity,easing:"smooth"};
    });
  }
  if(Array.isArray(scene.objects)&&scene.objects.length){
    const checked=normalizeSirenaThreeScene(previous);
    scene.objects=previous.objects.map((obj,index)=>{
      const clean=checked.objects[index],position=clean.toPosition||clean.position,rotation=clean.toRotation||clean.rotation;
      if(clean.type==="sculpture")return {...clean}; // completed integer cycles end at the same phase
      if(clean.type==="mechanism"){
        return {...clean,fromExplode:clean.toExplode,toExplode:clean.toExplode,action:"idle",focus:clean.toExplode<.62&&["sensor","battery","circuit"].includes(clean.focus)?"none":clean.focus,phase:Math.min(180,clean.phase+(clean.action==="scroll"?previous.duration:0))};
      }
      if(clean.type==="character"){
        const dx=clean.toPosition[0]-clean.fromPosition[0],dz=clean.toPosition[2]-clean.fromPosition[2];
        return {...clean,position:position.slice(),fromPosition:position.slice(),toPosition:position.slice(),
          rotation:clean.motion==="walk"?[0,Math.atan2(dx,dz),0]:rotation.slice(),
          motion:"idle",phase:Math.min(180,clean.phase+previous.duration)};
      }
      const original=clean.fromRotation||clean.rotation;
      return {...obj,position:position.slice(),fromPosition:position.slice(),toPosition:position.slice(),rotation:rotation.slice(),
        fromRotation:rotation.slice(),toRotation:rotation.map((value,axis)=>clamp(value+clamp(value-original[axis],-Math.PI*2,Math.PI*2),-999,999))};
    });
    if(!checked.objects.some(o=>o.type==="sculpture")||checked.camera){
      const camera=checked.camera||{toPosition:[0,4,12],toTarget:[0,1,0],fov:42};
      const p=camera.toPosition,t=camera.toTarget,angle=.055,dx=p[0]-t[0],dz=p[2]-t[2];
      scene.camera={fromPosition:p.slice(),toPosition:[clamp(t[0]+dx*Math.cos(angle)+dz*Math.sin(angle),-999,999),p[1],clamp(t[2]+dz*Math.cos(angle)-dx*Math.sin(angle),-999,999)],fromTarget:t.slice(),toTarget:t.slice(),fov:camera.fov,shot:camera.shot||"full"};
    }else delete scene.camera;
    normalizeSirenaThreeScene(scene);
  }else if(!scene.layers?.length)throw Error("В предыдущей сцене не осталось видимых объектов для продолжения.");
  return normalizeSirenaVideoRenderArgs({scenes:[scene],width,height,fps,quality}).scenes[0];
}
function sirenaVideoErrorText(error,max=220){
  return String(error?.message||error||"Неизвестная ошибка").replace(/https?:\/\/[^\s]+|[A-Za-z0-9_-]{45,}/g,"[скрыто]").replace(/[\r\n]+/g," ").slice(0,max);
}
// These are mechanical raster/geometry checks, not semantic vision or a claim
// that the submitted subject actually looks like the requested character.
function sirenaCharacterEvidence(idea){
  const value=String(idea||"");
  const explicit=/персонаж|геро[йяиюев]|животн|человеч|человек|птиц|пеликан|(?:^|[^а-яё])кот(?:ы|а|у|ом|е|ик[а-я]*|ён[а-я]*)?(?:$|[^а-яё])|кошк|собак|робот|велосипедист|мальчик|девочк|character|hero|animal|bird|pelican|person|child|robot|cyclist|kitten|puppy/i.test(value);
  const abstract=/абстракт|геометрическ|инфографик|логотип|диаграмм|abstract|geometric|infographic|logo|diagram/i.test(value);
  return explicit||(!abstract&&/мультфильм|cartoon|animated story/i.test(value));
}
function sirenaCharacterMotionRequested(idea){
  const value=String(idea||"");
  if(/неподвижн|без движения|статическ|static|still image|no motion/i.test(value))return false;
  return /едет|езди[тл]|крут|вращ|движ|беж|бег|ид[её]т|ходит|шага|прыга|лети[тл]|плыв|танц|машет|подпрыг|покат|анимац|анимиру|анимирован|animate|rides?|riding|bik(?:e|ing)|cycl(?:e|ing)|pedal|spin|rotat|mov(?:e|ing|ement)|walk|run(?:ning)?|jump|fly|fl(?:ies|ying)|swim|dance|dancing|wave|animated/i.test(value);
}
function sirenaVideoPlanFailure(error){
  const status=Number(error?.status),raw=String(error?.message||error||"");
  const rateLimited=status===429||/\b429\b|rate[ -]?limit|too many requests|quota (?:exceeded|exhausted)|insufficient_quota|лимит провайдера|квота (?:исчерпана|превышена)/i.test(raw);
  const missingSetup=/нет совместимой модели|нет доступных AI-провайдеров|api key (?:is )?missing|missing (?:api )?key|invalid api key|unauthori[sz]ed|\b40[13]\b|forbidden|not configured|authentication|permission denied/i.test(raw);
  const permanent=error?.sirenaProviderUnavailable===true||rateLimited||missingSetup||(status>=400&&status<500&&status!==408);
  const transient=!permanent&&([408,502,503,504].includes(status)||/JSON|структурированн|план сцен|ответ.*(?:пуст|некоррект)|empty response|число сцен|несовместим|SIRENA_CHARACTER_GATE|SIRENA_MOTION_LAYOUT/i.test(raw));
  return {rateLimited,permanent,transient};
}
// Keep the validated project state and move forward through the finite
// reserves only on provider failures. Never retry an exhausted provider for
// later stages or silently accept the paid version of DeepSeek.
function createSirenaVideoPlanRoute({primary, reserveAvailable, signal, request, onSwitch=()=>{}}){
  let current=primary;
  const chain=primary==="kimi-k31"&&reserveAvailable===true;
  const availabilityFailure=error=>{
    const status=Number(error?.status),f=sirenaVideoPlanFailure(error);
    if(status>=400&&status<500&&status!==408&&status!==429)return false;
    const timeout=error?.name==="TimeoutError"||/timeout|timed out|тайм.?аут|время ожидания/i.test(String(error?.message||error));
    return f.rateLimited||f.transient||timeout||/overload|перегружен|temporarily unavailable/i.test(String(error?.message||error));
  };
  const check=(result,expected)=>{
    // GPT-OSS is an existing video-only reserve. The worker may declare a
    // Qwen fallback; show the actual provider and pin later stages to it.
    if(chain&&expected==="groq"&&result?.provider==="qwen"&&result.fallback_from==="groq"&&result.model==="qwen/qwen3.8-27b"){
      current="qwen";onSwitch(Error("GPT-OSS недоступен."),"qwen");
      return result;
    }
    if(expected&&result?.provider!==expected)throw Object.assign(Error("Модель не подтверждена сервером."),{status:400});
    if(expected==="deepseek-reserve"&&result.model!=="deepseek/deepseek-v4.1-flash-1214:free")throw Object.assign(Error("Бесплатный DeepSeek не подтверждён."),{status:400});
    if(chain&&expected==="groq"&&result.model!=="openai/gpt-oss-120b")throw Object.assign(Error("GPT-OSS 120B не подтверждён."),{status:400});
    if(chain&&expected==="qwen"&&result.model!=="qwen/qwen3.8-27b")throw Object.assign(Error("Qwen не подтверждён."),{status:400});
    return result;
  };
  const send=async(args,provider)=>{
    signal.throwIfAborted();
    const response=await request({...args,requestOptions:{...args.requestOptions,provider:provider||args.requestOptions.provider},signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])});
    signal.throwIfAborted();return check(response,provider);
  };
  return { current:()=>current, async run(args){
    while(true){
      try{return await send(args,current);}
      catch(error){
        signal.throwIfAborted();
        if(!chain||!availabilityFailure(error))throw error;
        const next=current==="kimi-k31"?"deepseek-reserve":current==="deepseek-reserve"?"groq":null;
        if(!next)throw Object.assign(Error("Бесплатные резервы сейчас недоступны. "+String(error?.message||error)),{status:error?.status,sirenaProviderUnavailable:true});
        current=next;onSwitch(error,next);
      }
    }
  }};
}
function sirenaCharacterPartCount(rig,duration){
  const parts=new Set(),shapeTypes=new Set(),times=[.037,.137,.253,.419,.607,.783,.947];
  const add=(type,key)=>{shapeTypes.add(type);parts.add(type+":"+key);};
  function svgParts(raw){
    const root=new DOMParser().parseFromString(sanitizeSirenaVectorArt(raw),"image/svg+xml").documentElement;
    for(const node of root.querySelectorAll("path,circle,ellipse,rect,line,polygon,polyline")){
      if(node.closest("defs"))continue;
      let hidden=false,fill=null,stroke=null,transforms=[];
      for(let n=node;n;n=n.parentElement){
        if(n.hasAttribute("opacity")&&Number(n.getAttribute("opacity"))<=0){hidden=true;break;}
        if(fill===null&&n.hasAttribute("fill"))fill=n.getAttribute("fill");
        if(stroke===null&&n.hasAttribute("stroke"))stroke=n.getAttribute("stroke");
        if(n.hasAttribute("transform"))transforms.push(n.getAttribute("transform"));
      }
      if(hidden||((node.localName==="line"||fill==="none"||fill==="transparent")&&(!stroke||stroke==="none"||stroke==="transparent")))continue;
      const attrs=Array.from(node.attributes).filter(a=>["d","points","x","y","x1","y1","x2","y2","cx","cy","r","rx","ry","width","height"].includes(a.name)).map(a=>a.name+"="+a.value).sort();
      if(!attrs.length)continue;
      add(node.localName,attrs.join(";")+":"+transforms.join(";"));
      // A highly authored path may contain multiple contours/curves in one
      // SVG element. Award at most two extra structural units, not arbitrary
      // path length or invisible copies.
      if(node.localName==="path"){
        const d=node.getAttribute("d")||"",commands=(d.match(/[cCqQaAsStT]/g)||[]).length;
        if(commands>=5)add("curve",d+":1");if(commands>=10)add("curve",d+":2");
      }
    }
  }
  function visit(node,parent=""){
    const visible=times.some(t=>{const pose=sirenaRigPose(node,t,t*duration,true);return pose&&pose.opacity>.12;});
    if(!visible)return;
    if(node.type==="rig"){
      const local=parent+":"+[node.x,node.y,node.rotation,node.scale].join(",");
      for(const child of node.layers||[])visit(child,local);return;
    }
    if(node.type==="svg"){svgParts(node.svg);return;}
    if(!["path","circle","ellipse","rect","line","polygon"].includes(node.type))return;
    if(node.color==="transparent"&&!node.stroke)return;
    const attrs=["x","y","r","rx","ry","w","h","x1","y1","x2","y2","points","path"].map(k=>node[k]===undefined?"":JSON.stringify(node[k]));
    add(node.type,parent+":"+attrs.join(";"));
    if(node.type==="path"){
      const commands=(String(node.path||"").match(/[cCqQaAsStT]/g)||[]).length;
      if(commands>=5)add("curve",String(node.path)+":1");if(commands>=10)add("curve",String(node.path)+":2");
    }
  }
  visit(rig);return {parts:parts.size,kinds:shapeTypes.size};
}
function checkSirenaCharacterQuality(scene,width,height,{motion=false,approvedIds=null,artist=false}={}){
  const rigs=(scene.layers||[]).filter(n=>n.type==="rig"&&n.rigId&&(!approvedIds||approvedIds.has(n.rigId)));
  if(!rigs.length)throw Error("SIRENA_CHARACTER_GATE: нужен переиспользуемый герой (rig/actor), не фон с точками.");
  const detailed=rigs.filter(rig=>{const d=sirenaCharacterPartCount(rig,scene.duration);return d.parts>=5&&d.kinds>=2;});
  if(!detailed.length)throw Error("SIRENA_CHARACTER_GATE: слишком мало отдельных видимых деталей персонажа; создай связанный силуэт, голову, туловище и конечности или детали объекта.");
  const canvas=document.createElement("canvas"),factor=320/Math.max(width,height);canvas.width=Math.max(1,Math.round(width*factor));canvas.height=Math.max(1,Math.round(height*factor));
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Не удалось проверить изображение героя.");
  const times=[.037,.137,.253,.419,.607,.783,.947],minPixels=Math.max(20,Math.round(w*h*.003));
  function render(t,layers,background){
    ctx.clearRect(0,0,w,h);
    ctx.save();ctx.scale(w/width,h/height);
    if(background)drawSirenaSceneBackground(ctx,scene,width,height);
    for(const layer of layers)drawSirena2DLayer(ctx,layer,t,width,height,t*scene.duration);
    ctx.restore();
    return ctx.getImageData(0,0,w,h).data;
  }
  function diff(a,b){let count=0;for(let i=0;i<a.length;i+=4){if(Math.abs(a[i+3]-b[i+3])>32||((a[i+3]>96||b[i+3]>96)&&(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>72)))count++;}return count;}
  try{
    let visible=0,movement=0,prev=null,prevPaint=0;
    const without=(scene.layers||[]).filter(layer=>!detailed.includes(layer));
    for(const t of times){
      const isolated=render(t,detailed,false);let painted=0,minX=w,minY=h,maxX=-1,maxY=-1;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(isolated[(y*w+x)*4+3]>.5*255){painted++;minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);}
      let shown=painted>=minPixels&&(maxX-minX)>=w*.055&&(maxY-minY)>=h*.055;
      if(shown&&!artist){
        // Actual composited frames: reject a hero hidden behind a later
        // full-frame layer or camouflaged entirely by the background.
        shown=diff(render(t,scene.layers||[],true),render(t,without,true))>=Math.max(12,Math.round(painted*.09));
      }
      if(shown)visible++;
      if(prev&&shown&&prevPaint>=minPixels&&diff(prev,isolated)>=Math.max(8,Math.round(Math.max(painted,prevPaint)*.012)))movement++;
      prev=isolated;prevPaint=shown?painted:0;
    }
    if(visible<5)throw Error("SIRENA_CHARACTER_GATE: герой слишком мал, скрыт или исчезает из кадра.");
    if(motion&&movement<2)throw Error("SIRENA_CHARACTER_GATE: кадры героя почти одинаковы — запрошенное движение не видно. Добавь видимое перемещение или анимацию отдельных деталей.");
  }finally{canvas.width=canvas.height=1;}
}
async function buildSirenaCharacterDraft(artistScene,duration,width,height,fps,quality,motion){
  // Only validated cast material is shown. A neutral studio background is
  // not a made-up story beat, and no synthetic captions/voice are added.
  const scene={duration,background:"#8d98a7",layers:structuredClone(artistScene.layers.filter(layer=>layer.type==="rig"&&layer.rigId)),captions:[]};
  const checked=normalizeSirenaVideoRenderArgs({scenes:[scene],width,height,fps,quality}).scenes[0];
  await prepareSirenaVectorArt(checked);checkSirenaRigPreview(checked,width,height,{strict:true});checkSirenaCharacterQuality(checked,width,height,{motion});
  return checked;
}

// Narrow explicit local Geo intent. Other prompts/styles/durations keep
// their existing provider-planning path. Load the fixed helper only on use.
function sirenaLocalGeoRouteRequested(options,seconds){
  return seconds===5&&sirenaContentCanonicalStyle(options.style)==="Geo Explainer"&&
    typeof options.idea==="string"&&/^\s*(маршрут|route)\s*:/iu.test(options.idea);
}
let sirenaLocalGeoModulePromise;
function ensureSirenaLocalGeoModule(signal){
  signal?.throwIfAborted();
  if(typeof prepareSirenaGeoRouteFromPrompt==="function")return Promise.resolve();
  if(!sirenaLocalGeoModulePromise){
    sirenaLocalGeoModulePromise=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="./js/sirena-geo-map.js?v=5a538defd6";
      const timeout=setTimeout(()=>finish(false),15000);
      const finish=ok=>{
        clearTimeout(timeout);script.onload=script.onerror=null;
        if(ok&&typeof prepareSirenaGeoRouteFromPrompt==="function")resolve();
        else{script.remove();reject(Error("Модуль локальной карты недоступен."));}
      };
      script.onload=()=>finish(true);script.onerror=()=>finish(false);
      document.head.appendChild(script);
    }).catch(error=>{sirenaLocalGeoModulePromise=undefined;throw error;});
  }
  if(!signal)return sirenaLocalGeoModulePromise;
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason||new DOMException("Stopped","AbortError"));
    signal.addEventListener("abort",abort,{once:true});
    sirenaLocalGeoModulePromise.then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
  });
}

// Deliberately narrow long-form raw planner pilot. No extra model call or
// prompt changes. The review callback never receives editable scene objects.
function sirenaPlanReviewEligible(options){
  const style=sirenaContentCanonicalStyle(options.style);
  const seconds=splitSirenaContentDuration(options.duration).seconds;
  return (seconds===15||seconds===30)&&(style==="2D Cartoon Animation"||
    style==="3D Render Animation"&&!sirenaSculptureEligible({...options,style}));
}
function sirenaStoryboardSpeechEligible(options){
  return options.reviewPlan===true&&sirenaPlanReviewEligible(options)&&splitSirenaContentDuration(options.duration).seconds===15&&
    /[А-Яа-яЁё]/u.test(String(options.idea||""))&&!options.experimentalProvider&&!options.narrationId&&!options.references?.length&&!options.videoReferenceFrames;
}
function sirenaPlanReviewSummary(scenes){
  const layerLabels={text:"текст",rect:"прямоугольник",circle:"круг",ellipse:"эллипс",polygon:"многоугольник",path:"контур",line:"линия",rig:"связные слои",svg:"вектор"};
  const objectLabels={box:"параллелепипед",sphere:"сфера",cylinder:"цилиндр",cone:"конус",torus:"кольцо",plane:"плоскость",capsule:"капсула",tree:"дерево",rock:"камень",mountain:"гора",bench:"скамейка",streetLamp:"фонарь",gardenTree:"садовое дерево",facade:"фасад"};
  function counts(items,labels){
    const grouped=new Map();
    for(const item of items||[]){
      const label=Object.hasOwn(labels,item?.type)?labels[item.type]:"другой элемент";
      grouped.set(label,(grouped.get(label)||0)+1);
    }
    return Object.freeze(Array.from(grouped,([label,count])=>Object.freeze({label,count})));
  }
  return Object.freeze(scenes.map(scene=>Object.freeze({
    duration:scene.duration,
    layers:counts(scene.layers,layerLabels),objects:counts(scene.objects,objectLabels),
    // Only the actual validated caption cues, never raw output, IDs, URLs,
    // arbitrary properties, scene narration, references or generated HTML.
    captions:Object.freeze((scene.captions||[]).map(c=>String(c.text||"")
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ")
      .replace(/(?:https?:\/\/[^\s]+|[A-Za-z0-9_-]{45,})/g,"[скрыто]")))
  })));
}
function createSirenaVideoJob(options,output,status,signal){
  const {seconds,parts:baselineParts}=splitSirenaContentDuration(options.duration);let parts=baselineParts;
  const inferredMode=sirenaContentMode(options);
  // For the shortest character test, an unspecified/Auto technique should
  // not bypass the 2D pilot merely because the user did not name a style.
  // Explicit techniques and longer work retain their routing.
  const defaultMode=seconds===5&&inferredMode==="auto"&&(!options.style||/^(?:auto|авто)$/i.test(options.style))&&(sirenaCharacterEvidence(options.idea)||sirenaKitSimpleContract(options.idea))?"2d":inferredMode;
  let mode=defaultMode;
  // Keep phone rendering within a practical browser/WASM memory budget.
  const compact=window.matchMedia("(max-width: 650px)").matches;
  const {width,height,fps,quality}=sirenaVideoQualitySettings(options.format,options.quality||"auto",compact);
  const qualityCheck=quality==="auto"?null:{width,height,fps};
  const segments=new Map(),assembled=new Map();
  let expectedDuration=seconds,narrationDuration=options.narrationDuration;
  let localNarration=null;
  const hasNarration=()=>options.voice&&Boolean(options.narrationId||localNarration);
  const localAudioName="sirena-reviewed-voice-ru.wav";
  const warning=()=>options.voice&&!hasNarration()?"Озвучка не выбрана: добавь готовый файл или создай локальный голос.":null;
  function known(id){return segments.get(id)||assembled.get(id);}
  function singleShotFilename(){return job.characterDraft?"sirena_character_draft.mp4":job.salvageDraft?"sirena_compact_draft.mp4":job.partial?"sirena_partial.mp4":job.cartoonReaction?"sirena_cartoon_reaction_draft.mp4":job.marbleLoop?"sirena_marble_loop_draft.mp4":job.stickProgress?"sirena_stick_progress_draft.mp4":"sirena.mp4";}
  function hasCaption(scene){
    return Boolean(scene?.captions?.length||(scene?.layers||[]).some(layer=>layer.type==="text"&&String(layer.text||"").trim()&&Number(layer.y??.5)>=.70));
  }
  function panelNotice(title,message,kind="warning"){
    job.ui?.addEvent?.(title,message,kind);
    if(job.ui?.panel)job.ui.panel.hidden=false;
  }
  const job={
    final:null,draftReady:null,completionMessage:"Задача завершена.",recoveredScenes:[],partial:false,partialReason:"",characterDraft:false,salvageDraft:false,characterDraftReason:"",templateDraft:false,cartoonReaction:false,marbleLoop:false,stickProgress:false,blockActorDraft:false,mechanismDraft:false,geoRoute:false,sculptureDraft:false,povDraft:false,kineticSequence:false,kineticCopyCount:0,reviewState:"",preferNative:false,
    async accept(event,result,id,activeSignal){
      if(job.final||/preview|animatic|style[_-]?frame/i.test(result.name))return false;
      if(event.name==="video_render"){
        const args=event.arguments||{},shotList=args.scenes||[];
        const candidate={id,name:result.name,agent:event.agent,duration:result.duration,args,captions:shotList.length>0&&shotList.every(hasCaption),geometry:Number.isFinite(Number(args.width))&&Number.isFinite(Number(args.height))};
        segments.set(id,candidate);
        // One good shot may be the entire partial draft (no fake concat).
        if(expectedDuration>8||args.filename!==singleShotFilename())return false;
        if(!await checkSirenaFinalVideo(result.blob,expectedDuration,activeSignal,{format:candidate.geometry?options.format:null,quality:qualityCheck,onDuration:d=>candidate.mediaDuration=d}))return false;
        activeSignal.throwIfAborted();
        assembled.set(id,candidate);
        if(hasNarration()&&!job.characterDraft){job.draftReady=candidate;return false;}
        job.final={...candidate,audio:false};return true;
      }
      const args=event.arguments||{};let candidate;
      if(args.operation==="concat"){
        if(!Array.isArray(args.inputs)||args.inputs.length<2||!args.inputs.every(key=>known(key)))return false;
        const info=args.inputs.map(key=>known(key));
        candidate={id,name:result.name,captions:info.every(item=>item.captions),geometry:info.every(item=>item.geometry),duration:info.reduce((sum,item)=>sum+Number(item.duration||0),0)};
        assembled.set(id,candidate);
      }else if(args.operation==="mux_audio"){
        const original=assembled.get(args.video_id);
        if(!hasNarration()||(localNarration?args.audio_input!==localAudioName||Boolean(args.audio_id):args.audio_id!==options.narrationId||Boolean(args.audio_input))||!original||
          !sirenaNarrationFitsDuration(narrationDuration,Math.min(expectedDuration,original.duration,original.mediaDuration??original.duration)))return false;
        candidate={...original,id,name:result.name};
      }else return false;
      const wantsAudio=args.operation==="mux_audio";
      const durationTarget=expectedDuration;
      if(!/\.mp4$/i.test(result.name)||!await checkSirenaFinalVideo(result.blob,durationTarget,activeSignal,{audio:wantsAudio,format:candidate.geometry?options.format:null,quality:qualityCheck,onDuration:d=>candidate.mediaDuration=d}))return false;
      activeSignal.throwIfAborted();
      if(hasNarration()&&!wantsAudio){
        job.draftReady=candidate;
        return false;
      }
      job.final={...candidate,audio:wantsAudio};
      return true;
    },
    async run(request){
      try{
      let providedNarration=hasNarration();
      // The UI verifies the original attachment before saving. Other local
      // callers (e.g. generated narration) must verify stored audio too.
      if(providedNarration){
        signal.throwIfAborted();
        if(!Number.isFinite(narrationDuration)||narrationDuration<=0){
          const file=await sirenaLargeFileReadBlob(options.narrationId,100*1024*1024);
          narrationDuration=await sirenaReadNarrationDuration(file.blob,signal);
        }
        signal.throwIfAborted();
        if(!sirenaNarrationFitsDuration(narrationDuration,seconds))throw Error(sirenaNarrationTooLongMessage(narrationDuration,seconds));
      }
      ensureLocalPanel(request);
      if(quality!=="auto")panelNotice("Качество видео",width+"×"+height+" · "+fps+" FPS. Не закрывай вкладку во время рендера.","status");
      // Animations uses a validated JSON planner, not LLM-native media tool
      // calls. Render only validated complete plans or explicitly identified
      // partial/continuity drafts; no missing/empty shots reach the codec.
      try{await planAndRender(request);}catch(error){
        if(!signal.aborted){
          const detail=sirenaVideoErrorText(error);
          panelNotice("Причина остановки",detail,"error");
          job.ui?.finish?.("Не удалось: "+detail.slice(0,96),false);
        }
        throw error;
      }
      signal.throwIfAborted();providedNarration=hasNarration();
      if(!job.final&&job.draftReady){
        signal.throwIfAborted();
        // A partial planning result (or short actual encoded container)
        // cannot silently truncate a longer narration via -shortest.
        const target=Math.min(expectedDuration,job.draftReady.duration,job.draftReady.mediaDuration??job.draftReady.duration);
        if(!Number.isFinite(target)||target<=0)await publishDraft("Не удалось подтвердить длительность готового видео. Сохранён черновик без озвучки.");
        else if(!sirenaNarrationFitsDuration(narrationDuration,target)){
          await publishDraft(sirenaNarrationTooLongMessage(narrationDuration,target)+" Сохранён черновик без озвучки.");
        }else{
          // Recheck the saved local source shortly before mux. A file could
          // have changed since the attachment was measured in the composer.
          try{
            const file=localNarration?{blob:localNarration}:await sirenaLargeFileReadBlob(options.narrationId,100*1024*1024);
            narrationDuration=await sirenaReadNarrationDuration(file.blob,signal);
          }catch(error){signal.throwIfAborted();await publishDraft("Не удалось повторно проверить длительность озвучки. Сохранён черновик без озвучки.");}
          signal.throwIfAborted();
          if(!job.final&&!sirenaNarrationFitsDuration(narrationDuration,target))await publishDraft(sirenaNarrationTooLongMessage(narrationDuration,target)+" Сохранён черновик без озвучки.");
          if(!job.final){
            status.textContent="Добавляю прикреплённую озвучку…";
            // Browser media duration was measured by the final-video gate.
            // Pass it through the private local bridge, not a model tool arg.
            // The independent speech guard above uses the shorter bound.
            job.audioMuxTarget=Object.freeze({videoId:job.draftReady.id,duration:job.draftReady.mediaDuration??target});
            try{
              const payload=localNarration?{attachments:[{name:localAudioName,mime_type:"audio/wav",data:await fileToBase64(localNarration,signal)}]}:{};
              await execute("ffmpeg_process",{operation:"mux_audio",video_id:job.draftReady.id,...(localNarration?{audio_input:localAudioName}:{audio_id:options.narrationId}),output:"sirena_voice.mp4"},payload);
            }
            catch(error){signal.throwIfAborted();await publishDraft("Не удалось добавить прикреплённую озвучку.");}
            if(!job.final)await publishDraft("Не получилось подтвердить аудиодорожку в MP4.");
          }
        }
      }
      if(!job.final||!output.querySelector(".sirena-generated-artifact-video"))throw Error("Итоговый MP4 не получен.");
      if(warning()){job.completionMessage="Видеочерновик готов, без озвучки.";panelNotice("Озвучка не добавлена",warning());}
      const noVoice=options.voice&&!job.final.audio?", без озвучки":"";
      if(job.geoRoute){
        job.completionMessage="Карта из локальных геоданных"+noVoice+".";
      }else if(job.characterDraft){
        job.completionMessage="Черновик персонажа: "+expectedDuration+" сек, без готовой сцены и сюжета.";
        panelNotice("Только персонаж","Сохранён результат художника. Режиссёрский план не получен; это не готовый мультфильм. "+job.characterDraftReason);
        if(providedNarration)panelNotice("Озвучка не добавлена","Прикреплённая озвучка не наложена на черновик без сцены.");
      }else if(job.salvageDraft){
        job.completionMessage="Упрощённый видеочерновик: резервный план"+noVoice+".";
        panelNotice("Ограниченный результат","Получен компактный план после сбоя. Проверь персонажа, движение и соответствие своей идее.");
      }else if(job.partial){
        job.completionMessage="Частичный видеочерновик: "+expectedDuration+" из "+seconds+" сек"+(job.recoveredScenes.length?", упрощены сцены "+job.recoveredScenes.map(item=>item.scene).join(", "):"")+noVoice+".";
        panelNotice("Не все сцены готовы",job.partialReason+" Готовые сцены доступны для скачивания. Повтори генерацию позже.");
      }else if(job.stickProgress){
        job.completionMessage="2D-видеочерновик сравнения действий (контакт и результат проверены, художественная оценка не выполнена)"+noVoice+".";
      }else if(job.marbleLoop){
        job.completionMessage="Процедурный 3D-черновик: замкнутый декоративный круг (контакт и цикл проверены, художественная оценка не выполнена)"+noVoice+".";
      }else if(job.cartoonReaction){
        job.completionMessage="2D-видеочерновик реакции (движение и контакт проверены, художественная оценка не выполнена)"+noVoice+".";
      }else if(job.templateDraft){
        job.completionMessage="Сцена из настраиваемого 2D-набора"+(job.reviewState==="unavailable"?" (без визуальной проверки)":"")+noVoice+".";
      }else if(job.reviewState==="unavailable"){
        job.completionMessage="Видеочерновик: визуальная проверка недоступна"+noVoice+".";
      }else if(job.recoveredScenes.length){
        const numbers=job.recoveredScenes.map(item=>item.scene).join(", ");
        job.completionMessage="Видеочерновик готов: упрощены сцены "+numbers+noVoice+".";
      }else if(job.kineticSequence){
        job.completionMessage="Типографика: "+job.kineticCopyCount+" дословных фраз в заданном порядке"+noVoice+".";
      }else if(job.mechanismDraft){
        job.completionMessage="Условная 3D-схема механизма (без визуальной проверки)"+noVoice+".";
      }else if(job.sculptureDraft){
        job.completionMessage="Процедурная 3D-анимация (геометрия проверена, визуальная оценка не выполнена)"+noVoice+".";
      }else if(job.povDraft){
        job.completionMessage="Процедурный POV-черновик (камера и контакт проверены, визуальная оценка не выполнена)"+noVoice+".";
      }else if(job.blockActorDraft){
        job.completionMessage="3D-видеочерновик из связного набора персонажей (без визуальной проверки)"+noVoice+".";
      }
      if(job.geoRoute&&options.captions&&providedNarration)panelNotice("Подписи карты","Города и расстояние подписаны на карте; это не расшифровка аудиозаписи.","status");
      if(!job.geoRoute&&!job.kineticSequence&&!job.interfaceFlow&&!job.cartoonReaction&&!job.marbleLoop&&!job.stickProgress&&options.captions&&!job.final.captions)panelNotice("Субтитры","Не удалось подтвердить подписи во всех сценах. Видео доступно как результат с неполными субтитрами.");
      if(!job.geoRoute&&!job.kineticSequence&&!job.interfaceFlow&&!job.cartoonReaction&&!job.marbleLoop&&!job.stickProgress&&options.captions&&providedNarration&&job.final.captions)panelNotice("Субтитры","Подписи синхронизированы со сценами; это не автоматическая расшифровка озвучки.","status");
      if(job.ui?.state)job.ui.state.textContent=job.completionMessage;
      job.ui?.head?.classList.add("complete");
      if(job.ui?.panel)job.ui.panel.hidden=false;
      }finally{localNarration=null;job.audioMuxTarget=null;}
    }
  };

  function ensureLocalPanel(request){
    if(!job.ui)job.ui=createMultiAiLivePanel(request.typing,output);
    if(job.ui.panel)job.ui.panel.hidden=false;
    const title=job.ui.head?.querySelector("strong");
    if(title)title.textContent="Animations · создание видео";
    job.ui.setProgress?.("Подготавливаю сцены");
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

  function progress(label,step,total){
    status.textContent=label+(Number.isFinite(step)?" "+step+" из "+total:"")+"…";
    job.ui.setProgress?.(label,step,total);
  }
  async function planAndRender(request){
    if(options.reviewPlan&&(!sirenaPlanReviewEligible(options)||typeof request.confirmPlan!=="function"||
      options.narrationId||options.videoReferenceFrames||request.largeAttachmentRefs?.length||
      request.attachmentData?.some(file=>!/^image\//.test(file.mime_type||""))))
      throw Error("Предварительная проверка плана доступна только для обычных 2D/3D-сцен на 15 или 30 секунд. Видео не запущено.");
    if(options.suggestSpeech&&(!sirenaStoryboardSpeechEligible(options)||request.attachments?.length||request.attachmentData?.length||request.largeAttachmentRefs?.length))
      throw Error("Предложение реплик пока только для обычного 15-секундного текстового плана на русском.");
    const toonTextOnly=!(request.attachmentData?.length||request.largeAttachmentRefs?.length||options.videoReferenceFrames||options.references?.length);
    const toonIntent=parts.length===1?sirenaToonContract({...options,sculptureTextOnly:toonTextOnly}):null;
    const handoffIntent=parts.length===1?sirenaHandoffIntent({...options,sculptureTextOnly:toonTextOnly}):null;
    mode=toonIntent||handoffIntent?"3d":defaultMode;

    if(sirenaLocalGeoRouteRequested(options,seconds)){
      signal.throwIfAborted();
      if(options.references?.length||request.attachments?.length||request.attachmentData?.length||request.largeAttachmentRefs?.length||options.videoReferenceFrames)
        throw Error("Локальная карта строится по двум названиям городов. Убери визуальные референсы или опиши обычную идею для AI.");
      progress("Загружаю локальные геоданные");
      await ensureSirenaLocalGeoModule(signal);
      signal.throwIfAborted();
      const local=await prepareSirenaGeoRouteFromPrompt(options.idea,{width,height,fps,quality,filename:singleShotFilename(),signal});
      signal.throwIfAborted();
      if(!local)throw Error("Не удалось разобрать локальный маршрут.");
      job.geoRoute=true;
      job.preferNative=sirenaNativeStandalonePlanEligible(options,seconds,parts,quality,local.renderArgs.scenes,job);
      const km=Math.round(local.metadata.distanceKm);
      panelNotice("Карта из локальных геоданных","Natural Earth · "+(local.metadata.source.includes("1:50m")?"берег 1:50m":"карта 1:110m")+" · ≈ "+km+" км по прямой, не дорожный маршрут. AI-провайдер не используется.","status");
      if(local.detailNotice)panelNotice("Детализация карты",local.detailNotice,"status");
      progress("Рендер сцены",1,1);
      await execute("video_render",local.renderArgs);
      return;
    }
    // Resolve literal copy and timing once, before any provider request. This
    // narrow route uses the same number of shots as the existing timeline.
    const stickProgress=parts.length===1?sirenaStickProgressIntent(options,seconds,request):null;
    if(stickProgress){job.stickProgress=true;panelNotice("Две одинаковые задачи","Один герой медлит, второй физически строит башню из двух блоков. Дополнительные подписи и реплики не выдумываются.","status");}
    const marbleIntent=parts.length===1?sirenaMarbleLoopIntent(options,seconds,request):null;
    if(marbleIntent){job.marbleLoop=true;panelNotice("Замкнутый декоративный круг","Объекты, контакт и вращение строятся локальным движком; не физическая симуляция или инженерный механизм.","status");}
    const reactionIntent=parts.length===1?sirenaCartoonReactionIntent(options,seconds,request):null;
    if(reactionIntent){job.cartoonReaction=true;panelNotice("Сюжетное действие","Одно событие и реакция героя. Дополнительные реплики или подписи не выдумываются.","status");}
    const interfaceFlow=planSirenaInterfaceFlow(options,seconds,request);
    if(interfaceFlow){
      job.interfaceFlow=true;panelNotice("Два действия в интерфейсе","Пять точных подписей распределены по трём состояниям с читаемыми паузами и двумя нажатиями.","status");
      if(options.captions)panelNotice("Текст в кадре","Дословные подписи уже на экране. Дополнительные субтитры не выдумываются.","status");
    }
    const kineticSequence=planSirenaKineticSequence(options,seconds,baselineParts,request);
    let kineticVisual=null;
    if(kineticSequence){
      parts=kineticSequence.groups.map(g=>g.duration);job.kineticSequence=true;
      panelNotice("Дословная типографика",kineticSequence.phrases.length+" фраз распределены по "+parts.length+" сценам с читаемыми паузами; без автоматических повторов.","status");
      if(options.captions)panelNotice("Текст в кадре","Дословные фразы уже являются текстом ролика. Дополнительные субтитры не выдумываются.","status");
    }
    const planned=[];const sources=[],speechSuggestions=[];let continuity="",registry=new Map(),threeRegistry=new Map(),mechanismRegistry=new Map(),artistScene=null,kitSpec=null;
    const styleGuide=sirenaContentStyleGuide(options.style);
    const guidedPrompt=prompt=>prompt+(styleGuide?"\nВизуальная инструкция SIRENA: "+styleGuide:"");
    const references=Array.isArray(options.references)?options.references.slice(0,8).map(name=>String(name).replace(/[\r\n]/g," ").slice(0,80)).join(", "):"";
    const experimental=sirenaExperimentalProvider(options.experimentalProvider);
    const requestOptions={...sirenaChatRequestOptions(),provider:experimental||"auto",thinkingLevel:"low",optimize:false,subagents:false};
    const reserveAvailable=typeof sirenaSandbaseVideoReserveAvailable!=="undefined"&&sirenaSandbaseVideoReserveAvailable===true;
    const route=createSirenaVideoPlanRoute({primary:experimental,reserveAvailable,signal,request:payload=>requestSirenaChatApi(payload),onSwitch:(_,next)=>{
      if(next==="deepseek-reserve")panelNotice("Резерв Kimi","Kimi не ответил. Продолжаю этот ролик через DeepSeek V4.1 Flash 1214 · SandBase Free; готовые сцены сохранены.","status");
      else if(next==="groq")panelNotice("Резерв видео","DeepSeek недоступен. Одна попытка через GPT-OSS 120B · Groq; готовые сцены сохранены.","status");
      else if(next==="qwen")panelNotice("Резерв видео","GPT-OSS недоступен; сервер подтвердил резерв Qwen. Готовые сцены сохранены.","status");
    }});
    const requestPlan=payload=>route.run(payload);
    if(experimental){
      panelNotice("Экспериментальная модель",PROVIDER_LABELS[experimental]+(experimental==="kimi-k31"&&reserveAvailable?". При сбое доступны бесплатные резервы DeepSeek и GPT-OSS для видео.":". Планирование закреплено за выбранной моделью; при ошибке другой моделью не заменяется."),"status");
      if(request.attachmentData?.some(file=>/^image\//.test(file.mime_type)||file.mime_type==="application/pdf"))throw Error("Экспериментальная модель пока принимает только текстовые запросы. Для визуальных референсов выбери Auto.");
    }
    if(options.videoReferenceFrames)panelNotice("Видеореференсы","Модель получила по одному репрезентативному кадру из видео; движение учитывай по текстовому описанию.","status");
    if(request.largeAttachmentRefs?.length)panelNotice("Референсы","Часть файлов доступна только локально; модель не может просмотреть их содержимое. Коротко опиши необходимые детали в идее.");
    const shotRole=index=>{
      if(index===0)return "Начало: устанавливающий план, представь героя и место, начни действие.";
      if(index===parts.length-1)return "Финал: закончи действие и историю, обыграй развязку из идеи.";
      return index%2?"Развитие: средний или крупный план, подчеркни движение и детали.":"Развитие: смена ракурса, продвинь действие без смены героев.";
    };
    // Five-second 2D character pilot: the artist and director are separate
    // model calls. This is deliberately bounded while provider quality is
    // evaluated; longer jobs retain their reliable per-shot planning path.
    const motionStyle=sirenaMotionDesignStyle(options);
    const compactInterface=!interfaceFlow&&!experimental&&parts.length===1&&sirenaInterfaceCompactEligible(options,seconds,request);
    const compactMotion=!!stickProgress||!!reactionIntent||!!interfaceFlow||compactInterface||motionStyle==="kinetic"&&!experimental&&!request.attachmentData?.length&&!request.largeAttachmentRefs?.length&&!options.videoReferenceFrames;
    const stickStyle=sirenaContentCanonicalStyle(options.style)==="Motivational Stick Figures";
    const kitEligible=seconds===5&&mode==="2d"&&sirenaKitEligible(options,request);
    const compactKit=kitEligible&&!experimental;
    const pilot=!reactionIntent&&!motionStyle&&!stickStyle&&seconds===5&&mode==="2d"&&(kitEligible||sirenaCharacterEvidence(options.idea)||/мультфильм|cartoon|персонаж|character|животн|пеликан|анимац.*геро/i.test(options.idea+" "+options.style));
    const characterPilot=pilot&&(kitEligible||sirenaCharacterEvidence(options.idea)),motion=characterPilot&&(kitEligible?["ride","walk","fly"].includes(sirenaKitSimpleContract(options.idea).motion):sirenaCharacterMotionRequested(options.idea));
    if(pilot){
      progress("Создаю персонажа");
      let artistPrompt="ARTIST PASS. Draw one complete and beautiful original vector cartoon character or connected hero/vehicle. Transparent background, safe margins, organic curves, expressive silhouette, coherent anatomy and contact with props. Use one SVG in viewBox 0 0 400 400, paths/ellipses/circles/rects/polygons/lines with colors and strokes; no external references, CSS or script. For articulation, make named direct child groups <g id='wheel1'>, and tracks with matching pivots in the same SVG coordinates e.g. {id:'wheel1',pivot:[110,280],cycle:1,keys:[{t:0,rotation:0},{t:1,rotation:360}]}. Use correct actual pivots; small oscillations for body or limbs, rotation for wheels. IMPORTANT: correct proportions, connected silhouette and feet/pedals/contact. Use 15–30 elements. Return valid minified JSON only: {\"scenes\":[{\"layers\":[{\"type\":\"svg\",\"svg\":\"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'>...</svg>\",\"w\":0.8,\"h\":0.45,\"tracks\":[...]}]}],\"continuity\":\"visual bible\"}. No background. Do not output literal ellipses. Every JSON key double quotes. Idea: "+options.idea;
      if(kitEligible)artistPrompt=buildSirenaKitPlannerPrompt(options.idea,options.format,options.style);
      if(!compactKit)artistPrompt=guidedPrompt(artistPrompt);
      try{
        if(artistPrompt.length>7700)throw Error("Идея и инструкция стиля слишком длинные для плана персонажа.");
        const r=await requestPlan({requestMessage:artistPrompt,attachmentData:request.attachmentData,history:[],requestOptions:{...requestOptions,provider:experimental||(compactKit?"auto":"groq")},videoPlan:true,videoSceneCount:1,videoPlanRetry:false,...(compactKit?{compactVideoPlan:true}:{}),signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])});
        
        const kit=kitEligible?parseSirenaKitResponse(r.reply,options,width,height,fps,quality):null;
        if(kit){
          await prepareSirenaVectorArt(kit.scene);checkSirenaRigPreview(kit.scene,width,height,{strict:true});checkSirenaCharacterQuality(kit.scene,width,height,{motion});checkSirenaKitComponents(kit.scene,width,height);
          signal.throwIfAborted();planned.push(kit.scene);sources.push(1);job.templateDraft=true;kitSpec=kit.spec;
          panelNotice("Конструктор сцены","Модель выбрала настраиваемые элементы; геометрия и движение построены локальным движком.","status");
        }else{
        const cast=parseSirenaShotPlan(r.reply,[5],{artistPass:true,quality},mode,width,height);
        if(!cast.registry.size)throw Error("Художник не создал переиспользуемого героя.");
        for(const scene of cast.scenes){await prepareSirenaVectorArt(scene);checkSirenaRigPreview(scene,width,height,{strict:true});if(characterPilot)checkSirenaCharacterQuality(scene,width,height,{motion,artist:true});}
        signal.throwIfAborted();
        registry=cast.registry;continuity=cast.continuity;artistScene=characterPilot?cast.scenes[0]:null;
        panelNotice("Персонаж готов","Геометрия и анимация героя сохранены для режиссёрского этапа.","status");
        }
      }catch(error){
        signal.throwIfAborted();
        const failure=sirenaVideoPlanFailure(error);
        if(failure.permanent)throw Error((failure.rateLimited?"Лимит провайдера исчерпан. ":"Не удалось получить план персонажа. ")+sirenaVideoErrorText(error));
        panelNotice("Художник","Отдельный эскиз не прошёл проверку; пробую целостную сцену.");
      }
    }
    // A complete shot is the atomic planning unit. A timeout or incomplete
    // JSON cannot cause already validated earlier shots to be requested again.
    for(let index=0;index<parts.length&&!job.templateDraft;index++){
      signal.throwIfAborted();
      const duration=parts[index],requested=[duration];
      const prefix=compactMotion?("Return compact JSON only. Frame "+options.format+", one complete "+duration+"s shot "+(index+1)+"/"+parts.length+". "+(continuity?"Previous continuity: "+continuity.slice(0,100)+". ":"")):'Только компактный JSON: {"scenes":[{...}],"continuity":"герой, место, цвета и конец действия"}. Ровно одна законченная сцена. No markdown. '+
        "Кадр "+options.format+", стиль "+(options.style||"подбери")+", техника "+mode+", всего "+seconds+" сек. Сцена "+(index+1)+" из "+parts.length+", длительности ровно "+duration+" сек. "+
        shotRole(index)+" Visual bible: continuity до 600 символов с неизменными палитрой, героем, окружением, планом истории и финальной позой. "+(continuity?"Предыдущая сцена: "+continuity+". Сохрани её героев и палитру. ":"");
      const cast=Array.from(registry.keys()).join(", ");
      const schema2d=cast?"2D DIRECTOR: create a rich, coherent illustrated environment, do NOT redraw cast. Prefer one detailed SVG backdrop (type:svg, svg:<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 700'> with 12–25 colored paths/rects/ellipses/lines/polygons; no scripts/CSS/href, no hero); x:.5,y:.5,w:1,h:1. Clearly draw road/ground across the width at y=groundY in same viewBox (e.g. y=525 for groundY=.75). Then add existing actor. All x/y are center coordinates, not top-left. Дорожное покрытие/пол точно на линии groundY. Для стоящего/едущего героя используй {type:'actor',rigId:'ID',x:.5,y:.5,scale:1,groundY:.75}; движок совместит нижнюю видимую точку с опорой. Для летящего героя groundY не нужен. Можно менять x,y,scale, fromX/toX и ракурс; не добавляй заново геометрию героя. Готовые ID: "+cast+". ":"2D: background HEX, backgroundGradient [HEX,HEX], layers 10–18. type circle(r),rect(w,h),ellipse(rx,ry),polygon(points:[[x,y],...]),path(path,viewBox,w,h),line(x1,y1,x2,y2),text(text,fontSize). x,y центр; w,h размер, 0..1; polygon локальные точки 0..1 с x,y,w,h; path локальный viewBox 0 0 100 100; color HEX. Движение: fromX/toX,fromY/toY,fromScale/toScale,fromRotation/toRotation,easing smooth. Можно создать type rig с rigId и layers (дочерние x,y относительно центра группы), вложенные rig, cycle в секундах, keys [{t:0,rotation:0},{t:1,rotation:360}]. "+(pilot?"Детальная векторная сцена: background HEX, layers. Для сложных контуров type svg, svg: строка <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'>, геометрия g/path/circle/ellipse/rect/line/polygon, fill/stroke, никаких скриптов или ссылок. Подвижные прямые группы g id, tracks [{id:'wheel1',pivot:[cx,cy],cycle:1,keys:[{t:0,rotation:0},{t:1,rotation:360}]}]. SVG в слое x,y,w,h. ":"");
      const schema3d=(sirenaMouseMechanismEligible(options)||mechanismRegistry.size)?
        "3D EXPLAINER: один type:mechanism — готовая условная компьютерная мышь. {type:'mechanism',mechanismId:'mouse',family:'opticalMouse',palette:{shell:'#c9d6da',accent:'#328ca2',board:'#31735d'},size:1,position:[0,0,0],rotation:[0,0,0],fromExplode:0,toExplode:1,action:'idle',focus:'none',labels:'ru'}. fromExplode/toExplode 0=собрана,1=разнесена; action idle/scroll/click/track (click только при 0, track лишь условная индикация открытого датчика; sensor/battery/circuit при разнесении ≥ .62), focus none/sensor/circuit/battery/scroll/click, labels none/ru/en. Не рисуй детали заново и не выдумывай точную электронику/модель. Плавная сборка → разнесение → акцент на одном рабочем элементе; камера держит целиком мышь и поднятые части. environment terrain:false, studio:true, нейтральный skyColor, camera fromPosition/toPosition/fromTarget/toTarget,fov (например [4,4,7], target [0,1.5,0], fov 42); lights. Не нужно 8–16 примитивов. "+sirenaMechanismCastPrompt(mechanismRegistry):
        "3D: objects 8–16, type box/sphere/cylinder/cone/torus/plane/tree/rock/mountain, bench/streetLamp/gardenTree/facade (опора y=0); position,scale,rotation (радианы), fromPosition/toPosition,fromRotation/toRotation,color. environment skyColor,horizonColor,groundColor,terrain,weather; camera fromPosition/toPosition/fromTarget/toTarget,fov. "+
        (sirenaBlockActorEligible(options)||threeRegistry.size?"Для человека в Roblox истории обязательно type:character: {type:'character',actorId:'hero',appearance:{skin:'#dba47d',shirt:'#4d777e',pants:'#34445a',hair:'#513828',accent:'#efb45d',outfit:'hoodie'},height:2.4,fromPosition:[0,0,0],toPosition:[0,0,2],motion:'walk'}. Это готовый сочленённый герой; не добавляй отдельные части тела. motions idle/walk/wave/surprise/point, outfit hoodie/workwear/casual. Только плоский environment.terrain=false. walk смотрит по маршруту, скорость до ~1.35 длины модели за 2.4 сек; остальные motion без переноса, rotation [0,угол,0]. Камера shot full/medium/close, в портрете full весь герой занимает минимум 22% высоты и не выходит за края. Камера следует за действием, например [3,2.3,5] target [0,1.1,0]; не дублируй субъекта. "+sirenaBlockCastPrompt(threeRegistry):"")+" lights. ";
      let prompt=prefix+(mode==="3d"?"":compactMotion?(compactInterface?sirenaInterfaceCompactPrompt(motionStyle):sirenaKineticCompactPrompt(options)):motionStyle?sirenaMotionDesignPrompt(motionStyle)+" 2D background HEX, backgroundGradient [HEX,HEX]; layers 1–40, type text/rect/w/h/radius, circle/r, ellipse/rx/ry, polygon normalized local points, path SVG path/viewBox/w/h, line x1/y1/x2/y2, rig/layers with relative child positions. x/y normalized center except text alignment. from/toX/Y, from/toScale, from/toOpacity, keys and easing smooth.":schema2d)+(mode==="2d"?"":schema3d)+
        (motionStyle?"Выдерживай смысловую иерархию; финальное состояние должно читаться. ":"Ясный силуэт героя из связанных частей, согласованное движение, фон и глубина, без эмодзи и одиночных примитивов. ")+(options.captions&&(!compactMotion||compactInterface)?"Optional scene caption (max 80 chars) in the language of the brief; do not duplicate on-screen UI copy. ":"")+
        (references?"Референсы: "+references+". ":"")+"\nЗамысел пользователя: "+options.idea;
      if(stickStyle){
        prompt+="\nStick actor: optional {type:'stickActor',rigId:'hero',x:.22,groundY:.76,size:.36,action:'walk',steps:2,face:1,color:'#24303A'}. Five actions idle/hesitate/reach/celebrate/walk, steps 1–3, face -1/+1, groundY .2–.95, size .15–.70; world walk displacement steps*.29*size*short edge. Repeat rigId with same size/colors across shots and change action; other text/rect/path layers build an original metaphor. Keep actor endpoints in frame and use a consistent level floor.";
      }
      if(mode==="3d"&&["3D Explainer","3D Render Animation"].includes(sirenaContentCanonicalStyle(options.style))){
        prompt+="\nFor an indoor product or mechanism scene, optionally set environment {terrain:false,studio:true,studioPreset:'product' or 'explainer',skyColor:'#101820',groundColor:'#30363b'} and omit lights to use coherent procedural studio reflections. Object material: roughness 0..1, metalness 0..1. Do not force studio on outdoor or natural scenes.";
      }
      const sculptureTextOnly=!(request.attachmentData?.length||request.largeAttachmentRefs?.length||options.videoReferenceFrames||references);
      const sculptureEligible=!marbleIntent&&mode==="3d"&&sirenaSculptureEligible({...options,sculptureTextOnly});
      if(sculptureEligible)prompt+="\n"+sirenaSculptureSchemaPrompt();
      const compactSculpture=sculptureEligible&&parts.length===1&&requested.length===1;
      const handoffPrompt=handoffIntent?sirenaHandoffPrompt(options,handoffIntent,duration):"";
      const toonPrompt=toonIntent?sirenaToonCompactPrompt(options,toonIntent,duration):"";
      const hybridSpec=mode==="mixed"&&!experimental&&parts.length===1?sirenaHybridContract({...options,sculptureTextOnly}):null;
      const hybridPrompt=hybridSpec?sirenaHybridCompactPrompt(options,hybridSpec,duration):"";
      const compactGear=mode==="3d"&&!experimental&&parts.length===1&&sirenaGearMechanismEligible({...options,sculptureTextOnly});
      const pumpIntent=mode==="3d"&&!experimental&&parts.length===1?sirenaWaterPumpIntent({...options,sculptureTextOnly}):null;
      const pumpPrompt=pumpIntent?sirenaWaterPumpPrompt(options,pumpIntent,duration):"";
      const gearPrompt=compactGear?sirenaGearCompactPrompt(options,options.format,duration):"";
      const povIntent=mode==="3d"&&parts.length===1?sirenaPovCorridorIntent({...options,sculptureTextOnly}):null;
      const lightIntent=mode==="3d"&&!experimental&&parts.length===1?sirenaPovLightIntent({...options,sculptureTextOnly}):null;
      const lightPrompt=lightIntent?sirenaPovLightPrompt(options,lightIntent,duration):"";
      const povPrompt=povIntent?sirenaPovCorridorPrompt(options,options.format,duration,povIntent):"";
      const compactSculpturePrompt=compactSculpture?buildSirenaCompactSculpturePrompt(options.idea,options.format,requested[0],options.captions):"";
      if(!compactMotion)prompt=guidedPrompt(prompt);
      const kineticShot=kineticSequence?.groups[index];
      if(kineticShot)prompt=sirenaKineticSequencePrompt(kineticShot,kineticSequence,options.format,index,kineticVisual);
      if(interfaceFlow)prompt=sirenaInterfaceFlowPrompt(interfaceFlow,options.format);
      if(reactionIntent)prompt=sirenaCartoonReactionPrompt(reactionIntent,options.format);
      if(marbleIntent)prompt=sirenaMarbleLoopPrompt(marbleIntent,options.format);
      if(stickProgress)prompt=sirenaStickProgressPrompt(stickProgress,options.format);
      if(prompt.length>7700)throw Error("Идея и контекст слишком длинные для планирования сцен. Сократи описание.");
      let parsed,reason="",rateLimited=false,permanent=false,transientFailures=0;
      async function validateCandidate(response,allowSpeech=false){
        
        const candidate=parseSirenaShotPlan(response.reply,requested,{...options,suggestSpeech:allowSpeech,sculptureTextOnly,kineticShot,cartoonReactionTextOnly:!request.attachments?.length,marbleTextOnly:!request.attachments?.length,stickProgressTextOnly:!request.attachments?.length},mode,width,height,registry,planned.reduce((sum,s)=>sum+s.duration,0),threeRegistry,mechanismRegistry);
        for(const scene of candidate.scenes){await prepareSirenaVectorArt(scene);if(reactionIntent)checkSirenaCartoonReactionRaster(scene,width,height);alignSirenaGroundedRigs(scene,width,height);checkSirenaRigPreview(scene,width,height,{strict:pilot||!!stickProgress});if(characterPilot)checkSirenaCharacterQuality(scene,width,height,{motion,approvedIds:artistScene?new Set(registry.keys()):null});if(scene.objects?.some(o=>o.type==="character"))await checkSirenaThreeActorFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="hybridActor"))await checkSirenaHybridFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="toonBeat"))await checkSirenaToonFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="handoff"))await checkSirenaHandoffFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="mechanism"))await checkSirenaMechanismFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="sculpture"))await checkSirenaSculptureFraming(scene,width,height,signal);if(marbleIntent)await checkSirenaMarbleLoopFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="povCorridor"))await checkSirenaPovFraming(scene,width,height,signal);if(scene.objects?.some(o=>o.type==="povLightSwitch"))await checkSirenaPovLightFraming(scene,width,height,signal);}
        if(parts.length===1&&sirenaMouseNeedsDemo(options)&&!sirenaMouseHasDemo(candidate.scenes))throw Error("В объяснении покажи разнесение внутренних деталей или осмысленное действие механизма, а не только неподвижный корпус.");
        signal.throwIfAborted();return candidate;
      }
      for(let attempt=0;attempt<2;attempt++){
        signal.throwIfAborted();
        progress(attempt?"Повторяю план сцены":"Планирую сцену",index+1,parts.length);
        try{
          const response=await requestPlan({
            requestMessage:stickProgress?prompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,100):""):marbleIntent?prompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,100):""):reactionIntent?prompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,100):""):interfaceFlow?prompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,100):""):kineticShot?prompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,100):""):handoffIntent?handoffPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):toonIntent?toonPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):hybridSpec?hybridPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):lightIntent?lightPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):povIntent?povPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):pumpIntent?pumpPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):compactGear?gearPrompt+(attempt?" Retry: "+sirenaVideoErrorText(reason,120):""):compactSculpture&&attempt===0?compactSculpturePrompt:prompt+(attempt?"\nПовтор: "+sirenaVideoErrorText(reason,120)+". Ровно одна сцена в компактном JSON. Только разрешённые типы из схемы, без пояснений.":""),
            ...(options.suggestSpeech&&attempt===0?{videoPlanSpeech:true}:{}),
            ...(marbleIntent||compactMotion||handoffIntent||toonIntent||hybridSpec||compactGear||pumpIntent||lightIntent||povIntent&&!experimental||compactSculpture&&attempt===0?{compactVideoPlan:true}:{}),
            attachmentData:index===0&&!(pilot&&registry.size)?request.attachmentData:[],history:[],requestOptions,videoPlan:true,videoSceneCount:1,videoPlanRetry:attempt>0,
            signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])
          });
          signal.throwIfAborted();
          parsed=await validateCandidate(response,options.suggestSpeech&&attempt===0);
          break;
        }catch(error){
          signal.throwIfAborted();
          reason=sirenaVideoErrorText(error);
          const failure=sirenaVideoPlanFailure(error);
          rateLimited=failure.rateLimited;permanent=failure.permanent;if(failure.transient)transientFailures++;
          // No retry (or further scene requests) after an explicit quota or
          // configuration/auth failure. Good earlier scenes remain usable.
          if(permanent)break;
          if(attempt===0)panelNotice("План сцены "+(index+1),"Повтор после сбоя: "+reason.slice(0,100),"status");
        }
      }
      // A single compact salvage call is scoped to the failed five-second
      // character pilot. No cast -> no synthetic filler; rate/auth/setup
      // failures and Stop never trigger this route. An approved artist is
      // more useful than burning another provider request.
      if(!parsed&&characterPilot&&!artistScene&&!planned.length&&!permanent&&transientFailures===2){
        const compactPrompt=guidedPrompt('RESCUE PLAN. Return strict JSON, one scene, no Markdown: {"scenes":[{"background":"#9daec1","layers":[{"type":"rig","rigId":"hero","x":0.5,"y":0.5,"layers":[]}]}]}. Build one recognizable connected character with at least 6 distinct visible shapes (e.g. ellipse, path, polygon, line; x/y relative to rig center, widths/heights 0..1). Use 2–4 background shapes, no SVG/code. Apply style guidance only with this compact rig schema. Each shape must contain valid geometry; do NOT leave empty layers. '+(motion?'Show clear movement with fromX/toX or visible wheels/limbs keys [{"t":0,"rotation":0},{"t":1,"rotation":360}] and cycle:1. ':'')+'Frame '+options.format+', style '+(options.style||"2D")+'. '+(options.captions?'Optional caption in the user language. ':'')+(references?'References: '+references+'. ':'')+'Idea: '+options.idea);
        if(compactPrompt.length<=7700){
          signal.throwIfAborted();progress("Резервный компактный план",index+1,parts.length);
          try{
            const response=await requestPlan({requestMessage:compactPrompt,attachmentData:request.attachmentData||[],history:[],requestOptions:{...requestOptions,provider:experimental||"groq"},videoPlan:true,videoSceneCount:1,videoPlanRetry:false,signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])});
            parsed=await validateCandidate(response);job.salvageDraft=true;
          }catch(error){signal.throwIfAborted();reason=sirenaVideoErrorText(error);const failure=sirenaVideoPlanFailure(error);rateLimited=failure.rateLimited;permanent=failure.permanent;}
        }
      }
      if(!parsed){
        const detail=(rateLimited?"Лимит провайдера исчерпан. ":"Не удалось получить план сцены "+(index+1)+" из "+parts.length+". ")+reason;
        if(!planned.length){
          if(characterPilot&&artistScene){
            const draft=await buildSirenaCharacterDraft(artistScene,duration,width,height,fps,quality,motion);
            signal.throwIfAborted();planned.push(draft);sources.push(index+1);job.characterDraft=true;job.characterDraftReason=detail;
            panelNotice("Черновик персонажа","Режиссёрский план не получен. Показываем сохранённого персонажа на нейтральном фоне, без нового сюжета.");
            break;
          }
          throw Error(detail);
        }
        if(!kineticSequence&&!permanent&&job.recoveredScenes.length<2){
          try{
            const source=sources.at(-1),previous=planned[source-1];
            const continuation=buildSirenaContinuityShot(previous,duration,width,height,fps,quality);
            if(continuation.objects?.some(o=>o.type==="character"))await checkSirenaThreeActorFraming(continuation,width,height,signal);
            if(continuation.objects?.some(o=>o.type==="mechanism"))await checkSirenaMechanismFraming(continuation,width,height,signal);
            if(continuation.objects?.some(o=>o.type==="sculpture"))await checkSirenaSculptureFraming(continuation,width,height,signal);
            planned.push(continuation);sources.push(source);
            job.recoveredScenes.push({scene:index+1,source,reason:detail});
            panelNotice("Упрощённая сцена "+(index+1),"Продолжены объекты и движение сцены "+source+"; новый сюжет не сгенерирован. Причина: "+detail);
            continue;
          }catch(error){
            signal.throwIfAborted();
            reason=sirenaVideoErrorText(error);
          }
        }
        // If continuation cannot be produced or quota is exhausted, render
        // only validated shots. No synthetic filler and no more API calls.
        job.partial=true;job.partialReason=detail;
        expectedDuration=planned.reduce((sum,scene)=>sum+scene.duration,0);
        break;
      }
      planned.push(parsed.scenes[0]);sources.push(index+1);if(options.suggestSpeech)speechSuggestions.push(parsed.speech||"");registry=parsed.registry;threeRegistry=parsed.threeRegistry;mechanismRegistry=parsed.mechanismRegistry;
      // Prefer the provider's compact scene summary but keep continuity if
      // one response omitted it rather than silently resetting the style.
      if(kineticShot)kineticVisual=parsed.scenes[0].kineticSequenceStyle;
      else continuity=parsed.continuity||continuity;
    }
    if(characterPilot&&!job.characterDraft&&!job.salvageDraft&&planned.length===1){
      let critique=null;
      try{
        progress("Визуальная проверка сцены");
        critique=await reviewSirenaPilotScene(planned[0],options,width,height,signal);
      }catch(error){
        signal.throwIfAborted();
        job.reviewState="unavailable";
        panelNotice("Визуальная проверка недоступна","Проверены геометрия и движение; соответствие идее не подтверждено визуальной моделью. Ролик отмечен как черновик.");
      }
      if(critique?.verdict==="revise"&&kitSpec&&sirenaKitFramingIssue(critique.issue)){
        // No additional drawing/model call: locally reframe the same
        // character and check it once more. A second rejection still stops.
        try{
          const repairedSpec=reframeSirenaSingleActorKit(kitSpec,critique.issue);
          if(repairedSpec){
            const repairPlan=JSON.stringify({scenes:[{layers:[{type:"kit",spec:repairedSpec}]}]});
            const repair=parseSirenaKitResponse(repairPlan,options,width,height,fps,quality);
            await prepareSirenaVectorArt(repair.scene);checkSirenaRigPreview(repair.scene,width,height,{strict:true});checkSirenaCharacterQuality(repair.scene,width,height,{motion});checkSirenaKitComponents(repair.scene,width,height);
            signal.throwIfAborted();progress("Исправляю композицию");
            panelNotice("Повторная проверка","Сохраняю героя и движение, корректирую размер и положение в кадре.","status");
            const second=await reviewSirenaPilotScene(repair.scene,options,width,height,signal);
            signal.throwIfAborted();
            if(second.verdict==="pass"){planned[0]=repair.scene;kitSpec=repair.spec;}
            critique=second;
          }
        }catch(error){signal.throwIfAborted();panelNotice("Исправление не подтверждено","Не удалось подтвердить исправленную композицию; исходная оценка сохранена.","status");}
      }
      if(critique?.verdict==="revise"){
        panelNotice("Проверяющий отклонил сцену",critique.issue,"error");
        try{showSirenaReviewPreview(output,critique.contact);}catch(_){}
        throw Error("Визуальная проверка выявила недочёты: "+critique.issue+". Видео не было отрендерено.");
      }
      if(critique?.verdict==="pass"){job.reviewState="pass";panelNotice("Визуальная проверка","Проверяющая модель подтвердила соответствие пробных кадров запросу.","status");}
    }
    if(kineticSequence){
      const checked=validateSirenaKineticSequenceFinal(planned,kineticSequence,job.partial);job.kineticCopyCount=checked.count;
      if(job.partial)panelNotice("Сохранён только проверенный текст",checked.count+" из "+checked.total+" фраз. Недостающие фразы не заменены повтором.");
      else panelNotice("Порядок текста проверен",checked.count+" фраз совпадают с исходной последовательностью; визуальная модель результат не оценивала.","status");
    }
    if(!job.partial&&sirenaMouseNeedsDemo(options)&&!sirenaMouseHasDemo(planned))throw Error("План не показывает внутренние детали или действие мыши; видео не выдано за объяснение.");
    if(stickProgress)panelNotice("Результат сравнения проверен","Контакт рук, устойчивость и две последовательные установки кубиков проверены. Это оригинальный 2D-черновик, художественная оценка не выполнена.","status");
    if(marbleIntent)panelNotice("Цикл проверен","Круг, контакт и вращение построены из выбранной моделью палитры и настроек. Это условная декоративная анимация; художественная оценка не выполнена.","status");
    if(reactionIntent)panelNotice("Реакция проверена","Модель выбрала параметры оригинального векторного набора. Проверены контакт мяча, опора героя и порядок мимики; художественная оценка не выполнена.","status");
    if(interfaceFlow)panelNotice("Два действия проверены","Сохранены пять дословных подписей, две цели нажатия и последовательность экранов. Это оригинальный анимированный макет, не реальное приложение; художественная оценка не выполнена.","status");
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="mechanism"))){
      job.mechanismDraft=true;
      panelNotice("Условная 3D-сборка",planned.some(scene=>scene.objects?.some(o=>o.family==="waterPump"))?"Модель выбрала упрощённый разрез ручного водяного насоса. Показаны изменение объёма камеры и поочерёдное открытие клапанов; это не технический чертёж или расчёт. Художественная оценка не выполнена.":planned.some(scene=>scene.objects?.some(o=>o.family==="gearTrain"))?"Модель выбрала учебную зубчатую передачу. Показано условное зацепление и отношение скоростей, не инженерный чертёж или точная геометрия зубьев. Художественное соответствие не проверено.":"Модель выбрала сцены, двигатель сохраняет детали и проверяет кадр. Это упрощённая схема компьютерной мыши, не точная электроника и не визуально проверенный фильм.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="sculpture"))){
      job.sculptureDraft=true;
      panelNotice("Процедурная скульптура","Модель выбрала форму, материалы и движение; проверены геометрические границы и выборка кадрирования. Художественное соответствие идее визуальной моделью не проверено.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="handoff"))){
      job.blockActorDraft=true;panelNotice("Передача предмета","Модель выбрала двух героев, окружение, время передачи и реакцию. Проверены выборки контакта рук, опоры и кадрирования. Это процедурный черновик без художественной оценки.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="toonBeat"))){
      job.blockActorDraft=true;panelNotice("Короткая 3D-сценка","Модель выбрала героя, реквизит и камеру; локальная анимация строит ожидание, действие и реакцию. Это процедурный черновик, художественная оценка не выполнена.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="hybridActor"))){
      job.blockActorDraft=true;
      panelNotice("Пространственная 2D-сцена","Модель выбрала облик и простое действие; персонаж — плоская иллюстрация внутри настоящего 3D-окружения, с проверкой кадрирования. Это процедурный черновик, а не копия чужого стиля.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="povLightSwitch"))){
      job.povDraft=true;panelNotice("POV: включение лампы","Модель выбрала комнату, материалы, свет и время нажатия. Проверены выборки контакта руки, кнопки и появления света после нажатия. Это процедурный черновик, художественная оценка не выполнена.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="povCorridor"))){
      job.povDraft=true;
      panelNotice("POV от первого лица","Модель выбрала окружение, материалы и движение. Камера на уровне глаз; дверная петля и контакт руки проверены по выборке геометрии. Это один процедурный тест, не оценённый визуальной моделью сюжетный фильм.","status");
    }
    if(planned.some(scene=>scene.objects?.some(o=>o.type==="character"))){
      job.blockActorDraft=true;
      panelNotice("Связный 3D-персонаж","Сохранены облик, опора и проверенная выборка кадрирования. Визуальная модель не проверяла сходство с замыслом; это процедурный черновик, не универсальная 3D-генерация.","status");
    }
    const visualDraft=pilot&&!registry.size&&!job.templateDraft;
    if(visualDraft)panelNotice("Визуальный черновик","Модель не создала стабильного персонажа; итог требует доработки.");
    if(options.reviewPlan){
      // Unsupported rescue, partial and special routes must not silently
      // auto-render when this user has specifically requested review.
      if(visualDraft||job.partial||job.recoveredScenes.length||job.characterDraft||job.salvageDraft||job.templateDraft||
        job.kineticSequence||job.interfaceFlow||job.cartoonReaction||job.stickProgress||job.mechanismDraft||job.sculptureDraft||job.povDraft||job.blockActorDraft||
        planned.some(scene=>scene.motionDesignCompiled||scene.interfaceDesignCompiled))
        throw Error("Для полученного специального или неполного плана проверка пока недоступна. Видео не запущено; идея сохранена.");
      signal.throwIfAborted();
      progress("Ожидаю проверки плана");
      // Never expose editable scene objects to the review UI. The optional
      // callback draws only from this closed-over validated ordinary plan.
      const preview=seconds===15&&sirenaContentCanonicalStyle(options.style)==="2D Cartoon Animation"&&
        !options.suggestSpeech&&!options.narrationId&&!options.narrationName&&!options.references?.length&&!options.videoReferenceFrames&&
        !request.attachments?.length&&!request.attachmentData?.length&&!request.largeAttachmentRefs?.length&&
        sirenaPlanFramePreviewEligible(planned,width,height,fps,quality)?
        previewSignal=>renderSirenaPlanMidpointFrames(planned,width,height,fps,quality,previewSignal):null;
      const approved=await request.confirmPlan(sirenaPlanReviewSummary(planned),options.suggestSpeech?Object.freeze(speechSuggestions.slice()):null,preview);
      signal.throwIfAborted();
      if(options.suggestSpeech&&approved?.narration instanceof File){
        const blob=approved.narration;
        if(blob.type!=="audio/wav"||blob.size>1000000)throw Error("Неподдерживаемая локальная озвучка.");
        narrationDuration=await sirenaReadNarrationDuration(blob,signal);signal.throwIfAborted();
        if(!sirenaNarrationFitsDuration(narrationDuration,seconds))throw Error(sirenaNarrationTooLongMessage(narrationDuration,seconds));
        localNarration=blob;options.voice=true;
        panelNotice("Локальная озвучка","Один утверждённый текст, "+narrationDuration.toFixed(1)+" сек. Без привязки слов к сценам и без изменения подписей.","status");
      }else if(approved===true){if(options.suggestSpeech)options.voice=false;}
      else throw new DOMException("План отменён. Видео не создано.","AbortError");
    }
    job.preferNative=sirenaNativeStandalonePlanEligible(options,seconds,parts,quality,planned,job,visualDraft);
    const ids=[];
    for(const [i,scene] of planned.entries()){
      signal.throwIfAborted();
      progress("Рендер сцены",i+1,planned.length);
      ids.push(await execute("video_render",{width,height,fps,quality,filename:planned.length===1?singleShotFilename():"segment_"+(i+1)+".mp4",scenes:[scene]}));
    }
    let pendingIds=ids;
    // Each concat call has bounded memory and at most eight local files. Longer
    // projects use a reduction tree; only the full-duration MP4 may be final.
    let round=0;
    while(pendingIds.length>1){
      signal.throwIfAborted();
      const next=[];
      for(let i=0;i<pendingIds.length;i+=8){
        const group=pendingIds.slice(i,i+8);
        if(group.length===1){next.push(group[0]);continue;}
        progress("Сборка MP4");
        next.push(await execute("ffmpeg_process",{operation:"concat",inputs:group,quality:"high",output:pendingIds.length<=8?(job.partial?"sirena_partial.mp4":"sirena.mp4"):"join_"+round+"_"+i+".mp4"}));
      }
      pendingIds=next;round++;
    }
  }
  async function execute(name,args,payload={}){
    signal.throwIfAborted();
    const toolSignal=AbortSignal.any([signal,AbortSignal.timeout(quality==="auto"?240000:600000)]),ui=job.ui;
    let id,reason;
    await handleMultiAiToolRequest({type:"tool_request",name,arguments:args,agent:"sirena-local"},{
      ...ui,payload,gateId:"animations-local",videoJob:job,signal:toolSignal,
      // The media bridge normally calls a file «Готовое видео». Keep draft
      // labels honest on the actual download card, not just the status line.
      addArtifact:(title,...args)=>ui.addArtifact(job.geoRoute?"Карта из локальных геоданных":job.characterDraft?"Черновик персонажа":job.salvageDraft?"Упрощённый видеочерновик":job.templateDraft?"Сцена из 2D-набора":job.cartoonReaction?"2D-черновик реакции":job.marbleLoop?"3D-черновик декоративного цикла":job.stickProgress?"2D-черновик сравнения действий":job.reviewState==="unavailable"?"Видеочерновик без визуальной проверки":job.partial?"Частичный видеочерновик":job.recoveredScenes.length?"Видеочерновик":job.mechanismDraft?"Условная 3D-схема (черновик)":job.sculptureDraft?"Процедурная 3D-анимация (черновик)":job.povDraft?"POV-черновик (без визуальной проверки)":job.blockActorDraft?"3D-видеочерновик без визуальной проверки":title,...args),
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
