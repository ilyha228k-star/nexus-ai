"use strict";
// Original small comparison of an incomplete and a completed physical task.
// No reference artwork, text, external asset, executable model output or audio.
function sirenaStickProgressIntent(options,seconds,request={}){
 const idea=String(options.idea||"").trim();
 if(String(options.style||"")!=="Motivational Stick Figures"||seconds<5||seconds>8||options.duration!==undefined&&parseInt(String(options.duration),10)!==seconds||idea.length>180||options.experimentalProvider||options.references?.length||options.videoReferenceFrames||options.sculptureTextOnly===false||options.stickProgressTextOnly===false||request.attachments?.length||request.attachmentData?.length||request.largeAttachmentRefs?.length)return null;
 const en=/^two stick figures try to build a tower[;,:] one hesitates while the other stacks two blocks[.!]?$/i;
 const ru=/^два схематичных человечка строят башню[:;,] один медлит[,:;] второй складывает два кубика[.!]?$/iu;
 return en.test(idea)||ru.test(idea)?{task:"stackTwoBlocks",duration:seconds}:null;
}
function sirenaStickProgressPrompt(intent,format){
 return 'Return one compact JSON scene only: '+JSON.stringify({scenes:[{layers:[{type:"stickProgress",v:1,task:"stackTwoBlocks",palette:["#f7f3eb","#24303a","#d28c34"],tempo:"balanced",layout:"auto"}]}]})+'. Exactly two original stick figures, each starts with two blocks and the same simple tower task. One hesitates; the other lifts and places both blocks one at a time. Choose three contrasting HEX colors [paper, ink, accent], tempo balanced/steady. No words, logos, additional props or people, links or executable code. Engine builds responsive panels, real hand contact, support and progressive result. '+intent.duration+'s '+format+'.';
}
function normalizeSirenaStickProgress(s,intent){
 const fail=()=>{throw Error("SIRENA_STICK_PROGRESS: нужны два точных человечка, два кубика на каждую задачу, контрастная палитра и допустимый темп.");},keys=["type","v","task","palette","tempo","layout"];
 if(!intent||!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).length!==keys.length||Object.keys(s).some(k=>!keys.includes(k))||s.type!=="stickProgress"||s.v!==1||s.task!==intent.task||s.layout!=="auto"||!["balanced","steady"].includes(s.tempo)||!Array.isArray(s.palette)||s.palette.length!==3||s.palette.some(c=>typeof c!=="string"||!/^#[0-9a-f]{6}$/i.test(c)))fail();
 const [paper,ink,accent]=s.palette;if(sirenaKineticContrast(paper,ink)<5||sirenaKineticContrast(paper,accent)<2||sirenaKineticContrast(ink,accent)<1.5)fail();
 return {...s,palette:s.palette.map(c=>c.toLowerCase())};
}
function sirenaStickProgressLayout(width,height){
 const unit=Math.min(width,height),stacked=width/height<1.25,panels=stacked?[{left:.075*width,top:.055*height,w:.85*width,h:.425*height},{left:.075*width,top:.52*height,w:.85*width,h:.425*height}]:[{left:.035*width,top:.075*height,w:.455*width,h:.85*height},{left:.51*width,top:.075*height,w:.455*width,h:.85*height}];
 return {stacked,panels:panels.map(p=>{const H=Math.min(p.w*.61,p.h*.84,unit*.66),x=p.left+p.w*.31,G=p.top+p.h*.90,hipY=G-H*.418,lean=20*Math.PI/180,shoulderX=x+H*.285*Math.sin(lean),shoulderY=hipY-H*.285*Math.cos(lean),tableY=shoulderY+.19*H,b=.09*H;
 return {...p,H,x,G,hipY,lean,shoulderX,shoulderY,tableY,b,source:[x+.14*H,x+.255*H],target:x+.37*H,tableL:x+.082*H,tableR:x+.44*H};})};
}
function compileSirenaStickProgress(raw,intent,width,height){
 const s=normalizeSirenaStickProgress(raw,intent),L=sirenaStickProgressLayout(width,height),[paper,ink,accent]=s.palette,unit=Math.min(width,height),layers=[];
 const blend=(a,b,t)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,"0")).join("");
 const muted=blend(ink,paper,.45),light=blend(ink,paper,.88),low=blend(accent,paper,.76);
 const line=(x1,y1,x2,y2,color,weight)=>({type:"line",x:0,y:0,x1:x1/width,y1:y1/height,x2:x2/width,y2:y2/height,color,lineWidth:weight/unit});
 const rect=(x,y,w,h,color,extra={})=>({type:"rect",x:x/width,y:y/height,w:w/width,h:h/height,color,...extra});
 const block=(p,x,y,role,extra={})=>rect(x,y,p.b,p.b,accent,{stroke:ink,strokeWidth:p.H*.009,radius:p.H*.010,progressRole:role,...extra});
 function table(p){
  // Same architecture and target silhouette on both lanes. No words or
  // decorative symbols posing as progress; only actual objects change.
  layers.push(line(p.left+p.w*.06,p.G,p.left+p.w*.94,p.G,light,p.H*.008));
  layers.push(rect((p.tableL+p.tableR)/2,p.tableY+p.H*.019,p.tableR-p.tableL,p.H*.038,muted,{radius:p.H*.009}));
  for(const x of [p.tableL+p.H*.031,p.tableR-p.H*.03])layers.push(line(x,p.tableY+p.H*.035,x,p.G,muted,p.H*.018));
  for(let i=0;i<2;i++)layers.push(rect(p.target,p.tableY-p.b*(.5+i),p.b,p.b,paper,{stroke:low,strokeWidth:p.H*.012,radius:p.H*.008}));
 }
 if(L.stacked)layers.push(line(width*.075,height*.50,width*.925,height*.50,light,unit*.002));
 else layers.push(line(width*.50,height*.075,width*.50,height*.925,light,unit*.002));
 const wait=L.panels[0],p=L.panels[1];
 table(wait);
 for(let i=0;i<2;i++)layers.push(block(wait,wait.source[i],wait.tableY-wait.b*.5,"waiting-"+i));
 const waiting=buildSirenaStickActor({id:"progress-waiting",x:wait.x/width,groundY:wait.G/height,size:wait.H/unit,action:"hesitate",color:ink,paper,farColor:muted},width,height);
 // Hesitation remains in head tilt, frown and torso. Keep the hands
 // near the hips, not over the blocks (neither block is touched).
 const wt=waiting.layers.find(l=>l.name==="torso");
 for(const [name,base] of [["near-arm",37],["far-arm",24]]){
  const wa=wt.layers.find(l=>l.name===name),we=wa.layers.find(l=>l.name===name+"-elbow");
  wa.keys=[{t:0,rotation:base},{t:.4,rotation:base+11},{t:.65,rotation:base+5},{t:1,rotation:base}];
  we.keys=[{t:0,rotation:15},{t:.4,rotation:31},{t:.65,rotation:23},{t:1,rotation:15}];
 }
 layers.push(waiting);
 table(p);
 // One original grounded actor with a stationary lean, actual two-bone
 // hand IK and a block mounted at the visible hand during the carry.
 const active=buildSirenaStickActor({id:"progress-active",x:p.x/width,groundY:p.G/height,size:p.H/unit,action:"idle",color:ink,paper,farColor:muted},width,height);
 const torso=active.layers.find(l=>l.name==="torso"),arm=torso.layers.find(l=>l.name==="near-arm"),elbow=arm.layers.find(l=>l.name==="near-arm-elbow"),head=torso.layers.find(l=>l.name==="head-joint"),far=torso.layers.find(l=>l.name==="far-arm");
 active.x=p.x/width;active.y=p.hipY/height;active.keys=[{t:0,x:active.x,y:active.y},{t:1,x:active.x,y:active.y}];
 // Recompute fixed grounded legs for the exact constant hip and original
 // ankle points, rather than letting idle breathing lift the actor.
 for(const [j,leg] of active.layers.slice(0,2).entries()){
  const dx=(j?1:-1)*p.H*.095,dy=p.G-p.H*.013-p.hipY,k=sirenaStickLegIK(dx,dy,p.H*.23,p.H*.22,1),kn=leg.layers.find(l=>l.name.endsWith("-knee")),ank=kn.layers.find(l=>l.name.endsWith("-ankle"));
  leg.keys=[{t:0,rotation:k.upper},{t:1,rotation:k.upper}];kn.keys=[{t:0,rotation:k.knee},{t:1,rotation:k.knee}];ank.keys=[{t:0,rotation:k.ankle},{t:1,rotation:k.ankle}];
 }
 torso.keys=[{t:0,rotation:20},{t:1,rotation:20}];
 far.keys=[{t:0,rotation:13},{t:1,rotation:13}];const farElbow=far.layers.find(l=>l.name.endsWith("-elbow"));farElbow.keys=[{t:0,rotation:-28},{t:1,rotation:-28}];
 head.keys=[{t:0,rotation:-20},{t:.7,rotation:-20},{t:.85,rotation:-31},{t:1,rotation:-20}];
 const rest=[p.shoulderX+p.H*.08,p.shoulderY+p.H*.25],a=[p.source[0],p.tableY-p.b*.5],b=[p.source[1],p.tableY-p.b*.5],first=[p.target,p.tableY-p.b*.5],second=[p.target,p.tableY-p.b*1.5];
 const end=s.tempo==="steady"?.82:.74,scale=end/.74,timing=[.10,.34,.43,.74].map(x=>x*scale),[grab1,place1,grab2,place2]=timing;
 const knots=[
 [0,...rest],[grab1,...a],[.135*scale,a[0],p.tableY-p.H*.13],[.17*scale,a[0],p.tableY-p.H*.22],[.26*scale,first[0],p.tableY-p.H*.22],[place1,...first],
 [.39*scale,p.shoulderX+p.H*.10,p.tableY-p.H*.20],[grab2,...b],[.465*scale,b[0],p.tableY-p.H*.15],[.50*scale,b[0],p.tableY-p.H*.26],[.64*scale,second[0],p.tableY-p.H*.26],[place2,...second],
 [end+.045,p.shoulderX+p.H*.12,p.tableY-p.H*.25],[end+.12,p.shoulderX+p.H*.12,p.shoulderY-p.H*.07],[1,p.shoulderX+p.H*.10,p.shoulderY+p.H*.17]
 ];
 const samples=knots.map(([t,x,y])=>{const dx=x-p.shoulderX,dy=y-p.shoulderY,c=Math.cos(p.lean),z=Math.sin(p.lean),k=sirenaStickLegIK(c*dx+z*dy,-z*dx+c*dy,p.H*.16,p.H*.155,1);return {t,u:k.upper,e:k.knee};});
 arm.keys=samples.map(q=>({t:q.t,rotation:q.u}));elbow.keys=samples.map(q=>({t:q.t,rotation:q.e}));
 const hand=elbow.layers.find(l=>l.name==="near-arm-hand");
 function held(i,start,finish){return {type:"rect",name:"progress-held-"+i,progressRole:"active-held-"+i,x:0,y:p.H*.155/height,w:p.b/width,h:p.b/height,color:accent,stroke:ink,strokeWidth:p.H*.009,radius:p.H*.010,start,end:finish,keys:samples.map(q=>({t:q.t,rotation:-20-q.u-q.e}))};}
 elbow.layers=elbow.layers.filter(l=>l!==hand);elbow.layers.push(held(0,grab1,place1),held(1,grab2,place2),hand);
 // At the exact boundary the two co-located identical shapes represent
 // one object, with matching center/rotation. Never duplicate it spatially.
 layers.push(block(p,a[0],a[1],"active-before-0",{end:grab1}),block(p,b[0],b[1],"active-before-1",{end:grab2}),block(p,first[0],first[1],"active-after-0",{start:place1}),block(p,second[0],second[1],"active-after-1",{start:place2}),active);
 return {background:paper,layers,proof:{...L,timing,duration:intent.duration,task:intent.task}};
}
function validateSirenaStickProgressScene(scene,intent,proof,width,height){
 const fail=(reason)=>{throw Error("SIRENA_STICK_PROGRESS: "+reason);};
 if(scene.duration!==intent.duration||scene.captions?.length||scene.layers.some(l=>l.type==="text")||scene.layers.filter(l=>l.rigId).length!==2)fail("нарушена точная задача.");
 const [wait,p]=proof.panels,[g1,e1,g2,e2]=proof.timing,eps=p.H*.012;
 function visit(n,t,parent,out,local=false){
  const a=sirenaRigPose(n,t,t*scene.duration,local);if(!a||a.opacity<.99)return;
  const c=Math.cos(parent.r),s=Math.sin(parent.r),dx=a.x*width,dy=a.y*height,world={x:parent.x+c*dx-s*dy,y:parent.y+s*dx+c*dy,r:parent.r+a.rotation*Math.PI/180};
  if(n.progressRole)out.blocks.push({...world,role:n.progressRole});
  if(n.name)out.joints[n.name]=world;
  for(const l of n.layers||[])visit(l,t,world,out,true);
 }
 function sample(t){
  const out={blocks:[],joints:{}};for(const l of scene.layers)visit(l,t,{x:0,y:0,r:0},out,false);return out;
 }
 for(const t of [...Array.from({length:101},(_,i)=>i/100),g1,e1,g2,e2]){
  const {blocks,joints}=sample(t),w=blocks.filter(b=>b.role.startsWith("waiting-"));
  if(w.length!==2||w.some((b,i)=>Math.abs(b.x-wait.source[i])>eps||Math.abs(b.y-(wait.tableY-wait.b*.5))>eps))fail("в первой задаче изменились предметы.");
  const waiter={blocks:[],joints:{}};visit(scene.layers.find(l=>l.rigId==="progress-waiting"),t,{x:0,y:0,r:0},waiter);
  for(const name of ["near-arm","far-arm"]){const a=waiter.joints[name],b=waiter.joints[name+"-elbow"],c=waiter.joints[name+"-hand"];
   for(const [v,z] of [[a,b],[b,c]])for(let j=0;j<=16;j++){const x=v.x+(z.x-v.x)*j/16,y=v.y+(z.y-v.y)*j/16;if(w.some(k=>Math.abs(x-k.x)<wait.b*.5+wait.H*.016&&Math.abs(y-k.y)<wait.b*.5+wait.H*.016))fail("ожидающий герой закрывает кубики рукой.");}
  }
  const actual=[];
  for(let i=0;i<2;i++){
   const b=blocks.filter(x=>x.role.startsWith("active-")&&x.role.endsWith("-"+i));
   if(!b.length||b.some(x=>Math.hypot(x.x-b[0].x,x.y-b[0].y)>eps||Math.abs(x.r)>1e-5))fail("кубик потерян, раздвоен или повёрнут.");
   const held=b.find(x=>x.role.includes("held")),hand=joints["near-arm-hand"];
   if(held&&(!hand||Math.hypot(held.x-hand.x,held.y-hand.y)>1e-5))fail("нет контакта руки.");
   const grab=i?g2:g1,place=i?e2:e1,expectY=p.tableY-p.b*(i+.5);
   if(t<grab-1e-8&&(Math.abs(b[0].x-p.source[i])>eps||Math.abs(b[0].y-(p.tableY-p.b*.5))>eps)||t>place+1e-8&&(Math.abs(b[0].x-p.target)>eps||Math.abs(b[0].y-expectY)>eps))fail("нет результата подъёма и установки.");
   if(b[0].y+p.b*.5>p.tableY+eps||!held&&(b[0].x-p.b*.5<p.tableL-eps||b[0].x+p.b*.5>p.tableR+eps))fail("кубик проходит через поверхность или выходит за стол.");
   actual.push(b[0]);
  }
  if(Math.abs(actual[0].x-actual[1].x)<p.b-eps&&Math.abs(actual[0].y-actual[1].y)<p.b-eps)fail("кубики пересекаются.");
  for(const name of ["far-leg-ankle","near-leg-ankle"])if(Math.abs(joints[name].y+p.H*.013-p.G)>eps)fail("герой потерял опору.");
  const U=joints["near-arm"],E=joints["near-arm-elbow"],H=joints["near-arm-hand"];if(Math.abs(Math.hypot(U.x-E.x,U.y-E.y)-p.H*.16)>1e-5||Math.abs(Math.hypot(E.x-H.x,E.y-H.y)-p.H*.155)>1e-5)fail("рука изменила длину.");
 }
 return true;
}
