"use strict";
// A small original event -> reaction SVG beat, not a general story generator.
function sirenaCartoonReactionIntent(options,seconds,request={}){
 const name=String(options.style||""),idea=String(options.idea||"").trim();
 if(name!=="2D Cartoon Animation"||seconds<5||seconds>8||options.duration!==undefined&&Number.parseInt(String(options.duration),10)!==seconds||idea.length>200||options.experimentalProvider||options.sculptureTextOnly===false||options.cartoonReactionTextOnly===false||options.references?.length||options.videoReferenceFrames||request.attachments?.length||request.attachmentData?.length||request.largeAttachmentRefs?.length)return null;
 const en=/^(?:show )?(?:a |the )?(duck|pelican|gull|seagull) watches (?:a |the )?bouncing ball and looks (surprised|delighted)(?: (?:in|on) (?:a |the )?(forest|street|studio))?[.!]?$/i;
 const ru=/^(?:покажи )?(утка|пеликан|чайка) смотрит на прыгающий мяч и (удивляется|радуется)(?: (?:в|на) (лесу|улице|студии))?[.!]?$/iu;
 const m=en.exec(idea)||ru.exec(idea);if(!m)return null;
 const map={утка:"duck",пеликан:"pelican",чайка:"gull",seagull:"gull",удивляется:"surprise",радуется:"delight",surprised:"surprise",delighted:"delight",лесу:"forest",улице:"street",студии:"studio"};
 const key=x=>x?(map[x.toLowerCase()]||x.toLowerCase()):null;
 return {bird:key(m[1]),reaction:key(m[2]),environment:key(m[3]),duration:seconds};
}
function sirenaCartoonReactionPrompt(intent,format){
 return 'Return one compact JSON scene only: '+JSON.stringify({scenes:[{layers:[{type:"cartoonReaction",v:1,bird:intent.bird,prop:"ball",reaction:intent.reaction,environment:intent.environment||"forest",palette:"mint",ball:"#d16a49",beat:.40,framing:"medium"}]}]})+'. Preserve the exact bird, bouncing ball, reaction'+(intent.environment?' and setting':'')+'. Choose environment forest/studio/street when unspecified; palette storybook/daylight/dusk/mint, contrasting ball HEX, first impact beat .32-.46 of shot, framing medium/wide. Original cohesive vector actor sees bouncing ball, reacts only after impact, then settles. No words, links, brands, new objects, other actors or executable code. One '+intent.duration+'s shot '+format+'.';
}
function normalizeSirenaCartoonReaction(spec,intent){
 const fail=()=>{throw Error("SIRENA_CARTOON_REACTION: сохрани героя, прыгающий мяч, реакцию и параметры кадра.");},keys=["type","v","bird","prop","reaction","environment","palette","ball","beat","framing"];
 if(!spec||typeof spec!=="object"||Array.isArray(spec)||Object.keys(spec).length!==keys.length||Object.keys(spec).some(k=>!keys.includes(k))||spec.type!=="cartoonReaction"||spec.v!==1||!intent||spec.bird!==intent.bird||spec.prop!=="ball"||spec.reaction!==intent.reaction||intent.environment&&spec.environment!==intent.environment||!["forest","street","studio"].includes(spec.environment)||!["storybook","daylight","dusk","mint"].includes(spec.palette)||typeof spec.ball!=="string"||!/^#[0-9a-f]{6}$/i.test(spec.ball)||typeof spec.beat!=="number"||!Number.isFinite(spec.beat)||spec.beat<.32||spec.beat>.46||!["medium","wide"].includes(spec.framing))fail();
 const p=SIRENA_PROCEDURAL_KIT_PALETTES[spec.palette];
 if(sirenaKineticContrast(p.ground,spec.ball)<1.25||sirenaKineticContrast(p.outline,spec.ball)<1.3)fail();
 return {...spec,ball:spec.ball.toLowerCase()};
}
function sirenaCartoonReactionMotion(spec,intent,width,height){
 const unit=Math.min(width,height),W=400*width/unit,H=400*height/unit,G=H*.68,scale=spec.framing==="medium"?1.18:.96;
 const birdX=W*.35,ballX=W*.82,r=20*scale,first=spec.beat,d=intent.duration;
 const contacts=[first,first+.18,first+.30],end=first+.34;
 // Piecewise parabolic arc samples (linear interpolation in renderer).
 // All contacts share exactly the same physical ground; all other samples
 // are above it, and decreasing heights give a readable damping sequence.
 const knots=[];
 function arc(a,b,h,fromPeak=false){
  for(let i=0;i<=4;i++){const u=i/4,t=a+(b-a)*u;if(knots.length&&Math.abs(knots.at(-1).t-t)<1e-9)continue;knots.push({t,h:fromPeak?h*(1-u*u):h*4*u*(1-u)});}
 }
 arc(0,first,94*scale,true);arc(first,contacts[1],67*scale);arc(contacts[1],contacts[2],26*scale);
 knots.push({t:end,h:0},{t:1,h:0});
 const points=knots.map(k=>({t:k.t,x:ballX/W+(Math.min(k.t,end)-.12)*.04,y:(G-r-.85-k.h)/H}));
 return {W,H,G,scale,birdX,ballX,r,contacts,points,first,reactStart:first+.045,reactPeak:first+.105,settle:first+.36,d};
}
function compileSirenaCartoonReaction(raw,intent,width,height){
 const s=normalizeSirenaCartoonReaction(raw,intent),m=sirenaCartoonReactionMotion(s,intent,width,height),{W,H,G,scale:S,birdX:X,r,first,reactStart,reactPeak,settle}=m,p=SIRENA_PROCEDURAL_KIT_PALETTES[s.palette],o=p.outline,layers=[];
 const path=sirenaKitPath,ellipse=sirenaKitEllipse,circle=sirenaKitCircle,line=sirenaKitLine,rect=sirenaKitRect,tint=sirenaKitTint;
 const svg=(body,role,extra={})=>({type:"svg",x:.5,y:.5,w:1,h:1,svg:sirenaKitSvg(W,H,body),reactionRole:role,...extra});
 const group=(id,body,tr="")=>'<g id="'+id+'"'+(tr?' transform="'+tr+'"':'')+'>'+body+'</g>';
 const track=(id,pivot,keys)=>({id,pivot,keys,easing:"smooth"});
 // Environment: landscape layers give composition and an identifiable place,
 // not words or random props. All illustrative assets are original vectors.
 let bg='<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="'+p.skyTop+'"/><stop offset="100%" stop-color="'+p.skyBottom+'"/></linearGradient></defs>'+rect(0,0,W,H,"url(#sky)");
 if(s.environment==="forest"){
  bg+=ellipse(W*.67,H*.22,38,38,tint(p.skyBottom,.37),.5)+path("M0 0 L"+(W*.31)+" 0 Q"+W*.23+" "+H*.11+" "+W*.15+" "+H*.085+" Q"+W*.06+" "+H*.20+" 0 "+H*.16+"Z",tint(p.leaf,.17),"none",0,.66)+path("M"+W+" 0 L"+W*.76+" 0 Q"+W*.81+" "+H*.10+" "+W*.90+" "+H*.08+" Q"+W*.95+" "+H*.17+" "+W+" "+H*.13+"Z",tint(p.leaf,.15),"none",0,.58);
  bg+=path("M0 "+(G-145)+" Q"+(W*.18)+" "+(G-265)+" "+(W*.47)+" "+(G-152)+" Q"+(W*.76)+" "+(G-254)+" "+W+" "+(G-156)+" L"+W+" "+G+" L0 "+G+"Z",p.far);
  for(let i=0;i<5;i++)bg+=sirenaKitTree(W*(.03+i*.234),G-24,.64+(i%2)*.19,{...p,leaf:tint(p.leaf,.18),leafLight:tint(p.leafLight,.17)});
  bg+=path("M0 "+(G-40)+" Q"+W*.22+" "+(G-68)+" "+W*.56+" "+(G-27)+" T"+W+" "+(G-41)+" L"+W+" "+H+" L0 "+H+"Z",p.leafLight);
 }else if(s.environment==="street"){
  bg+=ellipse(W*.69,H*.205,29,29,tint(p.skyBottom,.27),.43);
  for(let i=0;i<6;i++){const x=W*i/6,bw=W/6-2,ht=124+(i*43%90);bg+=rect(x,G-ht-28,bw,ht,tint(p.far,i%2?.01:-.07),2);if(i%3===1)bg+=rect(x+bw*.21,G-ht-43,bw*.54,15,tint(p.far,-.08),2);}
  for(let i=0;i<4;i++){const x=W*i/4,bw=W/4-4,ht=83+(i*37%77);bg+=rect(x,G-ht-24,bw,ht,tint(p.mid,i%2?.03:-.08),3)+rect(x-1,G-ht-26,bw+2,5,tint(p.mid,-.17),2)+rect(x+bw*.40,G-49,bw*.23,25,tint(p.outline,.16),2);for(let j=0;j<2;j++)bg+=sirenaKitWindow(x+8+j*(bw*.47),G-ht-8,bw*.24,23,p);}
  bg+=path("M"+(W*.956)+" "+(G-24)+" l0 -98 q0 -15 -15 -15 l-9 0","none",tint(p.outline,.06),3.8)+ellipse(W*.896,G-137,10,3,tint(p.skyBottom,.15));
  bg+=rect(0,G-24,W,24,tint(p.road,.16))+line(0,G-18,W,G-18,p.edge,4);
 }else{
  bg+=ellipse(W*.64,G-112,148,155,tint(p.skyBottom,.26),.65)+path("M0 "+(G-12)+" Q"+W*.5+" "+(G+5)+" "+W+" "+(G-12)+" L"+W+" "+H+" L0 "+H+"Z",p.ground);
 }
 bg+=rect(0,G,W,H-G,p.ground)+line(0,G,W,G,tint(p.ground,-.16),1.4)+path("M0 "+(G+58)+" Q"+W*.43+" "+(G+32)+" "+W+" "+(G+78)+" L"+W+" "+H+" L0 "+H+"Z",tint(p.ground,-.055));
 if(s.environment==="forest")for(const x of [12,W-14,W*.18,W*.89])bg+=path("M"+(x-9)+" "+(G+32)+" q-3 -12 -8 -17 q13 4 17 16 q3 -11 11 -15 q-1 10 -9 17",p.leaf);
 layers.push(svg(bg,"environment"));
 const feetY=G-5*S,hipY=G-49*S,headY=hipY-(s.bird==="pelican"?115:83)*S,headX=X+33*S;
 const at=(x,y,body)=>'<g transform="translate('+x+' '+y+') scale('+S+')">'+body+'</g>';
 layers.push(svg(ellipse(X,G+1,69*S,9*S,o,.18),"birdShadow"));
 // Foot art anchored to ground. Overlapping round ends and coherent torso
 // keep the silhouette connected even while the head/wing emote.
 const foot=(dx,col)=>{const fx=X+dx*S;return line(fx,hipY-2*S,fx-4*S,feetY,col,7*S)+path("M"+(fx-10*S)+" "+feetY+" q"+10*S+" "+(-9*S)+" "+26*S+" "+(-2*S)+" q"+7*S+" "+5*S+" "+(-2*S)+" "+7*S+" l"+(-27*S)+" 0Z",col,o,1.5*S);};
 layers.push(svg(foot(-19,tint(p.beak,-.17))+foot(18,p.beak),"feet"));
 // Character art uses organic curves with a fixed neck junction. Face
 // variants share all silhouette geometry; only brow, pupil and beak change.
 const body=at(X,hipY,path("M-70 -20 Q-84 -27 -91 -45 Q-64 -37 -57 -40 C-47 -66 -10 -75 23 -58 Q51 -50 55 -20 Q48 3 15 10 Q-43 13 -65 -8Z",p.body,o,2.6)+path("M-59 -18 Q-28 4 13 2 Q39 -1 45 -20","none",tint(p.body,-.14),2.6)+path("M-58 -27 Q-51 -45 -35 -51","none","#fff9ed",3,.7));
 const neck=at(X,hipY,path(s.bird==="pelican"?"M14 -42 Q26 -64 25 -91 L24 -120 Q31 -133 43 -122 Q55 -114 51 -88 Q49 -48 39 -31Z":"M10 -42 Q25 -53 24 -78 Q24 -95 40 -90 Q54 -90 54 -72 Q56 -48 39 -31Z",p.body,o,2.5));
 const wing=at(X,hipY,path("M-41 -49 Q-8 -62 18 -38 Q24 -16 -11 -9 Q-39 -10 -61 -23 Q-53 -41 -41 -49Z",p.wing,o,2.5)+path("M-49 -30 Q-24 -18 -4 -25 M-41 -20 Q-20 -11 -7 -18","none",tint(o,.3),1.7));
 const express=s.reaction==="surprise",rotation=express?-13:8;
 const movement=[{t:0,rotation:0},{t:.12,rotation:3},{t:first,rotation:7},{t:reactStart,rotation:5},{t:reactPeak,rotation:rotation},{t:first+.20,rotation:rotation*.65},{t:settle,rotation:0},{t:1,rotation:0}];
 const wingMotion=[{t:0,rotation:0},{t:reactStart,rotation:0},{t:reactPeak,rotation:express?-40:-26},{t:first+.20,rotation:-13},{t:settle,rotation:0},{t:1,rotation:0}];
 const torsoAngle=t=>t<=first?0:t<=reactPeak?(express?-6:5)*Math.max(0,(t-reactStart)/(reactPeak-reactStart)):t>=settle?0:(express?-6:5)*(settle-t)/(settle-reactPeak);
 const jointShift=(x,y,angle)=>{const a=angle*Math.PI/180,dx=x-X,dy=y-hipY;return{x:X+dx*Math.cos(a)-dy*Math.sin(a)-x,y:hipY+dx*Math.sin(a)+dy*Math.cos(a)-y};};
 const bodyKeys=movement.map(k=>({t:k.t,rotation:torsoAngle(k.t)}));
 const wingPivot=[X-12*S,hipY-34*S],facePivot=[headX-3*S,headY+15*S];
 const wingKeys=wingMotion.map(k=>({...k,...jointShift(...wingPivot,torsoAngle(k.t)),rotation:k.rotation+torsoAngle(k.t)}));
 layers.push(svg(group("torso",body+neck)+group("wing",wing),"body",{tracks:[track("torso",[X,hipY],bodyKeys),track("wing",wingPivot,wingKeys)]}));
 const headBase=at(headX,headY,path("M-24 -3 Q-27 -23 -10 -31 Q10 -38 27 -18 Q39 5 16 21 Q-7 30 -23 14Z",p.body,o,2.6)+path("M-16 -28 Q-19 -38 -27 -41 M-8 -32 Q-10 -41 -15 -44","none",o,2.3));
 function face(emote){
  const bill=s.bird==="pelican"?path("M20 -8 Q49 -17 82 -10 Q89 -6 82 0 Q55 5 21 5Z",p.beak,o,2.2):s.bird==="gull"?path("M22 -7 Q43 -10 57 -2 L43 6 L21 5Z",p.beak,o,2.2):path("M21 -7 Q39 -14 55 -6 Q63 0 50 7 L22 6Z",p.beak,o,2.2);
  const lower=s.bird==="pelican"?54:32;
  let art=bill;
  if(emote==="surprise")art+=path("M22 5 Q38 -1 "+(22+lower)+" 0 Q"+(17+lower)+" 18 36 17 Q23 16 22 5Z",tint(o,-.15),o,2.3)+path("M22 15 Q37 24 "+(22+lower)+" 5 Q"+(19+lower)+" 24 36 25 Q25 23 22 15Z",tint(p.beak,-.10),o,2);
  else art+=path("M22 5 Q36 14 "+(22+lower)+" 2 Q"+(19+lower)+" "+(emote==="delight"?17:9)+" 34 "+(emote==="delight"?17:9)+" Q22 12 22 5Z",tint(p.beak,-.08),o,2);
  if(emote==="delight")art+=path("M0 -4 Q8 -17 17 -4","none",o,3.1)+path("M-2 -16 Q7 -21 14 -18","none",o,2)+ellipse(3,10,7,3,tint(p.beak,.15),.7);
  else {art+=ellipse(8,-5,emote==="surprise"?11:8,emote==="surprise"?13:9,"#fffdf6")+circle(12,-4,emote==="surprise"?3.8:5,o)+circle(13,-6,1.6,"#fffdf6")+path(emote==="surprise"?"M-2 -24 Q7 -32 17 -23":"M-3 -18 Q6 -22 15 -18","none",o,2.2);}
  return at(headX,headY,art);
 }
 const mkFace=(id,art,opacityKeys)=>svg(group(id,art),id,{tracks:[track(id,facePivot,movement.map(k=>({...k,...jointShift(...facePivot,torsoAngle(k.t)),rotation:k.rotation+torsoAngle(k.t),opacity:opacityKeys(k.t)})))]});
 // Permanent opaque head, with only the features crossfading at a shared
 // junction. This prevents ghosting the head silhouette during transitions.
 const blend=t=>t<=reactStart?0:t<=reactPeak?(t-reactStart)/(reactPeak-reactStart):t<=first+.20?1:t>=settle?0:1-(t-first-.20)/(settle-first-.20);
 layers.push(mkFace("headBase",headBase,()=>1),mkFace("neutralFace",face("neutral"),t=>1-blend(t)),mkFace("reactionFace",face(s.reaction),blend));
 // Ball uses a material-like original curved panel pattern and independent
 // shadow. A real floor contact, not an arbitrary bob; exact key positions.
 const bx=m.ballX,by=G-r-.85,paint='<defs><radialGradient id="ballPaint" cx="31%" cy="24%" r="76%"><stop offset="0%" stop-color="'+tint(s.ball,.40)+'"/><stop offset="100%" stop-color="'+tint(s.ball,-.25)+'"/></radialGradient></defs>';
 const ballArt=paint+circle(bx,by,r,"url(#ballPaint)",o,1.7)+path("M"+(bx-r*.87)+" "+(by-r*.45)+" Q"+(bx+r*.14)+" "+(by-r*.78)+" "+(bx+r*.87)+" "+(by+r*.46),"none",tint(s.ball,-.34),2)+path("M"+(bx-r*.2)+" "+(by-r*.96)+" Q"+(bx+r*.69)+" "+by+" "+(bx+r*.1)+" "+(by+r*.96),"none",tint(s.ball,-.32),2)+ellipse(bx-r*.32,by-r*.42,r*.24,r*.11,"#fffdf4",.39);
 layers.push(svg(ellipse(bx,G+1,r*.9,4*S,o,.22),"ballShadow",{keys:m.points.map(k=>({t:k.t,x:.5+k.x-bx/W,y:.5,opacity:.12+.21*(1-Math.max(0,(G-r-.85-k.y*H)/(94*S)))}))}));
 layers.push(svg(ballArt,"ball",{keys:m.points.map(k=>({t:k.t,x:.5+k.x-bx/W,y:.5+k.y-by/H}))}));
 return {background:p.skyBottom,layers,proof:{...m,headX,headY,hipY,feetY,contactCount:3,expression:s.reaction,bird:s.bird}};
}
function validateSirenaCartoonReactionScene(scene,intent,proof,width,height){
 const fail=()=>{throw Error("SIRENA_CARTOON_REACTION: нарушены контакт с полом, порядок действия, мимика или границы кадра.");};
 if(scene.duration!==intent.duration||scene.captions?.length||scene.layers.some(l=>l.type!=="svg")||scene.layers.length!==9)fail();
 const {W,H,G,r,contacts,points,reactStart,reactPeak,settle,first,d,birdX,scale:S,headX,headY}=proof,ball=scene.layers.find(l=>l.reactionRole==="ball"),head=scene.layers.find(l=>l.reactionRole==="headBase"),neutral=scene.layers.find(l=>l.reactionRole==="neutralFace"),react=scene.layers.find(l=>l.reactionRole==="reactionFace");
 if(!ball||!head||!neutral||!react||neutral.svg===react.svg||reactPeak<=first||settle>=1||birdX-93*S<8||headX+(intent.bird==="pelican"?85:63)*S>W-8||headY-54*S<8||G+12*S>H-8)fail();
 const at=t=>sirenaRigPose(ball,t,t*d),op=(l,t)=>sirenaRigPose(l.tracks[0],t,t*d,true).opacity;
 for(const t of contacts){const p=at(t),bottom=G+(p.y-.5)*H;if(Math.abs(bottom-G)>1e-5)fail();}
 for(const t of Array.from({length:101},(_,i)=>i/100)){
  const p=at(t),x=proof.ballX+(p.x-.5)*W,y=G-r-.85+(p.y-.5)*H;
  if(x-r<5||x+r>W-5||y-r<5||y+r+.85>G+.001||x-r<headX+(intent.bird==="pelican"?85:63)*S)fail();
  if(t<=first&&op(react,t)>.001||Math.abs(op(react,t)+op(neutral,t)-1)>.001||Math.abs(op(head,t)-1)>.001)fail();
 }
 if(op(react,reactPeak)<.99||op(neutral,reactPeak)>.01||op(react,settle)>.01||op(neutral,settle)<.99||points.filter(k=>k.y<(G-r-20*S)/H).length<4)fail();
 return true;
}
// Raster gate uses the actual sanitized SVG renderer at a bounded 240px
// preview. Mechanical proof alone cannot establish a connected silhouette.
function checkSirenaCartoonReactionRaster(scene,width,height){
 const p=scene.cartoonReactionProof;if(!p)return;
 const fail=()=>{throw Error("SIRENA_CARTOON_REACTION: растровая проверка не подтвердила опору, выражение лица или связность героя.");};
 const f=240/Math.max(width,height),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(width*f));canvas.height=Math.max(1,Math.round(height*f));
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)fail();
 function mask(roles,t){
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);ctx.setTransform(w/width,0,0,h/height,0,0);
  for(const l of scene.layers)if(roles.includes(l.reactionRole))drawSirena2DLayer(ctx,l,t,width,height,t*scene.duration);
  const data=ctx.getImageData(0,0,w,h).data,b={left:w,right:-1,top:h,bottom:-1,count:0};
  for(let i=0;i<data.length;i+=4)if(data[i+3]>128){const x=(i/4)%w,y=Math.floor(i/4/w);b.left=Math.min(b.left,x);b.right=Math.max(b.right,x);b.top=Math.min(b.top,y);b.bottom=Math.max(b.bottom,y);b.count++;}
  return {b,data};
 }
 try{
  const floor=p.G/p.H*h,feet=mask(["feet"],0),neutral=mask(["neutralFace"],p.first-.02),emote=mask(["reactionFace"],p.reactPeak),head=mask(["headBase"],p.reactPeak),body=mask(["body"],p.reactPeak),before=mask(["reactionFace"],p.first),settled=mask(["reactionFace"],p.settle);
  const balls=p.contacts.map(t=>mask(["ball"],t).b),air=mask(["ball"],(p.contacts[0]+p.contacts[1])/2).b;
  let joined=0,changed=0;for(let i=0;i<body.data.length;i+=4){if(body.data[i+3]>128&&head.data[i+3]>128)joined++;
    if((neutral.data[i+3]>128||emote.data[i+3]>128)&&(Math.abs(neutral.data[i+3]-emote.data[i+3])>60||Math.abs(neutral.data[i]-emote.data[i])>30||Math.abs(neutral.data[i+1]-emote.data[i+1])>30))changed++;
  }
  if([feet.b,neutral.b,emote.b,head.b,body.b,...balls,air].some(b=>b.count<4||b.left<1||b.right>=w-1||b.top<1||b.bottom>=h-1)||Math.abs(feet.b.bottom-floor)>2.7||balls.some(b=>Math.abs(b.bottom-floor)>2.7||b.left<=emote.b.right)||air.bottom>floor-5||joined<2||changed<5||before.b.count||settled.b.count)fail();
 }finally{canvas.width=canvas.height=1;}
}
