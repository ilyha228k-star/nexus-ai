"use strict";
// A bounded declarative scene graph. All positions are fractions of the full
// frame, relative to the parent pivot. No generated scripts are evaluated.
function sirenaRigPose(node,progress,seconds,local=false){
  const n=(v,d)=>Number(v??d),lerp=(a,b,t)=>a+(b-a)*t,clamp=t=>Math.max(0,Math.min(1,t));
  const start=n(node.start,0),end=n(node.end,1);
  if(progress<start||progress>end)return null;
  let t=end>start?clamp((progress-start)/(end-start)):1;
  if(node.easing==="smooth")t=t*t*(3-2*t);
  const base={x:lerp(n(node.fromX,n(node.x,local?0:.5)),n(node.toX,n(node.x,local?0:.5)),t),y:lerp(n(node.fromY,n(node.y,local?0:.5)),n(node.toY,n(node.y,local?0:.5)),t),rotation:lerp(n(node.fromRotation,n(node.rotation,0)),n(node.toRotation,n(node.rotation,0)),t),scale:lerp(n(node.fromScale,n(node.scale,1)),n(node.toScale,n(node.scale,1)),t),opacity:lerp(n(node.fromOpacity,n(node.opacity,1)),n(node.toOpacity,n(node.opacity,1)),t)};
  const keys=node.keys;
  if(!Array.isArray(keys)||!keys.length)return base;
  const cycle=n(node.cycle,0),time=seconds+n(node.phase,0),at=cycle>0?((time%cycle)+cycle)%cycle/cycle:clamp(progress);
  for(const field of ["x","y","rotation","scale","opacity"]){
    const track=keys.filter(k=>k[field]!==undefined);if(!track.length)continue;
    let a=track[0],b=track.at(-1);
    if(at<=a.t)b=a;else if(at>=b.t)a=b;else for(let i=1;i<track.length;i++){if(track[i].t>=at){a=track[i-1];b=track[i];break;}}
    let p=a===b?0:clamp((at-a.t)/(b.t-a.t));if(node.easing==="smooth")p=p*p*(3-2*p);
    base[field]=lerp(Number(a[field]),Number(b[field]),p);
  }
  return base;
}
function validateSirenaRigMotion(node){
  for(const field of ["cycle","phase","scale"]){if(node[field]!==undefined&&(!Number.isFinite(Number(node[field]))||Number(node[field])<0||Number(node[field])>360))throw Error("Некорректный параметр движения "+field);}
  if(node.cycle!==undefined&&Number(node.cycle)<.1)throw Error("Цикл должен занимать не менее 0.1 сек.");
  if(node.keys===undefined)return;
  if(!Array.isArray(node.keys)||node.keys.length<2||node.keys.length>16)throw Error("Дорожка должна содержать 2–16 ключевых кадров.");
  let last=-1;for(const key of node.keys){
    if(!key||typeof key!=="object"||!Number.isFinite(key.t)||key.t<0||key.t>1||key.t<=last)throw Error("Ключевые кадры должны идти по времени 0..1.");last=key.t;
    for(const field of ["x","y","rotation","scale","opacity"]){if(key[field]===undefined)continue;const v=key[field];if(!Number.isFinite(v)||Math.abs(v)>10000||(field==="scale"&&(v<.01||v>20))||(field==="opacity"&&(v<0||v>1)))throw Error("Некорректный ключевой кадр "+field);}
  }
}
function advanceSirenaRigPhase(node,seconds){
  if(node.cycle)node.phase=((Number(node.phase||0)+seconds)%node.cycle+node.cycle)%node.cycle;
  for(const track of node.tracks||[])advanceSirenaRigPhase(track,seconds);
  for(const child of node.layers||[])advanceSirenaRigPhase(child,seconds);
  return node;
}
// Reusable character definitions live only in this video job. Actor instances
// can change framing, not geometry, the cast or child identity.
function adaptSirenaRigTree(node,depth=0){
  if(!node||typeof node!=="object"||depth>4)throw Error("Некорректная структура персонажа.");
  const copy={...node};
  if(copy.type==="shape"&&["circle","ellipse","rect","line","polygon","path","text"].includes(copy.shape))copy.type=copy.shape;
  for(const motion of [copy.animation,copy.motion])if(motion&&typeof motion==="object"&&!Array.isArray(motion))for(const k of ["fromX","toX","fromY","toY","fromScale","toScale","fromRotation","toRotation","fromOpacity","toOpacity","easing","cycle","phase","keys"])if(copy[k]===undefined&&motion[k]!==undefined)copy[k]=motion[k];
  delete copy.animation;delete copy.motion;
  if(copy.type==="rig"){
    if(!Array.isArray(copy.layers)||!copy.layers.length||copy.layers.length>48)throw Error("Некорректная структура частей персонажа.");
    copy.layers=copy.layers.map(child=>adaptSirenaRigTree(child,depth+1));
  }
  return copy;
}
function resolveSirenaRigLayers(layers,registry,elapsed=0){
  const next=new Map(registry),seen=new Set();
  const resolved=layers.map(raw=>{
    const layer=raw?.type==="rig"?adaptSirenaRigTree(raw):raw;
    if(layer?.type==="actor"){
      const id=String(layer.rigId||""),original=next.get(id);
      if(!original||seen.has(id))throw Error("Неизвестный или повторный персонаж: "+id);
      seen.add(id);const clone=structuredClone(original);
      // Reset first shot's root path, then use the current shot's camera staging.
      for(const k of ["fromX","toX","fromY","toY","fromRotation","toRotation","fromScale","toScale","fromOpacity","toOpacity","keys","cycle","phase","start","end","groundY"])delete clone[k];
      for(const k of ["x","y","rotation","scale","opacity","fromX","toX","fromY","toY","fromRotation","toRotation","fromScale","toScale","easing","keys","cycle","phase","groundY"])if(layer[k]!==undefined)clone[k]=layer[k];
      return advanceSirenaRigPhase(clone,elapsed);
    }
    if(layer?.type==="rig"&&layer.rigId!==undefined){
      const id=String(layer.rigId);if(!/^[a-zA-Z0-9_-]{1,32}$/.test(id)||next.has(id)||next.size>=4)throw Error("Некорректный или повторно определённый rigId.");
      seen.add(id);next.set(id,structuredClone(layer));
    }
    return layer;
  });
  return {layers:resolved,registry:next,seen};
}
// Lightweight animatic gate: sample the actual renderer before encoding, and
// reject a cast member that is invisible or lost outside the shot. This is a
// framing check, not an AI judgment of artistic quality.
function measureSirenaRigBounds(rig,progress,seconds,width,height){
  const canvas=document.createElement("canvas"),factor=240/Math.max(width,height);canvas.width=Math.max(1,Math.round(width*factor));canvas.height=Math.max(1,Math.round(height*factor));
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Не удалось проверить персонажа.");
  try{
    // Keep export-coordinate font/stroke geometry even in this cheap mask.
    ctx.scale(w/width,h/height);
    drawSirena2DLayer(ctx,rig,progress,width,height,seconds);
    const pixels=ctx.getImageData(0,0,w,h).data;let count=0,minX=w,minY=h,maxX=-1,maxY=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[(y*w+x)*4+3]>128){count++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
    return {visible:count>w*h*.0015,painted:count,top:minY/h,bottom:(maxY+1)/h,left:minX/w,right:(maxX+1)/w};
  }finally{canvas.width=canvas.height=1;}
}
function checkSirenaRigPreview(scene,width,height,{strict=false}={}){
  const rigs=(scene.layers||[]).filter(n=>n.type==="rig"&&n.rigId);if(!rigs.length)return;
  for(const rig of rigs){let visible=0,clipped=0;
    for(const t of [.05,.5,.95]){
      const b=measureSirenaRigBounds(rig,t,t*scene.duration,width,height);
      if(b.visible){visible++;if(b.left<.008||b.right>.992||b.top<.008||b.bottom>.992)clipped++;}
    }
    if(visible<2)throw Error("Персонаж "+rig.rigId+" исчезает из кадра. Исправь положение/размер.");
    if(strict&&clipped>1)throw Error("Персонаж "+rig.rigId+" обрезан краем кадра. Уменьши масштаб или исправь позицию.");
  }
}
// Optional explicit director anchor: align the actual visible bottom of a
// grounded character with the road/floor rather than guessing from its center.
function alignSirenaGroundedRigs(scene,width,height){
  for(const rig of (scene.layers||[]).filter(n=>n.type==="rig"&&n.rigId&&n.groundY!==undefined)){
    const ground=Number(rig.groundY);if(!Number.isFinite(ground)||ground<.15||ground>.98)throw Error("Некорректная линия контакта с землёй.");
    const b=measureSirenaRigBounds(rig,.5,scene.duration*.5,width,height);
    if(!b.visible)throw Error("Не удалось определить опору персонажа.");
    const delta=ground-b.bottom;if(Math.abs(delta)>.4)throw Error("Персонаж слишком далеко от опоры.");
    for(const key of ["y","fromY","toY"]){if(rig[key]!==undefined)rig[key]=Number(rig[key])+delta;}
    if(rig.y===undefined)rig.y=.5+delta;
    if(Array.isArray(rig.keys))for(const key of rig.keys)if(key.y!==undefined)key.y+=delta;
  }
}
// Rich vector art is data, not active HTML. The restricted SVG subset has no
// scripting, events, foreignObject, external resources, fonts or CSS imports.
const sirenaSvgImages=new WeakMap();
const SIRENA_SVG_TAGS=new Set(["svg","g","path","circle","ellipse","rect","line","polygon","polyline","defs","linearGradient","radialGradient","stop"]);
const SIRENA_SVG_ATTRS=new Set(["id","viewBox","width","height","x","y","x1","y1","x2","y2","cx","cy","r","rx","ry","d","points","fill","stroke","stroke-width","stroke-linecap","stroke-linejoin","fill-rule","opacity","fill-opacity","stroke-opacity","transform","offset","stop-color","stop-opacity","gradientUnits","gradientTransform","fx","fy","fr"]);
function sanitizeSirenaVectorArt(raw){
  if(typeof raw!=="string"||raw.length>16000)throw Error("Недопустимый SVG-рисунок.");
  // Models frequently insert descriptive XML comments. Strip only complete
  // comments as inert text, while still rejecting declarations and entities.
  raw=raw.replace(/<!--[\s\S]*?-->/g,"");
  if(/<!|<\?|&/i.test(raw))throw Error("Недопустимый SVG-рисунок.");
  const ns="http://www.w3.org/2000/svg",doc=new DOMParser().parseFromString(raw,"image/svg+xml"),root=doc.documentElement;
  if(root.localName!=="svg"||root.namespaceURI!==ns||doc.querySelector("parsererror"))throw Error("SVG должен иметь корректный корневой элемент и viewBox.");
  const box=String(root.getAttribute("viewBox")||"").trim().split(/[ ,]+/).map(Number);
  if(box.length!==4||box.some(v=>!Number.isFinite(v)||Math.abs(v)>100000)||box[2]<=0||box[3]<=0)throw Error("Недопустимый viewBox SVG.");
  let count=0;const ids=new Set(),refs=[];
  function visit(node,depth){
    if(++count>120||depth>8||node.namespaceURI!==ns||!SIRENA_SVG_TAGS.has(node.localName))throw Error("Недопустимый элемент SVG.");
    if(node.localName==="defs"&&node.parentElement!==root)throw Error("SVG defs должен находиться в корне.");
    if(["linearGradient","radialGradient"].includes(node.localName)&&node.parentElement?.localName!=="defs")throw Error("Градиент должен находиться внутри defs.");
    if(node.localName==="stop"&&!["linearGradient","radialGradient"].includes(node.parentElement?.localName))throw Error("Stop должен находиться внутри градиента.");
    if(node.parentElement?.localName==="defs"&&!["linearGradient","radialGradient"].includes(node.localName))throw Error("Допускаются только градиенты SVG.");
    if(["linearGradient","radialGradient"].includes(node.parentElement?.localName)&&node.localName!=="stop")throw Error("Недопустимое содержимое градиента.");
    for(const attr of Array.from(node.attributes)){
      if(attr.name==="xmlns"&&node===root&&attr.value===ns)continue;
      const internal=/^url\(#([A-Za-z0-9_-]{1,40})\)$/.exec(attr.value);
      if(attr.namespaceURI||!SIRENA_SVG_ATTRS.has(attr.name)||attr.value.length>10000||/javascript:|data:|https?:|[<>]/i.test(attr.value)||(/url\s*\(/i.test(attr.value)&&!(internal&&["fill","stroke"].includes(attr.name))))throw Error("Недопустимый атрибут SVG.");
      if(internal&&["fill","stroke"].includes(attr.name)){refs.push(internal[1]);continue;}
      if(attr.name==="id"){if(!/^[A-Za-z0-9_-]{1,40}$/.test(attr.value)||ids.has(attr.value))throw Error("Некорректное имя части SVG.");ids.add(attr.value);}
      if(["fill","stroke","stop-color"].includes(attr.name)&&!/^(?:none|transparent|#[0-9a-f]{3,8}|[a-z]{1,20}|rgba?\([0-9.,%\s]+\))$/i.test(attr.value))throw Error("Недопустимый цвет SVG.");
    }
    for(const child of node.childNodes){if(child.nodeType===1)visit(child,depth+1);else if(child.nodeType!==3||child.textContent.trim())throw Error("SVG допускает только геометрические элементы.");}
  }
  visit(root,0);
  const gradients=new Set(Array.from(root.querySelectorAll("linearGradient[id],radialGradient[id]")).map(g=>g.getAttribute("id")));if(refs.some(id=>!gradients.has(id)))throw Error("Неизвестный локальный SVG-градиент.");
  // Fixed intrinsic size avoids allocating a maliciously huge image.
  const factor=512/Math.max(box[2],box[3]);root.setAttribute("width",String(Math.max(1,Math.round(box[2]*factor))));root.setAttribute("height",String(Math.max(1,Math.round(box[3]*factor))));
  return new XMLSerializer().serializeToString(root);
}
function validateSirenaSvgTracks(node){
  const source=sanitizeSirenaVectorArt(node.svg);if(node.tracks===undefined)return source;
  if(!Array.isArray(node.tracks)||node.tracks.length>8)throw Error("До восьми подвижных SVG-частей.");
  const root=new DOMParser().parseFromString(source,"image/svg+xml").documentElement;
  const box=root.getAttribute("viewBox").trim().split(/[ ,]+/).map(Number),used=new Set();
  for(const track of node.tracks){
    const id=track?.id;
    if(typeof id!=="string"||used.has(id)||Array.from(root.children).filter(child=>child.localName==="g"&&child.getAttribute("id")===id).length!==1)throw Error("Подвижная часть SVG должна быть уникальной группой g с id.");
    used.add(id);
    const p=track.pivot;if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<box[0]||p[0]>box[0]+box[2]||p[1]<box[1]||p[1]>box[1]+box[3])throw Error("Опора SVG должна находиться внутри viewBox.");
    validateSirenaRigMotion(track);if(!Array.isArray(track.keys))throw Error("Нет ключей движения SVG.");
  }
  return source;
}
async function decodeSirenaSvg(source){
  const image=new Image();image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(source);await image.decode();return image;
}
async function prepareSirenaVectorArt(scene){
  const walk=async node=>{
    if(node.type==="svg"&&!sirenaSvgImages.has(node)){
      const source=validateSirenaSvgTracks(node);
      if(!node.tracks?.length)sirenaSvgImages.set(node,{image:await decodeSirenaSvg(source)});
      else{
        const root=new DOMParser().parseFromString(source,"image/svg+xml").documentElement,box=root.getAttribute("viewBox").trim().split(/[ ,]+/).map(Number);
        const pieces=[];let batch=[];
        async function flush(track=null){
          if(!batch.length)return;
          const copy=root.cloneNode(false);for(const def of Array.from(root.children).filter(n=>n.localName==="defs"))copy.appendChild(def.cloneNode(true));for(const child of batch)copy.appendChild(child.cloneNode(true));
          pieces.push({image:await decodeSirenaSvg(new XMLSerializer().serializeToString(copy)),track});batch=[];
        }
        for(const child of Array.from(root.children)){
          if(child.localName==="defs")continue;
          const track=node.tracks.find(t=>t.id===child.getAttribute("id")&&child.localName==="g");
          if(track){await flush();batch.push(child);await flush(track);}else batch.push(child);
        }
        await flush();sirenaSvgImages.set(node,{pieces,box});
      }
    }
    for(const child of node.layers||[])await walk(child);
  };
  for(const layer of scene.layers||[])await walk(layer);
}
function drawSirenaSvgArt(ctx,node,w,h,progress,seconds){
  const prepared=sirenaSvgImages.get(node);if(!prepared)throw Error("SVG-рисунок не подготовлен.");
  if(prepared.image){ctx.drawImage(prepared.image,-w/2,-h/2,w,h);return;}
  const [vx,vy,vw,vh]=prepared.box;
  for(const piece of prepared.pieces){
    if(!piece.track){ctx.drawImage(piece.image,-w/2,-h/2,w,h);continue;}
    const track=piece.track,pose=sirenaRigPose(track,progress,seconds,true);if(!pose)continue;
    const px=(track.pivot[0]-vx)/vw*w-w/2,py=(track.pivot[1]-vy)/vh*h-h/2;
    ctx.save();ctx.globalAlpha*=Math.max(0,Math.min(1,pose.opacity));
    ctx.translate(px+pose.x/vw*w,py+pose.y/vh*h);ctx.rotate(pose.rotation*Math.PI/180);
    const scale=Math.max(.01,Math.min(20,pose.scale));ctx.scale(scale,scale);ctx.translate(-px,-py);
    ctx.drawImage(piece.image,-w/2,-h/2,w,h);ctx.restore();
  }
}
