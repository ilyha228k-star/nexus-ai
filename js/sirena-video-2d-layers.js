"use strict";

/*
 * Safe, declarative 2D vector layer renderer.
 * AI agents provide drawing data, never executable JavaScript.
 * Coordinates x/y are normalized to the canvas; SVG paths use a local viewBox.
 */
// Motion typography uses the same bounded scene graph as every other style.
// Cached, measured text boxes remain stable during a tween (not rewrapped each frame).
const sirenaMotionTextCache=new WeakMap();
function layoutSirenaMotionText(ctx,layer,width,height){
 const cached=sirenaMotionTextCache.get(layer);
 if(cached&&cached.width===width&&cached.height===height)return cached;
 const unit=Math.min(width,height),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const value=(v,d)=>Number.isFinite(Number(v))?Number(v):d;
 const boxWidth=width*clamp(value(layer.w,.84),.025,1),boxHeight=height*clamp(value(layer.h,.38),.02,1);
 const requested=value(layer.fontSize,unit*.085),nominal=requested>0&&requested<=1?requested*unit:requested;
 const min=Math.max(12,Math.round(unit*.026)),max=clamp(Math.floor(nominal),min,Math.max(180,Math.min(420,unit*.42)));
 const align=["left","right","center"].includes(layer.textAlign)?layer.textAlign:"center";
 const weight=/^(?:[1-9]00|normal|bold|bolder|lighter)$/.test(String(layer.fontWeight||""))?String(layer.fontWeight):"700";
 // Avoid invalid CSS font declarations from provider text. Local system fonts only.
 const family=/^[a-zA-Z0-9 ,'"-]{1,80}$/.test(String(layer.fontFamily||""))?String(layer.fontFamily):"Arial,sans-serif";
 const text=String(layer.text??"").replace(/\r\n?/g,"\n");
 const glyphs=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
 const symbols=text=>glyphs?Array.from(glyphs.segment(text),x=>x.segment):Array.from(text);
 const candidate=size=>{
  const font=weight+" "+size+"px "+family;ctx.font=font;
  const lines=[];let widest=0;
  for(const paragraph of text.split("\n")){
   let line="";
   for(const word of paragraph.trim().split(/\s+/u).filter(Boolean)){
    const test=line?line+" "+word:word;
    if(ctx.measureText(test).width<=boxWidth){line=test;continue;}
    if(line){lines.push(line);line="";}
    if(ctx.measureText(word).width<=boxWidth){line=word;continue;}
    // Exact ordered typography shrinks the font to fit whole words, rather
    // than creating a misleading mid-word break in a reading beat.
    if(layer.keepWords===true){lines.push(word);continue;}
    // Split a long unbroken token by grapheme without deleting any content.
    for(const symbol of symbols(word)){if(line&&ctx.measureText(line+symbol).width>boxWidth){lines.push(line);line=symbol;}else line+=symbol;}
   }
   lines.push(line);
  }
  for(const line of lines)widest=Math.max(widest,ctx.measureText(line).width);
  const lh=size*1.14;
  return {size,font,lines,lh,align,boxWidth,boxHeight,paintWidth:widest,fits:widest<=boxWidth+.2&&lines.length*lh<=boxHeight+.2,width,height};
 };
 let low=min,high=max,best=candidate(min);
 if(best.fits)while(low<=high){const middle=(low+high)>>1,res=candidate(middle);if(res.fits){best=res;low=middle+1;}else high=middle-1;}
 sirenaMotionTextCache.set(layer,best);return best;
}
// Compact provider-planned kinetic typography. The model chooses content and
// visual direction; the engine builds only deterministic, bounded geometry.
function sirenaKineticStaticIntent(idea){
 const instruction=String(idea||"").replace(/"[^"\r\n]*"|“[^”\r\n]*”|«[^»\r\n]*»/gu,"");
 return /без движения|неподвижн|статическ|\bstatic\b|\bstill\b|no motion/i.test(instruction);
}
function sirenaKineticExplicitPhrases(idea){
 const text=String(idea||"");
 if(!/exact(?:ly)?|verbatim|дословно|точно|точный текст/i.test(text))return [];
 return [...text.matchAll(/"([^"\r\n]+)"|“([^”\r\n]+)”|«([^»\r\n]+)»/gu)].map(m=>m[1]??m[2]??m[3]);
}
function sirenaKineticContrast(a,b){
 const luminance=color=>{
  const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
 };
 const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
function compileSirenaKineticDescriptor(spec,duration,options={}){
 const fail=reason=>{throw Error("SIRENA_MOTION_LAYOUT: "+reason);};
 const allowed=new Set(["type","v","phrases","palette","align","layout","motion","accent"]);
 if(!spec||typeof spec!=="object"||Array.isArray(spec)||spec.type!=="motionDesign"||Object.keys(spec).some(k=>!allowed.has(k))||(spec.v!==undefined&&spec.v!==1))fail("некорректные поля компактной типографики.");
 const {phrases,palette,align,layout,motion,accent}=spec;
 if(!Array.isArray(phrases)||phrases.length<1||phrases.length>4||phrases.some(t=>typeof t!=="string"||!t.trim()||t.length>96||/[\u0000-\u0009\u000b-\u001f\u007f]/u.test(t)||/<(?:\/?[a-z][^<>\n]{0,100}>|!|\?)/i.test(t)||/(?:https?:|javascript:|data:|file:|blob:|www\.)/i.test(t))||phrases.join("").length>220)fail("нужно 1–4 короткие текстовые фразы без ссылок или кода.");
 if(!Array.isArray(palette)||palette.length!==3||palette.some(c=>typeof c!=="string"||!/^#[0-9a-f]{6}$/i.test(c)))fail("palette: три цвета #RRGGBB.");
 const [background,ink,highlight]=palette;
 if(sirenaKineticContrast(background,ink)<4.5||sirenaKineticContrast(background,highlight)<4.5)fail("палитра текста имеет недостаточный контраст; выбери 2 читаемых цвета на фоне.");
 if(!["left","center","right"].includes(align)||!["stack","poster","replace"].includes(layout)||!["rise","slide","pop","none"].includes(motion))fail("неизвестный layout, align или motion.");
 if(!Array.isArray(accent)||accent.length>phrases.length||new Set(accent).size!==accent.length||accent.some(i=>!Number.isInteger(i)||i<0||i>=phrases.length))fail("accent: массив неповторяющихся индексов фраз, начиная с 0.");
 if(!Number.isFinite(duration)||duration<=0||duration>8)fail("некорректная длительность.");
 const isStill=sirenaKineticStaticIntent(options.idea);
 if((motion==="none")!==isStill)fail(isStill?"для статичной идеи motion должен быть none.":"выбери rise, slide или pop для движения.");
 if(isStill&&layout==="replace")fail("статичная композиция использует stack или poster.");
 if(layout==="replace"&&duration/phrases.length<.8)fail("для каждого отдельного смыслового блока нужно не менее 0.8 секунды.");
 // With a clear single-shot verbatim request, compare all supplied quoted
 // phrases in reading order. Preserve punctuation, case and actual wording.
 const total=Number.parseInt(String(options.duration||duration),10),explicit=!options.kineticShot&&total<=8?sirenaKineticExplicitPhrases(options.idea):[];
 const words=s=>s.replace(/\s+/gu," ").trim();
 if(explicit.length&&words(phrases.join(" "))!==words(explicit.join(" ")))fail("сохрани дословный текст пользователя и его порядок, без новых слов.");
 const shot=options.kineticShot;
 if(shot){
  if(layout!=="replace"||!sirenaKineticSequenceSame(phrases,shot.phrases)||duration!==shot.duration||!Array.isArray(shot.beats)||shot.beats.length!==phrases.length||shot.beats.some((beat,i)=>!Number.isFinite(beat)||beat+1e-8<sirenaKineticSequenceReadingSeconds(phrases[i])+.40)||Math.abs(shot.beats.reduce((sum,x)=>sum+x,0)-duration)>1e-7)fail("точная последовательность: сохрани каждую фразу, её порядок и layout replace.");
 }
 const n=phrases.length,x=align==="left"?.10:align==="right"?.90:.5,width=.80;
 const layers=[
  {type:"rect",x:.5,y:.10,w:.82,h:.0025,color:ink,opacity:.27},
  {type:"rect",x:.5,y:.90,w:.82,h:.0025,color:ink,opacity:.27},
  align==="center"?{type:"rect",x:.5,y:.135,w:.12,h:.006,color:highlight,radius:2}:{type:"rect",x:align==="left"?.073:.927,y:.5,w:.008,h:.095,color:highlight,radius:2}
 ];
 const weights=phrases.map((_,i)=>layout==="poster"?(accent.includes(i)?1.35:.85):1),sum=weights.reduce((a,b)=>a+b,0);
 const zone=n===1?.34:Math.min(.69,n*.20);let top=.5-zone/2,elapsed=0;
 for(let i=0;i<n;i++){
  const emphasized=accent.includes(i),row=zone*weights[i]/sum;
  const y=layout==="replace"?.5:top+row/2;top+=row;
  const h=layout==="replace"?.40:row*.88;
  const layer={type:"text",x,y,w:width,h,text:phrases[i],textAlign:align,color:emphasized?highlight:ink,fontWeight:emphasized?"900":"700",fontSize:emphasized?.195:.158,...(shot?{keepWords:true}:{})};
  // Use a readable entrance, then a deliberate final hold. No random or
  // frame-dependent state; all animations are existing validated keys.
  if(motion!=="none"){
   const start=shot?elapsed/duration:layout==="replace"?i/n:.025+i*.125;
   if(shot)elapsed+=shot.beats[i];
   const end=shot?Math.min(1,elapsed/duration):layout==="replace"?(i+1)/n:1,
      entry=shot?start+.24/duration:Math.min(end-.04,start+(layout==="replace"?Math.min(.16,.23/n):.17)),
      hold=shot?(i<n-1?end-.15/duration:end):layout==="replace"&&i<n-1?end-Math.min(.10,.17/n):end;
   const rest={x,y,scale:1,opacity:1};
   const initial={...rest,opacity:0};
   if(motion==="rise")initial.y=y+.034;
   else if(motion==="slide")initial.x=x+(align==="right"?.045:-.045);
   else initial.scale=.84;
   layer.start=start;layer.end=end;layer.easing="smooth";
   layer.keys=[{t:start,...initial},{t:entry,...rest}];
   if(hold>entry)layer.keys.push({t:hold,...rest});
   if(hold<end)layer.keys.push({t:end,...rest,opacity:0});
  }
  layers.push(layer);
 }
 return {background,layers};
}

// A single model-directed product interaction, rendered as local editable layers.
// This is a generic mock interface, not a claim about any actual product.
function compileSirenaInterfaceDescriptor(spec,duration,options,width,height,style){
 const fail=reason=>{throw Error("SIRENA_MOTION_LAYOUT: "+reason);};
 const allowed=new Set(["type","v","title","rows","select","result","palette","layout","motion"]);
 if(!spec||spec.type!=="interfaceDesign"||Object.keys(spec).some(k=>!allowed.has(k))||(spec.v!==undefined&&spec.v!==1))fail("некорректные поля компактного интерфейса.");
 const {title,rows,select,result,palette,layout,motion}=spec;
 const text=(v,max)=>typeof v==="string"&&v.trim()&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v)&&!/<(?:\/?[a-z][^<>]{0,100}>|!|\?)/i.test(v)&&!/(?:https?:|javascript:|data:|file:|blob:|www\.)/i.test(v);
 if(!text(title,60)||!Array.isArray(rows)||rows.length<2||rows.length>3||rows.some(v=>!text(v,42))||!text(result,42)||!Number.isInteger(select)||select<0||select>=rows.length||new Set(rows).size!==rows.length||rows.includes(result))fail("нужны заголовок, 2–3 разных строки, индекс действия и новый результат.");
 if(!Array.isArray(palette)||palette.length!==4||palette.some(c=>typeof c!=="string"||!/^#[0-9a-f]{6}$/i.test(c)))fail("palette: четыре цвета HEX.");
 const [background,panel,ink,accent]=palette;
 if(sirenaKineticContrast(panel,ink)<4.5||sirenaKineticContrast(panel,accent)<4.5||sirenaKineticContrast(panel,background)<1.12)fail("проверь контраст текста и границу панели.");
 if(!((style==="app"&&layout==="phone")||(style==="keynote"&&["panel","split"].includes(layout)))||!["tap","reveal"].includes(motion)||sirenaKineticStaticIntent(options.idea)||duration<3||duration>8)fail("неподходящие компоновка, движение или длительность.");
 const explicit=[...String(options.idea||"").matchAll(/"([^"\r\n]+)"|“([^”\r\n]+)”|«([^»\r\n]+)»/gu)].map(m=>m[1]??m[2]??m[3]);
 if(explicit.some(t=>![title,...rows,result].includes(t)))fail("сохрани весь текст пользователя в кавычках дословно.");
 const phone=style==="app",split=layout==="split",pw=phone?Math.min(.78,height/width*.43):.84,ph=phone?.82:.70,px=.5,py=.5,left=px-pw/2,top=py-ph/2;
 const layers=[],rect=(x,y,w,h,color,extra={})=>layers.push({type:"rect",x,y,w,h,color,radius:Math.round(Math.min(width,height)*.018),...extra});
 const measure=document.createElement("canvas").getContext("2d"),unit=Math.min(width,height);
 const label=(value,x,y,w,h,size,color=ink,extra={})=>{
  // Prefer keeping complete words together. The shared fitter still handles
  // multiline labels, but do not break short interface actions at an odd glyph.
  if(measure){measure.font=(extra.fontWeight||"700")+" "+Math.floor(size*unit)+"px Arial";const widest=Math.max(...value.trim().split(/\s+/u).map(word=>measure.measureText(word).width));if(widest>w*width*.97)size=Math.max(.026,size*w*width*.97/widest);}
  layers.push({type:"text",text:value,x,y,w,h,fontSize:size,color,textAlign:"left",fontWeight:"700",...extra});
 };
 const key=(t,x,y,opacity=1)=>({t,x,y,opacity});
 // Actual full phone frame and notch vs broad keynote card with optional rail.
 rect(px,py+.018,pw+.025,ph+.025,ink,{opacity:.18});
 if(phone)rect(px,py,pw+.025,ph+.025,ink,{radius:Math.round(Math.min(width,height)*.04)});
 rect(px,py,pw,ph,panel,{radius:Math.round(Math.min(width,height)*(phone?.035:.022))});
 if(phone){rect(.5,top+.025,pw*.27,.010,ink);rect(.5,top+ph-.025,pw*.22,.006,ink,{opacity:.65});}
 else {rect(px,top+.045,pw*.94,.06,ink,{opacity:.08});for(let i=0;i<3;i++)layers.push({type:"circle",x:left+pw*(.07+i*.035),y:top+.045,r:.006,color:i===0?accent:ink,opacity:i===0?1:.3});}
 const tx=left+pw*.09,tw=pw*.82;
 label(title,tx,top+ph*.20,tw,ph*.13,phone?.075:.08,ink,{fontWeight:"900"});
 rect(px,top+ph*.30,pw*.82,.0025,ink,{opacity:.23});
 const ry=top+ph*(rows.length===2?.44:.41),step=ph*(rows.length===2?.19:.155),rh=ph*(rows.length===2?.144:.126);
 const rx=split?left+pw*.31:px,rw=split?pw*.44:pw*.82;
 if(split){
  rect(left+pw*.75,top+ph*.59,pw*.36,ph*.48,ink,{opacity:.08});
  rect(left+pw*.75,top+ph*.46,pw*.26,ph*.012,accent);
 }
 rows.forEach((value,i)=>{
  const y=ry+i*step,active=i===select,x=rx-rw/2+rw*.09;
  rect(rx,y,rw,rh,ink,{opacity:active?.12:.07});
  if(active)rect(rx,y,rw,rh,accent,{keys:[{t:0,opacity:0},{t:.46,opacity:0},{t:.55,opacity:1},{t:1,opacity:1}],easing:"smooth"});
  const tw=rw*.80;
  label(value,x,y,tw,rh*.82,phone?.052:.057,ink,active?{start:0,end:.53}:{});
  if(active){
   const endX=split?left+pw*.60:x,endY=split?top+ph*.61:y,endW=split?pw*.31:tw;
   // A split keynote outcome lives in its own state panel; use the clicked
   // row as visual action cue, with its initial label remaining readable.
   if(split)label(value,x,y,tw,rh*.82,phone?.052:.057,panel,{start:.55});
   label(result,endX,endY,endW,split?ph*.22:rh*.82,phone?.052:.057,split?ink:panel,{start:.55,keys:[key(.55,endX,endY+.012,0),key(.68,endX,endY),key(1,endX,endY)],easing:"smooth"});
   const qx=rx+rw*.36;
   layers.push({type:"circle",x:qx,y,r:.019,color:accent,stroke:panel,strokeWidth:2,start:.15,end:.59,keys:[{t:.15,x:qx+.015,y:y+.065,opacity:0,scale:1},{t:.26,x:qx+.015,y:y+.065,opacity:1,scale:1},{t:.46,x:qx,y,opacity:1,scale:1},{t:.52,x:qx,y,opacity:1,scale:motion==="tap"?.55:1.4},{t:.59,x:qx,y,opacity:0,scale:1.6}],easing:"smooth"});
  }
 });
 return {background,layers};
}

function prepareSirenaMotionDesignText(scene,width,height){
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas недоступен.");
 let texts=0;const labels=[];
 const visit=layer=>{
  if(layer.type==="text"&&String(layer.text??"").trim()){
   if(String(layer.text).length>1000)throw Error("SIRENA_MOTION_LAYOUT: текстовый блок больше 1000 символов.");
   layer.motionDesign=true;texts++;
   if((layer.w!==undefined&&!(Number(layer.w)>0&&Number(layer.w)<=1))||(layer.h!==undefined&&!(Number(layer.h)>0&&Number(layer.h)<=1)))throw Error("SIRENA_MOTION_LAYOUT: w/h текста должны быть долями кадра 0..1.");
   const layout=layoutSirenaMotionText(ctx,layer,width,height);
   if(!layout.fits)throw Error("SIRENA_MOTION_LAYOUT: текст не помещается. Увеличь w/h или раздели его на смысловые блоки, не сокращая содержание.");
   labels.push({layer,layout,visible:false});
  }
  for(const child of layer.layers||[])visit(child);
 };
 // Cheap analytic bounds at 5% intervals, including nested group transforms.
 // Brief intentional entry/exit clipping is allowed; every text must have a
 // fully readable pose at least once, without counting invisible layers.
 const byLayer=new Map();
 function sample(node,t,parent,alpha,local){
  const pose=sirenaRigPose(node,t,t*scene.duration,local);if(!pose)return;
  const a=alpha*Math.max(0,Math.min(1,pose.opacity));if(a<.62)return;
  const angle=pose.rotation*Math.PI/180,scale=Math.max(.01,Math.min(20,pose.scale));
  const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale,x=pose.x*width,y=pose.y*height;
  const [A,B,C,D,E,F]=parent;
  const m=[A*c+C*s,B*c+D*s,-A*s+C*c,-B*s+D*c,A*x+C*y+E,B*x+D*y+F];
  const label=byLayer.get(node);
  if(label&&!label.visible){
   const {layout}=label,w=layout.paintWidth,h=layout.lines.length*layout.lh;
   const left=layout.align==="left"?0:layout.align==="right"?-w:-w/2;
   const [a,b,c,d,e,f]=m;
   label.visible=[[left,-h/2],[left+w,-h/2],[left,h/2],[left+w,h/2]].every(([x,y])=>{
    const px=a*x+c*y+e,py=b*x+d*y+f;return px>=width*.014&&px<=width*.986&&py>=height*.014&&py<=height*.986;
   });
  }
  for(const child of node.layers||[])sample(child,t,m,a,true);
 }
 try{
  for(const layer of scene.layers||[])visit(layer);
  for(const label of labels)byLayer.set(label.layer,label);
  if(labels.length)for(let i=0;i<=20;i++)for(const layer of scene.layers||[])sample(layer,i/20,[1,0,0,1,0,0],1,false);
  if(labels.some(label=>!label.visible))throw Error("SIRENA_MOTION_LAYOUT: текст невидим или обрезан во всех позах. Оставь читаемую паузу внутри безопасного кадра.");
 }finally{canvas.width=canvas.height=1;}
 return texts;
}

function drawSirena2DLayer(ctx, layer, progress, width, height, seconds=progress, local=false) {
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const pose=sirenaRigPose(layer,progress,seconds,local);if(!pose)return;
  const color=String(layer.color||"#fff");
  ctx.save();
  ctx.globalAlpha*=clamp(pose.opacity,0,1);
  ctx.translate(pose.x*width,pose.y*height);
  ctx.rotate(pose.rotation*Math.PI/180);
  ctx.scale(clamp(pose.scale,.01,20),clamp(pose.scale,.01,20));
  if(layer.type==="rig"){
    for(const child of layer.layers||[])drawSirena2DLayer(ctx,child,progress,width,height,seconds,true);
    ctx.restore();return;
  }
  ctx.fillStyle=color;
  ctx.strokeStyle=String(layer.stroke||"transparent");
  ctx.lineWidth=clamp(Number(layer.strokeWidth??2),.25,80);
  ctx.lineCap=layer.lineCap||"round";
  ctx.lineJoin=layer.lineJoin||"round";
  if(layer.shadowColor){
    ctx.shadowColor=String(layer.shadowColor).slice(0,80);
    ctx.shadowBlur=clamp(Number(layer.shadowBlur??0),0,40);
    ctx.shadowOffsetX=clamp(Number(layer.shadowOffsetX??0),-80,80);
    ctx.shadowOffsetY=clamp(Number(layer.shadowOffsetY??0),-80,80);
  }

  if(layer.type==="svg"){
    const w=clamp(Number(layer.w||.3),.001,1)*width,h=clamp(Number(layer.h||.3),.001,1)*height;
    drawSirenaSvgArt(ctx,layer,w,h,progress,seconds);
  }else if(layer.type==="text"){
    if(layer.motionDesign){
      const layout=layoutSirenaMotionText(ctx,layer,width,height);
      if(!layout.fits)throw Error("SIRENA_MOTION_LAYOUT: текст не помещается.");
      ctx.font=layout.font;ctx.textAlign=layout.align;ctx.textBaseline="middle";
      layout.lines.forEach((line,i)=>ctx.fillText(line,0,(i-(layout.lines.length-1)/2)*layout.lh));
      ctx.restore();return;
    }
    const size=clamp(Number(layer.fontSize||54),12,180);
    ctx.textAlign=layer.textAlign||"center";ctx.textBaseline="middle";
    ctx.font=(layer.fontWeight||"700")+" "+size+"px "+(layer.fontFamily||"Arial,sans-serif");
    const words=String(layer.text||"").split(/\s+/),lines=[];let line="";
    for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>width*.84&&line){lines.push(line);line=word;}else line=test;}
    if(line)lines.push(line);
    const shown=lines.slice(0,5),lh=size*1.16;
    shown.forEach((txt,n)=>ctx.fillText(txt,0,(n-(shown.length-1)/2)*lh));
  }else if(layer.type==="circle"){
    const radius=clamp(Number(layer.r||.08),.002,.45)*Math.min(width,height);
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();
    if(layer.stroke)ctx.stroke();
  }else if(layer.type==="ellipse"){
    const unit=Math.min(width,height),rx=clamp(Number(layer.rx??.08),.001,.5)*unit,ry=clamp(Number(layer.ry??.05),.001,.5)*unit;
    ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.fill();
    if(layer.stroke)ctx.stroke();
  }else if(layer.type==="rect"){
    const w=clamp(Number(layer.w||.25),.001,1)*width,h=clamp(Number(layer.h||.12),.001,1)*height;
    const radius=clamp(Number(layer.radius??0),0,Math.min(w,h)/2);
    if(radius){ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,radius);ctx.fill();if(layer.stroke)ctx.stroke();}
    else {ctx.fillRect(-w/2,-h/2,w,h);if(layer.stroke)ctx.strokeRect(-w/2,-h/2,w,h);}
  }else if(layer.type==="line"){
    ctx.beginPath();
    ctx.moveTo(Number(layer.x1??-.25)*width,Number(layer.y1??0)*height);
    ctx.lineTo(Number(layer.x2??.25)*width,Number(layer.y2??0)*height);
    ctx.strokeStyle=String(layer.stroke||color);
    ctx.lineWidth=clamp(Number(layer.lineWidth??layer.w??.004),.001,.05)*Math.min(width,height);
    ctx.stroke();
  }else if(layer.type==="polygon"){
    const points=Array.isArray(layer.points)?layer.points:[];
    if(points.length>=3&&points.length<=256){
      const w=clamp(Number(layer.w||.2),.001,1)*width,h=clamp(Number(layer.h||.2),.001,1)*height;
      ctx.beginPath();points.forEach((point,index)=>{const px=(Number(point[0])-.5)*w,py=(Number(point[1])-.5)*h;if(index===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);});
      ctx.closePath();ctx.fill();if(layer.stroke)ctx.stroke();
    }
  }else if(layer.type==="path"){
    const data=String(layer.path||"");
    if(data.length>12000)throw Error("SVG path слишком длинный (лимит 12 000 символов).");
    const match=String(layer.viewBox||"0 0 100 100").trim().split(/[ ,]+/).map(Number);
    if(match.length!==4||match.some(value=>!Number.isFinite(value))||match[2]<=0||match[3]<=0)throw Error("Некорректный viewBox в 2D path.");
    const [vx,vy,vw,vh]=match,w=clamp(Number(layer.w||.3),.001,1)*width,h=clamp(Number(layer.h||.3),.001,1)*height;
    const path=new Path2D(data);
    ctx.translate(-w/2,-h/2);ctx.scale(w/vw,h/vh);ctx.translate(-vx,-vy);
    ctx.fill(path,layer.fillRule==="evenodd"?"evenodd":"nonzero");
    if(layer.stroke){ctx.strokeStyle=String(layer.stroke);ctx.lineWidth=Number(layer.strokeWidth||2)*Math.min(vw/w,vh/h);ctx.stroke(path);}
  }
  ctx.restore();
}

/* Optional safe declarative color wash, shared by local and provider-planned scenes. */
function drawSirenaSceneBackground(ctx,scene,width,height){
  const fallback="#101522";
  // A plain background can never leak the prior frame's fillStyle.
  ctx.fillStyle=fallback;
  try{ctx.fillStyle=String(scene.background||fallback);}catch(_){}
  const stops=scene.backgroundGradient;
  if(Array.isArray(stops)&&stops.length>=2&&stops.length<=5){
    try{
      const gradient=ctx.createLinearGradient(0,0,width,height);
      stops.forEach((color,i)=>gradient.addColorStop(i/(stops.length-1),String(color).slice(0,80)));
      ctx.fillStyle=gradient;
    }catch(_){}
  }
  ctx.fillRect(0,0,width,height);
}

/* Subtitles are burnt into video frames, not represented by invisible DOM-only tracks.
 * Start/end are seconds local to the shot. */
function drawSirenaSceneCaptions(ctx,captions,t,width,height){
  if(!Array.isArray(captions)||!captions.length)return;
  const cue=captions.find(item=>t>=item.start&&t<item.end);
  if(!cue)return;
  const text=String(cue.text||"").trim();if(!text)return;
  const longest=.84*width,unit=Math.min(width,height),size=Math.max(11,Math.round(unit*.051)),lh=size*1.22;
  ctx.save();
  ctx.font="600 "+size+"px Arial,sans-serif";
  ctx.textAlign="center";ctx.textBaseline="middle";
  const lines=[];let line="";
  for(const word of text.split(/\s+/)){
    const candidate=line?line+" "+word:word;
    if(line&&ctx.measureText(candidate).width>longest){lines.push(line);line=word;}
    else line=candidate;
    if(ctx.measureText(line).width>longest){
      let part="";
      for(const char of line){if(part&&ctx.measureText(part+char).width>longest){lines.push(part);part=char;}else part+=char;}
      line=part;
    }
  }
  if(line)lines.push(line);
  if(lines.length>3){
    lines.splice(3);
    let last=lines[2];
    while(last&&ctx.measureText(last+"…").width>longest)last=last.slice(0,-1);
    lines[2]=last+"…";
  }
  const pad=size*.48,boxH=lh*lines.length+pad*2,boxW=Math.min(width*.92,Math.max(...lines.map(line=>ctx.measureText(line).width))+pad*2);
  const y=height-Math.max(height*.085,size*.8)-boxH;
  ctx.fillStyle="rgba(9,13,17,.82)";
  ctx.beginPath();ctx.roundRect((width-boxW)/2,y,boxW,boxH,Math.max(4,size*.27));ctx.fill();
  ctx.fillStyle="#f7f9fb";
  lines.forEach((line,i)=>ctx.fillText(line,width/2,y+pad+(i+.5)*lh));
  ctx.restore();
}
