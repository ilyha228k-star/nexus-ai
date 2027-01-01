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
