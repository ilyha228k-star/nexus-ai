"use strict";

/*
 * Safe, declarative 2D vector layer renderer.
 * AI agents provide drawing data, never executable JavaScript.
 * Coordinates x/y are normalized to the canvas; SVG paths use a local viewBox.
 */
function drawSirena2DLayer(ctx, layer, progress, width, height) {
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const start=Number(layer.start??0),end=Number(layer.end??1);
  if(progress<start||progress>end)return;
  const linear=end>start?clamp((progress-start)/(end-start),0,1):1;
  const t=layer.easing==="smooth"?linear*linear*(3-2*linear):linear;
  const x=lerp(Number(layer.fromX??layer.x??.5),Number(layer.toX??layer.x??.5),t);
  const y=lerp(Number(layer.fromY??layer.y??.5),Number(layer.toY??layer.y??.5),t);
  const rotation=lerp(Number(layer.fromRotation??layer.rotation??0),Number(layer.toRotation??layer.rotation??0),t);
  const scale=lerp(Number(layer.fromScale??1),Number(layer.toScale??1),t);
  const color=String(layer.color||"#fff");
  ctx.save();
  ctx.globalAlpha=clamp(lerp(Number(layer.fromOpacity??layer.opacity??1),Number(layer.toOpacity??layer.opacity??1),t),0,1);
  ctx.translate(x*width,y*height);
  ctx.rotate(rotation*Math.PI/180);
  ctx.scale(clamp(scale,.01,20),clamp(scale,.01,20));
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

  if(layer.type==="text"){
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
