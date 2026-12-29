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
  const t=end>start?clamp((progress-start)/(end-start),0,1):1;
  const x=lerp(Number(layer.fromX??layer.x??.5),Number(layer.toX??layer.x??.5),t);
  const y=lerp(Number(layer.fromY??layer.y??.5),Number(layer.toY??layer.y??.5),t);
  const rotation=lerp(Number(layer.fromRotation??layer.rotation??0),Number(layer.toRotation??layer.rotation??0),t);
  const scale=lerp(Number(layer.fromScale??1),Number(layer.toScale??1),t);
  const color=String(layer.color||"#fff");
  ctx.save();
  ctx.globalAlpha=clamp(Number(layer.opacity??1),0,1);
  ctx.translate(x*width,y*height);
  ctx.rotate(rotation*Math.PI/180);
  ctx.scale(clamp(scale,.01,20),clamp(scale,.01,20));
  ctx.fillStyle=color;
  ctx.strokeStyle=String(layer.stroke||"transparent");
  ctx.lineWidth=clamp(Number(layer.strokeWidth??2),.25,80);
  ctx.lineCap=layer.lineCap||"round";
  ctx.lineJoin=layer.lineJoin||"round";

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
    ctx.fillRect(-w/2,-h/2,w,h);if(layer.stroke)ctx.strokeRect(-w/2,-h/2,w,h);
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
