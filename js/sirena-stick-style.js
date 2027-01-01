"use strict";
/* Original parametric stick-figure actor. Compiles trusted data to existing
 * SIRENA rig/line/circle nodes, no generated JS, SVG network or new renderer.
 * All geometry is expressed in actual pixels before normalization so limbs
 * remain proportional in portrait, landscape and square exports. */
const SIRENA_STICK_PALETTE=Object.freeze({paper:"#F7F3EB",ink:"#24303A",muted:"#7D8588",accent:"#D28C34",line:"#DAD5C9",light:"#EAE4D8"});
const SIRENA_STICK_ACTIONS=Object.freeze(["idle","hesitate","reach","celebrate","walk"]);
function sirenaStickNumber(value,min,max,label){
  if(!Number.isFinite(value)||value<min||value>max)throw Error("Invalid stick actor "+label);
  return value;
}
function sirenaStickColor(value,d){
  if(value===undefined)return d;
  if(typeof value!=="string"||!/^#[0-9a-f]{6}$/i.test(value))throw Error("Invalid stick actor color");
  return value;
}
function sirenaStickLegIK(dx,dy,upper,lower,face){
  const d=Math.hypot(dx,dy);
  if(d>upper+lower+1e-7||d<Math.abs(upper-lower)+1e-7)throw Error("Unreachable stick foot target");
  const clamp=v=>Math.max(-1,Math.min(1,v));
  const target=Math.atan2(-dx,dy);
  const upperAngle=target-face*Math.acos(clamp((upper*upper+d*d-lower*lower)/(2*upper*d)));
  const knee=face*Math.acos(clamp((d*d-upper*upper-lower*lower)/(2*upper*lower)));
  return {upper:upperAngle*180/Math.PI,knee:knee*180/Math.PI,ankle:-(upperAngle+knee)*180/Math.PI};
}
function buildSirenaStickActor(spec,width,height){
  if(!spec||typeof spec!=="object"||Array.isArray(spec))throw Error("Invalid stick actor");
  sirenaStickNumber(width,2,4096,"canvas width");sirenaStickNumber(height,2,4096,"canvas height");
  if(typeof spec.id!=="string"||!/^[a-zA-Z0-9_-]{1,32}$/.test(spec.id))throw Error("Invalid stick actor id");
  const unit=Math.min(width,height),H=sirenaStickNumber(spec.size??.36,.15,.7,"size")*unit;
  const x0=sirenaStickNumber(spec.x,.04,.96,"x")*width,ground=sirenaStickNumber(spec.groundY,.2,.95,"ground")*height;
  const face=spec.face??1;if(![-1,1].includes(face))throw Error("Invalid stick actor face");
  const action=spec.action??"idle";if(!SIRENA_STICK_ACTIONS.includes(action))throw Error("Invalid stick actor action");
  if(spec.steps!==undefined&&(!Number.isInteger(spec.steps)||spec.steps<1||spec.steps>3))throw Error("Invalid stick actor steps");
  const ink=sirenaStickColor(spec.color,SIRENA_STICK_PALETTE.ink),paper=sirenaStickColor(spec.paper,SIRENA_STICK_PALETTE.paper);
  const far=sirenaStickColor(spec.farColor,ink),stroke=H*.026,upper=H*.23,lower=H*.22,torso=H*.285,arm=H*.16,forearm=H*.155;
  const ankleY=ground-stroke*.5,steps=spec.steps??3,stride=H*.29;
  const times=action==="walk"?Array.from({length:steps*4+1},(_,i)=>.82*i/(steps*4)).concat([.93,1]):[0,.18,.4,.65,.84,1];
  const samples=[];
  for(const t of times){
    let hipX=x0,hipY=ankleY-H*.405,lean=0,headTilt=0;
    let l=[-16,-12],r=[14,-22];
    let feet=[{x:x0-face*H*.095,y:ankleY},{x:x0+face*H*.095,y:ankleY}];
    if(action==="walk"){
      const at=Math.min(steps,t/.82*steps),step=Math.min(steps-1,Math.floor(at)),p=at>=steps?1:at-step;
      hipX=x0+face*stride*at;hipY=ankleY-H*(.405-.012*Math.sin(Math.PI*p));
      const stance=step%2===0?1:0,swing=1-stance;
      feet[stance]={x:x0+face*stride*(step+.5),y:ankleY};
      const ease=p*p*(3-2*p);
      feet[swing]={x:x0+face*stride*(step-.5+2*ease),y:ankleY-H*.11*Math.sin(Math.PI*p)};
      lean=face*8;headTilt=-face*5;
      const swingAngle=Math.cos(Math.PI*at);
      l=[face*24*swingAngle,face*(-14)];r=[-face*24*swingAngle,face*(-14)];
      if(t>.82){const finish=(t-.82)/.18;lean=face*(8-8*finish);headTilt=-face*5*(1-finish);l=[-face*(24*swingAngle+115*finish),-face*14];r=[face*(24*swingAngle+115*finish),face*14];}
    }else{
      const wave=Math.sin(t*Math.PI),breathe=Math.sin(t*Math.PI*2);
      if(action==="hesitate"){lean=face*(6+17*wave);headTilt=face*(6+18*wave);hipY+=H*.018*wave;l=[face*(-18-30*wave),face*(-32-100*wave)];r=[face*18,face*(-22-20*wave)];}
      else if(action==="reach"){lean=face*(5+16*wave);headTilt=-face*5;l=[-face*(35+65*wave),-face*(15+25*wave)];r=[-face*(20+12*wave),-face*25];}
      else if(action==="celebrate"){lean=face*5*wave;headTilt=-face*7*wave;l=[-face*(30+115*wave),-face*15];r=[face*(30+115*wave),face*15];}
      else{lean=face*3*breathe;headTilt=-face*3*breathe;hipY+=H*.005*wave;l=[-face*(16+4*breathe),-face*12];r=[face*(14+4*breathe),-face*22];}
    }
    const legs=feet.map(f=>sirenaStickLegIK(f.x-hipX,f.y-hipY,upper,lower,face));
    samples.push({t,hipX,hipY,lean,headTilt,l,r,legs,feet});
  }
  const px=n=>n/width,py=n=>n/height;
  const keys=fn=>samples.map(s=>({t:s.t,...fn(s)}));
  const rig=(name,x,y,layers,track)=>({type:"rig",name,x:px(x),y:py(y),layers,...(track?{keys:track}:{} )});
  const line=(name,x1,y1,x2,y2,color=ink,weight=1)=>({type:"line",name,x:0,y:0,x1:px(x1),y1:py(y1),x2:px(x2),y2:py(y2),lineWidth:stroke*weight/unit,color});
  const circle=(name,x,y,r,color,outline=false)=>({type:"circle",name,x:px(x),y:py(y),r:r/unit,color,...(outline?{stroke:ink,strokeWidth:stroke}: {})});
  const limb=(name,side,color)=>{
    const legIndex=side==="left"?0:1;
    return rig(name,0,0,[line(name+"-upper",0,0,0,upper,color),
      rig(name+"-knee",0,upper,[line(name+"-lower",0,0,0,lower,color),
        rig(name+"-ankle",0,lower,[line(name+"-foot",-face*H*.025,0,face*H*.095,0,color)],keys(s=>({rotation:s.legs[legIndex].ankle})))
      ],keys(s=>({rotation:s.legs[legIndex].knee})))
    ],keys(s=>({rotation:s.legs[legIndex].upper})));
  };
  const armRig=(name,side,color)=>{
    const field=side==="left"?"l":"r";
    return rig(name,0,-torso,[line(name+"-upper",0,0,0,arm,color),
      rig(name+"-elbow",0,arm,[line(name+"-lower",0,0,0,forearm,color),circle(name+"-hand",0,forearm,H*.017,color)],keys(s=>({rotation:s[field][1]})))
    ],keys(s=>({rotation:s[field][0]})));
  };
  // Face is minimal and original: simple eyes and a mouth made of strokes.
  // Its pivot is the neck; the head remains attached while tilting.
  const headY=-(H*.055+H*.105),headLayers=[line("neck",0,0,0,-H*.055),circle("head",0,headY,H*.105,paper,true),
    circle("eye-near",face*H*.04,headY-H*.015,H*.013,ink),circle("eye-far",-face*H*.033,headY-H*.015,H*.010,ink)];
  if(action==="hesitate")headLayers.push(line("mouth-left",-H*.027,headY+H*.041,0,headY+H*.028,ink,.43),line("mouth-right",0,headY+H*.028,H*.026,headY+H*.041,ink,.43));
  else headLayers.push(line("mouth-left",-H*.026,headY+H*.028,0,headY+H*.041,ink,.43),line("mouth-right",0,headY+H*.041,H*.026,headY+H*.028,ink,.43));
  const body=rig("torso",0,0,[armRig("far-arm","left",far),line("spine",0,0,0,-torso),rig("head-joint",0,-torso,headLayers,keys(s=>({rotation:s.headTilt}))),armRig("near-arm","right",ink)],keys(s=>({rotation:s.lean})));
  const root={type:"rig",rigId:spec.id,name:"stick-actor",stickIdentity:JSON.stringify([spec.size??.36,ink,paper,far]),x:px(x0),y:py(samples[0].hipY),keys:keys(s=>({x:px(s.hipX),y:py(s.hipY)})),layers:[limb("far-leg","left",far),limb("near-leg","right",ink),body]};
  // Don't use groundY on this emitted rig: the compiler already derives
  // actual world ankle position; the generic bounding-box aligner would shift it.
  return root;
}
// Optional parser adapter: model describes a stickActor instead of drawing
// bones itself. On later shots the trusted compiler replaces the pose tracks
// but enforces unchanged actor identity. The existing resolveSirenaRigLayers
// then sees ordinary actor references, not a new renderer type.
function compileSirenaStickLayers(layers,registry,width,height){
  if(!Array.isArray(layers)||layers.length>80||!(registry instanceof Map))throw Error("Invalid stick scene");
  const next=new Map(registry),seen=new Set();
  const result=layers.map(layer=>{
    if(layer?.type!=="stickActor")return layer;
    const id=layer.rigId;if(seen.has(id))throw Error("Duplicate stick actor");seen.add(id);
    const previous=next.get(id);
    let identity=[];
    if(previous){
      if(typeof previous.stickIdentity!=="string")throw Error("Not a registered stick actor: "+id);
      try{identity=JSON.parse(previous.stickIdentity);}catch(_){throw Error("Invalid stick actor identity");}
      if(!Array.isArray(identity)||identity.length!==4)throw Error("Invalid stick actor identity");
    }
    const compiled=buildSirenaStickActor({id,x:layer.x,groundY:layer.groundY,size:layer.size??identity[0],face:layer.face,action:layer.action,steps:layer.steps,color:layer.color??identity[1],paper:layer.paper??identity[2],farColor:layer.farColor??identity[3]},width,height);
    if(previous&&previous.stickIdentity!==compiled.stickIdentity)throw Error("Stick actor identity changed: "+id);
    if(!previous&&next.size>=4)throw Error("Too many actors");
    next.set(id,compiled);
    return {type:"actor",rigId:id,x:compiled.x,y:compiled.y,keys:compiled.keys};
  });
  return {layers:result,registry:next};
}
function sirenaStickTitle(text,width,x,y,{size=.045,color=SIRENA_STICK_PALETTE.ink,weight="700",keys}={}){
  if(typeof text!=="string"||!text.trim()||text.length>65)throw Error("Invalid stick title");
  return {type:"text",text:text.trim(),x,y,color:sirenaStickColor(color,SIRENA_STICK_PALETTE.ink),fontFamily:"Arial,sans-serif",fontSize:Math.max(12,Math.min(180,Math.round(width*size))),fontWeight:weight,...(keys?{keys}: {})};
}
/* Original authored sample, not a mandatory script or reference recreation.
 * A director can choose different actors, titles, scene geometry, metaphors. */
function createSirenaStickProgressExample(width=540,height=960){
  const p=SIRENA_STICK_PALETTE;
  const titleUnit=Math.min(width,height*.65),actorSize=Math.min(.36,height*.2025/Math.min(width,height));
  const rule=(x1,y1,x2,y2,color=p.line,w=.002)=>({type:"line",x:0,y:0,x1,y1,x2,y2,color,lineWidth:w});
  const rect=(x,y,w,h,color,stroke)=>({type:"rect",x,y,w,h,color,...(stroke?{stroke,strokeWidth:Math.max(1,width*.002)}:{})});
  const dot=(x,y,color,r=.009)=>({type:"circle",x,y,r,color});
  const layers=[
    sirenaStickTitle("ОДНА ЦЕЛЬ — ДВА ПОДХОДА",titleUnit,.5,.075,{size:.035,color:p.muted,weight:"600"}),
    sirenaStickTitle("С чего начать?",titleUnit,.5,.126,{size:.066}),
    rule(.08,.157,.92,.157),
    sirenaStickTitle("01 / жду идеальный момент",titleUnit,.5,.194,{size:.041,weight:"600"}),
    rule(.12,.442,.88,.442,p.ink,.003),
    rect(.73,.346,.22,.192,p.light,p.line),
    rule(.62,.303,.84,.303,p.line),rule(.62,.365,.84,.365,p.line),rule(.73,.25,.73,.303,p.line),rule(.68,.303,.68,.365,p.line),rule(.78,.365,.78,.442,p.line),
    sirenaStickTitle("ВСЁ\nСРАЗУ",titleUnit,.73,.341,{size:.039,color:p.muted,weight:"700"}),
    buildSirenaStickActor({id:"waiting",x:.28,groundY:.442,size:actorSize,action:"hesitate",paper:p.paper,farColor:"#606A70"},width,height),
    rule(.08,.506,.92,.506),
    sirenaStickTitle("02 / делаю следующий шаг",titleUnit,.5,.545,{size:.041,weight:"600"}),
    rule(.10,.797,.9,.797,p.ink,.003),
    buildSirenaStickActor({id:"doing",x:.22,groundY:.797,size:actorSize,action:"walk",steps:3,paper:p.paper,farColor:"#606A70"},width,height)
  ];
  // Checkpoints are editorial symbols, not stairs; floor and IK remain level.
  const H=actorSize*Math.min(width,height),stride=H*.29;
  for(let i=0;i<3;i++){
    const x=.22+(i+1)*stride/width;
    layers.push(dot(x,.815,p.light,.012));
    const mark=dot(x,.815,p.accent,.012);
    mark.keys=[{t:0,opacity:0},{t:.82*(i+1)/3-.03,opacity:0},{t:.82*(i+1)/3,opacity:1},{t:1,opacity:1}];
    layers.push(mark);
  }
  layers.push(rule(.08,.85,.92,.85),sirenaStickTitle("Не весь путь. Один шаг.",titleUnit,.5,.903,{size:.051,color:p.ink,keys:[{t:0,opacity:0},{t:.65,opacity:0},{t:.82,opacity:1},{t:1,opacity:1}]}));
  return {duration:5,background:p.paper,layers};
}
