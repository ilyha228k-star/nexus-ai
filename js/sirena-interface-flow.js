"use strict";
// Original two-action presentation grammar. Explicit user copy, never
// product claims, fake rows or generated executable UI.
const SIRENA_FLOW_ROLES=["screen1","action1","screen2","action2","result"];
function sirenaInterfaceFlowIntent(options,seconds,request={}){
 const name=String(options.style||""),idea=String(options.idea||"");
 if(!["App Promos","SaaS / Keynote Motion"].includes(name)||seconds<5||seconds>8||options.experimentalProvider||idea.length>520||options.references?.length||options.videoReferenceFrames||options.sculptureTextOnly===false||request.attachmentData?.length||request.largeAttachmentRefs?.length)return null;
 const re=/"([^"\r\n]*)"|“([^”\r\n]*)”|«([^»\r\n]*)»/gu,matches=[...idea.matchAll(re)];
 if(matches.length!==5)return null;
 const skeleton=idea.replace(re,"§").trim(),sep="\\s*(?:,|;|→|->)\\s*";
 const en=new RegExp("^(?:(?:ui flow|app promo|interface flow):\\s*)?(?:show )?screen\\s+§"+sep+"(?:tap|click)\\s+§"+sep+"screen\\s+§"+sep+"(?:tap|click)\\s+§"+sep+"result\\s+§[.!]?$","i");
 const ru=new RegExp("^(?:(?:сценарий интерфейса|промо приложения):\\s*)?(?:покажи )?экран\\s+§"+sep+"(?:нажми|нажатие)\\s+§"+sep+"экран\\s+§"+sep+"(?:нажми|нажатие)\\s+§"+sep+"результат\\s+§[.!]?$","i");
 if(!en.test(skeleton)&&!ru.test(skeleton))return null;
 return {style:name==="App Promos"?"app":"keynote",copy:matches.map(m=>m[1]??m[2]??m[3]),duration:seconds};
}
function sirenaInterfaceFlowReading(text,min=.88){
 const n=Array.from(text).length,words=text.split(/\s+/u).filter(Boolean).length;
 return Math.max(min,n/14.5,words/2.35);
}
function planSirenaInterfaceFlow(options,seconds,request={}){
 const intent=sirenaInterfaceFlowIntent(options,seconds,request);if(!intent)return null;
 const fail=m=>{throw Error("SIRENA_INTERFACE_FLOW: "+m);},p=intent.copy;
 if(p.some((t,i)=>typeof t!=="string"||!t||t!==t.trim()||/\s{2,}|[\u0000-\u001f\u007f]/u.test(t)||t.length>(i===1||i===3?32:48)||/<(?:\/?[a-z][^<>]{0,100}>|!|\?)/i.test(t)||/(?:https?:|javascript:|data:|file:|blob:|www\.)/i.test(t)))fail("нужны пять коротких дословных подписей без ссылок, кода и лишних пробелов.");
 if(p[0]===p[2]&&p[1]===p[3]||p[4]===p[3])fail("второе действие и результат должны показывать различимое изменение состояния.");
 const minimum=[sirenaInterfaceFlowReading(p[0]+" "+p[1]),sirenaInterfaceFlowReading(p[2]+" "+p[3]),sirenaInterfaceFlowReading(p[4],1.15)];
 const entry=.20,transition=.38,required=entry+transition*2+minimum.reduce((a,b)=>a+b,0);
 if(required>seconds+1e-8)fail("текст не успевает читаться за "+seconds+" сек. Сократи подписи или выбери более долгий обычный ролик.");
 return {...intent,minimum,entry,transition,spare:seconds-required};
}
function sirenaInterfaceFlowTiming(plan,pace){
 const w=pace==="holdResult"?[.20,.20,.60]:[1/3,1/3,1/3],hold=plan.minimum.map((v,i)=>v+plan.spare*w[i]);
 const t1=plan.entry+hold[0],t2=t1+plan.transition+hold[1],d=plan.duration;
 const stages=[{start:0,entry:plan.entry,tap:t1,end:t1+.15},{start:t1+.15,entry:t1+plan.transition,tap:t2,end:t2+.15},{start:t2+.15,entry:t2+plan.transition,tap:null,end:d}];
 return {stages,taps:[t1,t2],hold};
}
function sirenaInterfaceFlowPrompt(plan,format){
 const layout=plan.style==="app"?"phone":"panel";
 return 'Return one compact JSON scene only: '+JSON.stringify({scenes:[{layers:[{type:"interfaceFlow",v:1,copy:plan.copy,palette:["#172c37","#f8f7ef","#18343c","#24645c"],layout,composition:"card",motion:"slide",pace:"balanced"}]}]})+'. Exact five role strings [screen1,action1,screen2,action2,result], preserve verbatim and their order, no other copy. Model chooses four contrasting HEX [outer background,surface,ink,accent], layout '+(plan.style==="app"?"phone":"panel or split")+', composition card/stack, motion slide/rise, pace balanced/holdResult. Engine creates two visible taps, transitions and measured reading holds. No brand, logo, stats, features, rows, extra objects/captions, assets, links or code. Frame '+format+', '+plan.duration+' seconds. Only original mock UI, not real application.';
}
function normalizeSirenaInterfaceFlow(spec,plan){
 const fail=m=>{throw Error("SIRENA_INTERFACE_FLOW: "+m);},keys=["type","v","copy","palette","layout","composition","motion","pace"];
 if(!spec||typeof spec!=="object"||Array.isArray(spec)||Object.keys(spec).length!==keys.length||Object.keys(spec).some(k=>!keys.includes(k))||spec.type!=="interfaceFlow"||spec.v!==1)fail("нужен один компактный интерфейс из двух действий.");
 if(!plan||!Array.isArray(spec.copy)||spec.copy.length!==5||spec.copy.some((v,i)=>v!==plan.copy[i]))fail("сохрани пять точных подписей, их роли и порядок.");
 const p=spec.palette;if(!Array.isArray(p)||p.length!==4||p.some(c=>typeof c!=="string"||!/^#[0-9a-f]{6}$/i.test(c)))fail("четыре HEX цвета.");
 const [bg,surface,ink,accent]=p;
 if(sirenaKineticContrast(surface,ink)<4.5||sirenaKineticContrast(surface,accent)<4.5||sirenaKineticContrast(surface,bg)<1.12)fail("проверь контраст текста, кнопки и общей панели.");
 if((plan.style==="app"?spec.layout!=="phone":!["panel","split"].includes(spec.layout))||!["card","stack"].includes(spec.composition)||!["slide","rise"].includes(spec.motion)||!["balanced","holdResult"].includes(spec.pace))fail("неподходящая компоновка, анимация или темп.");
 return {...spec,copy:spec.copy.slice(),palette:p.map(c=>c.toLowerCase())};
}
function compileSirenaInterfaceFlow(raw,plan,width,height){
 const s=normalizeSirenaInterfaceFlow(raw,plan),{stages,taps,hold}=sirenaInterfaceFlowTiming(plan,s.pace),[bg,surface,ink,accent]=s.palette,d=plan.duration,unit=Math.min(width,height);
 const phone=s.layout==="phone",split=s.layout==="split",pw=phone?Math.min(.80,height/width*.56):.84,ph=phone?Math.min(.84,pw*width/height/.54):.74,px=.5,py=.5,left=px-pw/2,top=py-ph/2;
 const bodyL=left+pw*(split?.30:.09),bodyW=pw*(split?.64:.82),cx=bodyL+bodyW/2;
 const layers=[],rect=(x,y,w,h,color,extra={})=>layers.push({type:"rect",x,y,w,h,color,radius:Math.round(unit*.016),...extra}),circle=(x,y,r,color,extra={})=>layers.push({type:"circle",x,y,r,color,...extra});
 // Quiet original device/card, no fake status text or logos.
 circle(.18,.19,.16,accent,{opacity:.055});circle(.85,.80,.20,ink,{opacity:.045});
 rect(px,py+.020,pw+.023,ph+.022,ink,{opacity:.18,radius:Math.round(unit*.04)});
 rect(px,py,pw+.018,ph+.018,ink,{radius:Math.round(unit*(phone?.043:.025))});
 rect(px,py,pw,ph,surface,{radius:Math.round(unit*(phone?.037:.023))});
 if(phone){rect(px,top+.022,pw*.24,.009,ink,{radius:Math.round(unit*.007)});rect(px,top+ph-.022,pw*.20,.006,ink,{opacity:.56});}
 else {rect(px,top+ph*.052,pw*.965,ph*.072,ink,{opacity:.075,radius:Math.round(unit*.011)});for(let i=0;i<3;i++)circle(left+pw*(.043+.027*i),top+ph*.052,.0045,i===0?accent:ink,{opacity:i===0?1:.33});}
 if(split)rect(left+pw*.15,top+ph*.54,pw*.22,ph*.76,ink,{opacity:.065,radius:Math.round(unit*.014)});
 // Three neutral progress dots (no numbers/claims), one per actual state.
 for(let i=0;i<3;i++){
  const x=split?left+pw*.15:cx+(i-1)*bodyW*.125,y=split?top+ph*(.32+i*.18):top+ph*.135;
  circle(x,y,.009,ink,{opacity:.18});circle(x,y,.010,accent,{start:stages[i].start/d,end:stages[i].end/d,keys:[{t:stages[i].start/d,opacity:0},{t:stages[i].entry/d,opacity:1},...(i<2?[{t:stages[i].tap/d,opacity:1}]:[]),{t:stages[i].end/d,opacity:i===2?1:0}],easing:"smooth"});
 }
 function animate(layer,index,opacity=1){
  const q=stages[index],x=layer.x,y=layer.y,dx=s.motion==="slide"?bodyW*.052:0,dy=s.motion==="rise"?ph*.044:0;
  const start=q.start/d,entry=q.entry/d,end=q.end/d,holdEnd=(q.tap??q.end)/d,base={x,y,opacity};
  const keys=[{t:start,x:x+dx,y:y+dy,opacity:0},{t:entry,...base},{t:holdEnd,...base}];
  if(q.tap!==null)keys.push({t:end,x:x-dx*.55,y:y-dy*.55,opacity:0});
  return {...layer,start,end,keys,easing:"smooth",flowStage:index};
 }
 const add=(layer,index,opacity)=>layers.push(animate(layer,index,opacity));
 const label=(text,x,y,w,h,size,color,role,index,align="center")=>add({type:"text",text,x,y,w,h,fontSize:size,textAlign:align,fontWeight:role.includes("action")?"700":"900",color,keepWords:true,flowRole:role},index);
 for(let i=0;i<2;i++){
  const titleY=top+ph*(s.composition==="card"?.36:.34),buttonY=top+ph*.70,bw=bodyW*.87,bh=ph*.142;
  if(s.composition==="card")add({type:"rect",x:cx,y:top+ph*.49,w:bodyW*.96,h:ph*.59,color:accent,radius:Math.round(unit*.024)},i,.065);
  add({type:"rect",x:cx,y:top+ph*.235,w:bodyW*.19,h:ph*.009,color:accent,radius:Math.round(unit*.006)},i);
  label(s.copy[i*2],cx,titleY,bodyW*.82,ph*.23,phone?.095:.105,ink,SIRENA_FLOW_ROLES[i*2],i);
  // The actual surface is the only button. Reserve right slot for cursor.
  add({type:"rect",x:cx,y:buttonY,w:bw,h:bh,color:accent,radius:Math.round(unit*.018),flowRole:"button"+(i+1)},i);
  label(s.copy[i*2+1],cx-bw*.07,buttonY,bw*.72,bh*.83,phone?.054:.057,surface,SIRENA_FLOW_ROLES[i*2+1],i);
  const tap=taps[i],targetX=cx+bw*.37,targetY=buttonY,start=(tap-.26)/d,contact=tap/d,end=(tap+.12)/d;
  circle(targetX,targetY,.016,surface,{stroke:ink,strokeWidth:Math.max(1,Math.round(unit*.0035)),flowRole:"tap"+(i+1),start,end,keys:[{t:start,x:targetX+bodyW*.04,y:targetY+ph*.08,opacity:0,scale:1.15},{t:(tap-.17)/d,x:targetX+bodyW*.04,y:targetY+ph*.08,opacity:1,scale:1.15},{t:contact,x:targetX,y:targetY,opacity:1,scale:.73},{t:end,x:targetX,y:targetY,opacity:0,scale:1.45}],easing:"smooth"});
 }
 // Last state is a neutral result card. No green checkmark or invented
 // positive claim: only the exact supplied result, even an error/retry text.
 const resultY=top+ph*.54;
 if(s.composition==="card")add({type:"rect",x:cx,y:resultY,w:bodyW*.96,h:ph*.51,color:accent,radius:Math.round(unit*.024)},2,.065);
 add({type:"circle",x:cx,y:top+ph*.35,r:.041,color:accent},2,.14);
 add({type:"circle",x:cx,y:top+ph*.35,r:.016,color:accent},2);
 label(s.copy[4],cx,resultY,bodyW*.82,ph*.26,phone?.112:.118,ink,"result",2);
 add({type:"rect",x:cx,y:top+ph*.75,w:bodyW*.22,h:ph*.009,color:accent,radius:Math.round(unit*.006)},2);
 return {background:bg,layers,proof:{copy:plan.copy,stages,taps,hold,frame:{left,top,right:left+pw,bottom:top+ph},duration:d}};
}
function validateSirenaInterfaceFlowScene(scene,plan,proof,width,height,{measure=true}={}){
 const fail=m=>{throw Error("SIRENA_INTERFACE_FLOW: "+m);},d=plan.duration,layers=scene.layers||[],texts=layers.filter(l=>l.type==="text"),f=proof.frame;
 if(scene.duration!==d||scene.captions?.length||texts.length!==5||texts.some((l,i)=>l.text!==plan.copy[i]||l.flowRole!==SIRENA_FLOW_ROLES[i]))fail("состав подписей изменился.");
 const pose=(l,t)=>sirenaRigPose(l,t/d,t),shown=(l,t)=>{const p=pose(l,t);return p&&p.opacity>.001;};
 let canvas=null,ctx=null;if(measure){canvas=document.createElement("canvas");ctx=canvas.getContext("2d");if(!ctx)fail("Canvas недоступен.");}
 try{
  for(let i=0;i<3;i++){
   const q=proof.stages[i],group=texts.filter(l=>l.flowStage===i),holdEnd=q.tap??q.end;
   if(holdEnd-q.entry+1e-7<plan.minimum[i])fail("не хватает времени для чтения.");
   for(const l of group){
    if(!shown(l,q.entry)||!shown(l,holdEnd-1e-6)||i>0&&shown(l,proof.taps[i-1]-1e-6)||i<2&&shown(l,q.end+1e-6))fail("нарушен порядок экранов.");
    const box=measure?layoutSirenaMotionText(ctx,l,width,height):null;
    if(box&&(!box.fits||box.size<Math.max(13,Math.floor(Math.min(width,height)*.032))||box.lines.join(" ")!==l.text))fail("текст не помещается целыми словами; сократи подпись или выбери другую компоновку.");
    for(const t of [q.entry,(q.entry+holdEnd)/2,holdEnd-1e-6]){
     const p=pose(l,t),w=box?box.paintWidth/width:l.w,h=box?box.lines.length*box.lh/height:l.h;
     if(!p||p.opacity<.99||p.x-w/2<f.left+.008||p.x+w/2>f.right-.008||p.y-h/2<f.top+.008||p.y+h/2>f.bottom-.008)fail("текст выходит за пределы интерфейса.");
     if(l.flowRole.startsWith("action")){const b=layers.find(x=>x.flowRole==="button"+(i+1)),bp=pose(b,t);if(!bp||p.x-w/2<bp.x-b.w/2+.003||p.x+w/2>bp.x+b.w/2-.003||p.y-h/2<bp.y-b.h/2+.003||p.y+h/2>bp.y+b.h/2-.003)fail("текст действия выходит за кнопку.");}
    }
   }
   if(i<2){
    const b=layers.find(x=>x.flowRole==="button"+(i+1)),c=layers.find(x=>x.flowRole==="tap"+(i+1)),tap=proof.taps[i],bp=b&&pose(b,tap),cp=c&&pose(c,tap);
    if(!bp||!cp||bp.opacity<.99||cp.opacity<.99||Math.abs(cp.x-bp.x)+c.r*Math.min(width,height)/width*cp.scale>b.w/2-.002||Math.abs(cp.y-bp.y)+c.r*Math.min(width,height)/height*cp.scale>b.h/2-.002||shown(texts[(i+1)*2],tap))fail("нажатие не попадает в видимую кнопку или экран сменился слишком рано.");
   }
  }
  // No two screens' text may coexist during the explicit transition.
  const times=[...Array.from({length:101},(_,i)=>i*d/100),...proof.taps,...proof.stages.map(q=>q.entry)];
  for(const t of times){const stages=new Set(texts.filter(l=>shown(l,t)).map(l=>l.flowStage));if(stages.size>1)fail("подписи разных экранов накладываются.");}
 }finally{if(canvas)canvas.width=canvas.height=1;}
 return true;
}
