"use strict";
// Original one-shot, two-person handoff grammar. Descriptors are data only.
function sirenaHandoffIntent(options){
 const style=String(options.style||""),seconds=Number.parseInt(String(options.duration||"5"),10),idea=String(options.idea||"").trim().toLowerCase();
 if(!["Roblox Story Shorts","Toon Stories"].includes(style)||seconds<4||seconds>8||options.experimentalProvider||options.references?.length||options.sculptureTextOnly===false||idea.length>180)return null;
 // Positive grammar, not detection by isolated words. Unsupported modifiers
 // and other actions remain ordinary planning. One explicit pair, one prop.
 const en=idea.match(/^(?:show (?:a )?short (?:3d )?scene (?:of )?)?(?:two (?:people|players|humans|characters)|one (?:person|player|character) and another) (?:pass|hand|give) (?:a |the )?(book|parcel|ball)(?: to the other)?(?: in (?:a |the )?(park|office|studio))?[.!]?$/);
 const ru=idea.match(/^(?:покажи короткую (?:3d )?сцену: )?(?:два (?:человека|игрока|персонажа)|один (?:человек|игрок|персонаж) и другой) (?:передают|передаёт|передает|дают) (книгу|посылку|мяч)(?: другому)?(?: (?:в|на) (парке|офисе|студии))?[.!]?$/);
 const enSingle=idea.match(/^(?:one|a) (?:person|player|character) (?:passes|hands|gives) (?:a |the )?(book|parcel|ball) to another(?: (?:person|player|character))?(?: in (?:a |the )?(park|office|studio))?[.!]?$/);
 const ruSingle=idea.match(/^один (?:человек|игрок|персонаж) (?:передаёт|передает|даёт|дает) другому (книгу|посылку|мяч)(?: в (парке|офисе|студии))?[.!]?$/);
 const m=en||ru||enSingle||ruSingle;if(!m)return null;
 const p={книгу:"book",посылку:"parcel",мяч:"ball",парке:"park",офисе:"office",студии:"studio"};
 return {prop:p[m[1]]||m[1],place:p[m[2]]||m[2]||null,look:style==="Toon Stories"?"soft":"block"};
}
function sirenaHandoffPrompt(options,intent,duration){
 return 'Return one compact JSON scene only, no code: {"scenes":[{"objects":[{"type":"handoff","look":"'+intent.look+'","prop":"'+intent.prop+'","place":"'+(intent.place||"park")+'","actors":[["alex","#ce9875","#493626","#317e89","#374960","hoodie"],["sam","#b77c58","#302925","#bd744b","#273b54","casual"]],"giver":"alex","side":"left","color":"#efd08c","stage":["#b8d4e1","#91a78c"],"exchange":0.52,"reaction":"nod","view":"full"}]}]}. actors two arrays [id,skin,hair,shirt,pants,outfit]; distinct IDs and colors, outfit hoodie/workwear/casual. Giver ID, side left/right, prop color HEX, two stage colors HEX. '+(intent.place?'Place must be '+intent.place+'. ':'Choose park/office/studio. ')+'Exchange time fraction .44–.62, reaction nod/smile, camera full/wide. Show only this single transfer, not a throw or return. Keep look and prop exact; no extra objects, layers, captions, dialogue, camera or code. Original scene. Frame '+options.format+', '+duration+'s. Idea: '+options.idea;
}
function normalizeSirenaHandoff(item){
 const fail=m=>{throw Error("SIRENA_HANDOFF: "+m);};
 const keys=["type","look","prop","place","actors","giver","side","color","stage","exchange","reaction","view"];
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).length!==keys.length||Object.keys(item).some(k=>!keys.includes(k))||item.type!=="handoff")fail("неверные поля.");
 if(!["soft","block"].includes(item.look)||!["book","parcel","ball"].includes(item.prop)||!["park","office","studio"].includes(item.place)||!["left","right"].includes(item.side)||!["nod","smile"].includes(item.reaction)||!["full","wide"].includes(item.view))fail("неподдерживаемое действие.");
 const hex=c=>typeof c==="string"&&/^#[0-9a-f]{6}$/i.test(c),dist=(a,b)=>Math.hypot(...[1,3,5].map(i=>parseInt(a.slice(i,i+2),16)-parseInt(b.slice(i,i+2),16)));
 if(!Array.isArray(item.actors)||item.actors.length!==2)fail("ровно два героя.");
 const actors=item.actors.map(a=>{
  if(!Array.isArray(a)||a.length!==6||typeof a[0]!=="string"||!/^[a-zA-Z0-9_-]{1,16}$/.test(a[0])||!a.slice(1,5).every(hex)||!["hoodie","workwear","casual"].includes(a[5]))fail("неверный облик героя.");
  return [a[0],...a.slice(1,5).map(c=>c.toLowerCase()),a[5]];
 });
 if(actors[0][0]===actors[1][0]||!actors.some(a=>a[0]===item.giver))fail("два уникальных ID и один отправитель.");
 if(!hex(item.color)||!Array.isArray(item.stage)||item.stage.length!==2||!item.stage.every(hex))fail("нужны HEX цвета предмета и окружения.");
 if(dist(actors[0][3],actors[1][3])<65||actors.some(a=>dist(a[3],item.stage[0])<45)||dist(item.color,item.stage[0])<45||dist(item.color,item.stage[1])<45)fail("два героя и предмет должны различаться.");
 if(typeof item.exchange!=="number"||!Number.isFinite(item.exchange)||item.exchange<.44||item.exchange>.62)fail("время передачи .44–.62.");
 return {...item,actors,color:item.color.toLowerCase(),stage:item.stage.map(c=>c.toLowerCase())};
}
function sirenaHandoffWorld(s,w,h){
 const d=Math.max(5.9,3.78/(2*Math.tan(21*Math.PI/180)*Math.min(1,w/h)))*(s.view==="wide"?1.08:1),p=s.side==="left"?-1:1;
 const sky=s.stage[0],ground=s.stage[1];
 return {objects:[s],environment:{terrain:false,skyColor:sky,horizonColor:sky,fogNear:10,fogFar:32,groundColor:ground},camera:{fromPosition:[p*.25,2.28,d],toPosition:[-p*.25,2.22,d],fromTarget:[0,1.25,.1],toTarget:[0,1.30,.1],fov:42,shot:"full"},lights:[{type:"directional",color:"#fff2db",intensity:1.85,position:[-4,7,5]},{type:"ambient",color:"#d6e4ff",intensity:.80},{type:"directional",color:"#e4f0ff",intensity:.75,position:[5,4,-5]}]};
}
function sirenaHandoffCamera(camera,s,base,t){
 // Motivated, continuous push to the object at the exchange. Return to the
 // two-shot for the reaction rather than treating portrait as a wide frame.
 const near=sirenaHandoffEase((t-.08)/(s.exchange-.08))*(1-sirenaHandoffEase((t-s.exchange-.07)/(.96-s.exchange-.07)));
 const portrait=camera.aspect<.85,amt=portrait?.13:.23,dist=base.fromPosition[2]*(1-amt*near),side=s.side==="left"?-1:1;
 camera.position.set(side*(.24-.46*sirenaHandoffEase(t)),2.30-.22*near,dist);
 camera.lookAt(0,1.27+.22*near,.12);camera.updateMatrixWorld(true);
 return near>.23?"medium":"full";
}
function sirenaHandoffTint(THREE,c,other,amount){return "#"+new THREE.Color(c).lerp(new THREE.Color(other),amount).getHexString();}
function sirenaHandoffSurface(THREE,kind,c){
 // Small original deterministic procedural texture; no downloads/Canvas
 // dependency. Linear noise with joints gives material scale at eye level.
 const n=128,data=new Uint8Array(n*n*4);
 const color=new THREE.Color(c),rgb=[color.r,color.g,color.b].map(v=>Math.round(255*THREE.MathUtils.clamp(THREE.ColorManagement.workingToColorSpace(new THREE.Color(v,v,v),THREE.SRGBColorSpace).r,0,1)));
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=(y*n+x)*4,noise=((Math.imul(x+29,374761393)^Math.imul(y+17,668265263))>>>0)%101/100-.5;
   let f=1+noise*.065;
   if(kind==="paver"){
    const xx=(x+((Math.floor(y/32)&1)?16:0))%32,yy=y%32;
    if(xx<2||yy<2)f=.70;else if(xx===2||yy===2)f=.87;else if(xx===31||yy===31)f=1.06;
    f*=.97+.045*Math.sin((Math.floor((x+16*(Math.floor(y/32)&1))/32)+Math.floor(y/32)*5)*2.7);
   }else if(kind==="wood"){
    const row=Math.floor(y/16),xx=(x+(row%3)*43)%128;
    if(y%16===0||xx===0)f=.75;else f*=1+.045*Math.sin(y*1.45+Math.sin(x*.06)*2)+.018*Math.sin(y*2.8+x*.018)+.04*Math.sin(row*2.3);
   }else if(kind==="plaster")f*=1+.018*Math.sin(x*.27)*Math.cos(y*.30);
   for(let j=0;j<3;j++)data[i+j]=Math.max(0,Math.min(255,Math.round(rgb[j]*f)));data[i+3]=255;
 }
 const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}
function sirenaHandoffCreate(THREE,s){
 const root=new THREE.Group(),prop=new THREE.Group(),giverside=s.side==="left"?-1:1;
 const entries=s.actors.map(a=>{
  const sign=a[0]===s.giver?giverside:-giverside,actor=normalizeSirenaBlockActor({type:"character",actorId:a[0],appearance:{skin:a[1],hair:a[2],shirt:a[3],pants:a[4],accent:"#e0d5bc",outfit:a[5]},position:[sign*.95,0,0],rotation:[0,-sign*.36,0]});
  const g=createSirenaBlockActor(THREE,actor,s.look==="soft");root.add(g);g.name=a[0];
  const arm=g.userData.actor.arms.find(a=>a.sign===-sign),hand=arm.elbow.children.find(o=>o.name==="hand");
  return {spec:actor,g,sign,arm,hand};
 });
 const material=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.74});
 const add=(parent,geom,color,pos,name)=>{const m=new THREE.Mesh(geom,material(color));m.position.set(...pos);m.name=name;m.castShadow=m.receiveShadow=true;parent.add(m);return m;};
 const block=(parent,size,c,pos,name)=>add(parent,createSirenaRoundedBlock(THREE,...size,.018),c,pos,name);
 let grip;
 if(s.prop==="book"){
  grip=.195;block(prop,[.335,.425,.105],"#eee8d5",[0,0,0],"page block");for(const z of [-.068,.068])block(prop,[.375,.455,.028],s.color,[0,0,z],"book cover");
  block(prop,[.055,.455,.145],"#6a5140",[-.16,0,0],"cloth-bound spine");
  block(prop,[.19,.105,.009],"#725d49",[.018,.075,.087],"cover label");
  for(const y of [.092,.062])block(prop,[.115,.016,.012],"#e8d9b9",[.02,y,.094],"cover ornament");
  block(prop,[.027,.105,.025],"#a54c3f",[.075,-.254,.025],"ribbon bookmark");
 }else if(s.prop==="parcel"){
  grip=.225;block(prop,[.42,.32,.30],s.color,[0,0,0],"parcel");block(prop,[.075,.324,.304],"#eee0b8",[0,0,0],"packing tape");block(prop,[.12,.09,.009],"#faf5e8",[.10,.055,.155],"shipping label");
 }else{
  grip=.225;add(prop,new THREE.SphereGeometry(.205,24,16),s.color,[0,0,0],"ball");add(prop,new THREE.TorusGeometry(.20,.009,8,36),"#e8e5cd",[0,0,0],"ball seam");
 }
 root.add(prop);
 // Original material and purposeful depth. Every detail belongs to the
 // selected setting; actor/prop space is kept free.
 const tint=(c,o,k)=>sirenaHandoffTint(THREE,c,o,k),stage=new THREE.Group();stage.name="authored setting";root.add(stage);
 const plane=(kind,c,w,h,repeat,pos,rot,name)=>{
   const tex=sirenaHandoffSurface(THREE,kind,c);tex.repeat.set(...repeat);
   const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:tex,roughness:.87,metalness:0}));
   mesh.name=name;mesh.position.set(...pos);mesh.rotation.set(...rot);mesh.receiveShadow=true;mesh.userData.handoffOwnedTexture=tex;stage.add(mesh);return mesh;
 };
 const leaf=(parent,color,pos,scale,detail=1)=>{
   const o=add(parent,new THREE.IcosahedronGeometry(1,detail),color,pos,"foliage");o.scale.set(...scale);return o;
 };
 if(s.place==="park"){
  const paving=tint(s.stage[1],"#bbb7a8",.70),border=tint(paving,"#666a62",.40);
  plane("paver",paving,18,7.2,[5,2.15],[0,.002,1.92],[-Math.PI/2,0,0],"stone pedestrian path");
  for(const z of [-1.72,5.55])block(stage,[18,.085,.14],border,[0,.035,z],"stone path curb");
  // Uneven canopy silhouettes, layered planting in the background; no
  // repeated green spheres like scenery icons. Distance keeps it secondary.
  for(const [x,z,k] of [[-3.7,-3.5,1.18],[2.8,-4.6,1.15],[-.6,-7.2,.88],[5.8,-7.6,1.3],[-6,-8.4,1.25]]){
   const tree=createSirenaSceneProp(THREE,{type:"gardenTree",position:[x,0,z],scale:[k,k*1.25,k],rotation:[0,x*.16,0],color:tint(s.stage[1],"#537654",.62)});stage.add(tree);
  }
  for(let i=0;i<9;i++){
   const x=(i-4)*1.04,z=-2.7-.33*Math.sin(i*2.2),k=.50+.19*Math.sin(i*3.3);
   leaf(stage,tint(s.stage[1],"#496e4f",.52+.17*Math.sin(i*1.7)),[x,k*.43,z],[k*1.5,k,k*.92]);
  }
  const bench=createSirenaSceneProp(THREE,{type:"bench",position:[2.12,0,-2.45],scale:[1,1,1],rotation:[0,-.16,0],color:"#9b7956"});stage.add(bench);
  const lamp=createSirenaSceneProp(THREE,{type:"streetLamp",position:[-2.85,0,-2.45],scale:[.9,.9,.9],rotation:[0,.45,0],color:"#465b56"});stage.add(lamp);
 }else if(s.place==="office"){
  const wood=tint(s.stage[1],"#9c846b",.56),wall=tint(s.stage[0],"#dfd6c6",.20),trim=tint(s.stage[0],"#60584b",.54);
  plane("wood",wood,16,16,[4,7],[0,.002,0],[-Math.PI/2,0,0],"wood plank floor");
  plane("plaster",wall,11,6.5,[3,2],[0,3.25,-3.55],[0,0,0],"plaster wall");
  block(stage,[11,1.02,.12],tint(s.stage[1],"#5e6e64",.48),[0,.51,-3.47],"low painted wainscot");block(stage,[11,.085,.15],trim,[0,1.04,-3.39],"rail");block(stage,[11,.12,.15],trim,[0,.06,-3.37],"baseboard");
  for(const x of [-2.35,2.35]){
   block(stage,[1.54,2.13,.18],"#b5ad9d",[x,2.57,-3.43],"recess");block(stage,[1.43,2.02,.10],"#e0dacf",[x,2.57,-3.32],"window frame");
   const glass=tint(s.stage[0],"#779dae",.66);
   block(stage,[1.27,1.86,.11],glass,[x,2.57,-3.24],"window glass");
   for(const xx of [x-.6,x,x+.6])block(stage,[.043,1.90,.12],"#e6ddcb",[xx,2.57,-3.16],"window mullion");
   block(stage,[1.32,.055,.12],"#e6ddcb",[x,2.57,-3.16],"window cross rail");block(stage,[1.68,.085,.31],"#a69c8a",[x,1.52,-3.14],"deep sill");
  }
  // Off-axis cabinet and a usable object shelf. Do not place contrast edges
  // directly behind the transfer object.
  const cabinet=new THREE.Group();cabinet.position.set(2.1,0,-2.85);stage.add(cabinet);
  block(cabinet,[1.1,1.02,.54],"#a98a67",[0,.51,0],"office cabinet");block(cabinet,[1.18,.06,.60],"#75624c",[0,1.05,0],"cabinet top");
  for(let i=0;i<3;i++){const y=.20+i*.28;block(cabinet,[1.02,.255,.035],"#b49978",[0,y,.285],"drawer");block(cabinet,[.26,.025,.035],"#5e5c55",[0,y,.317],"handle");}
  for(let i=0;i<4;i++)block(cabinet,[.10,.33+(i%2)*.07,.24],i%2?trim:"#786a54",[.15+i*.10,1.20+(i%2)*.035,0],"upright file");
  const plant=new THREE.Group();plant.position.set(-2.45,0,-2.75);stage.add(plant);
  add(plant,new THREE.CylinderGeometry(.25,.18,.35,16),"#94735a",[0,.175,0],"plant pot");for(let i=0;i<6;i++){const a=i*2.4;leaf(plant,"#5e765b",[Math.cos(a)*.20,.51+i*.07,Math.sin(a)*.20],[.20,.27,.12],1);}
 }else{
  const studio=tint(s.stage[0],s.stage[1],.33);
  plane("plaster",studio,18,8,[3,2],[0,4,-4.5],[0,0,0],"matte studio backdrop");
  plane("plaster",studio,30,30,[3,3],[0,.002,0],[-Math.PI/2,0,0],"matte studio floor");
 }
 // Soft local contact gradients support the soles independently of the
 // hardware shadow filter. Shared owned texture, no external image.
 const n=64,rgba=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4,r=Math.hypot((x+.5-n/2)/(n/2),(y+.5-n/2)/(n/2));rgba[i+3]=Math.round(255*Math.pow(Math.max(0,1-r*r),2.8));}
 const shadowTex=new THREE.DataTexture(rgba,n,n,THREE.RGBAFormat);shadowTex.magFilter=shadowTex.minFilter=THREE.LinearFilter;shadowTex.needsUpdate=true;
 const shadowMat=new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,opacity:.25,depthWrite:false});
 for(const e of entries){const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1.52,.90),shadowMat);shadow.rotation.x=-Math.PI/2;shadow.position.set(e.sign*.95,.004,.08);shadow.name="soft sole contact";shadow.userData.handoffOwnedTexture=shadowTex;stage.add(shadow);}
 root.userData.handoff={entries,prop,grip};return root;
}
function sirenaHandoffEase(t){t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);}
function sirenaHandoffArm(THREE,e,target){
 // Analytic two-link reach. Work in world space, then convert orientations
 // back to each parent. The real hand mesh center is the contact socket.
 const {arm,elbow}=e.arm;arm.updateWorldMatrix(true,true);
 const shoulder=arm.getWorldPosition(new THREE.Vector3()),v=target.clone().sub(shoulder),len=v.length(),l1=.31,l2=Math.hypot(.265,.02);
 if(len>l1+l2-.002||len<.055)throw Error("SIRENA_HANDOFF: рука недостижима.");
 v.normalize();const pole=new THREE.Vector3(0,-1,.65);pole.addScaledVector(v,-pole.dot(v)).normalize();
 const along=(l1*l1-l2*l2+len*len)/(2*len),bend=Math.sqrt(Math.max(0,l1*l1-along*along));
 const mid=shoulder.clone().addScaledVector(v,along).addScaledVector(pole,bend);
 const setWorld=(node,axis,dir)=>{const q=new THREE.Quaternion().setFromUnitVectors(axis,dir.normalize());const p=node.parent.getWorldQuaternion(new THREE.Quaternion());node.quaternion.copy(p.invert().multiply(q));node.updateWorldMatrix(true,true);};
 setWorld(arm,new THREE.Vector3(0,-1,0),mid.clone().sub(shoulder));
 setWorld(elbow,new THREE.Vector3(0,-.265,.02).normalize(),target.clone().sub(mid));
}
function sirenaHandoffUpdate(THREE,root,s,t,duration){
 const {entries,prop,grip}=root.userData.handoff,send=entries.find(e=>e.spec.actorId===s.giver),receive=entries.find(e=>e!==send),at=s.exchange;
 t=Math.max(0,Math.min(1,t));for(const e of entries){
  updateSirenaBlockActor(e.g,e.spec,t,duration);
  const a=e.g.userData.actor;a.torso.rotation.set(0,0,0);
  const attention=sirenaHandoffEase((t-.05)/.20)*(1-sirenaHandoffEase((t-at-.05)/.28));
  a.head.rotation.set(.06+.16*attention,-e.sign*(.24+.17*attention),e.sign*.025*attention);
  // Original face pieces are repositioned deterministically, never redrawn.
  for(const pupil of a.pupils){const side=Math.sign(pupil.position.x);pupil.position.x=side*.148-e.sign*.018*attention;pupil.position.y=.226-.014*attention;}
  for(const brow of a.brows){brow.position.y=.314+.025*attention;brow.rotation.z=Math.sign(brow.position.x)*(.08+.04*attention);}

  const reaction=sirenaHandoffEase((t-at-.10)/.14)*(1-sirenaHandoffEase((t-.91)/.09));
  if(e===receive&&s.reaction==="nod")a.head.rotation.x+=.22*Math.sin(reaction*Math.PI);
  if(e===receive&&s.reaction==="smile"){a.mouth.scale.x=1+.55*reaction;a.mouth.scale.y=1+.6*reaction;for(const brow of a.brows)brow.position.y+=.025*reaction;}
  const spare=a.arms.find(x=>x!==e.arm);
  if(e===receive){spare.arm.rotation.z+=spare.sign*.15*reaction;spare.arm.rotation.x-=.13*reaction;spare.elbow.rotation.x-=.18*reaction;}
  e.g.updateMatrixWorld(true);
 }
 const left=new THREE.Vector3(send.sign*.24,1.35,.23),center=new THREE.Vector3(0,1.44,.13),right=new THREE.Vector3(receive.sign*.24,1.35,.23);
 const q=t<=at?sirenaHandoffEase((t-.12)/(at-.12)):sirenaHandoffEase((t-at-.055)/(.94-at-.055));
 prop.position.copy(t<=at?left.lerp(center,q):center.lerp(right,q));prop.rotation.set(0,0,0);prop.updateMatrixWorld(true);
 // Both sockets touch their respective edges at exchange. Release only
 // after the receiver already holds the same world-space object.
 for(const e of entries){
  const owning=e===send?t<=at:t>=at;
  const reach=e===send?1-sirenaHandoffEase((t-at-.055)/.18):sirenaHandoffEase((t-at+.23)/.23);
  const socket=prop.position.clone().add(new THREE.Vector3(e.sign*grip,0,0));
  // Non-owning hand targets the transfer point, not the other actor's
  // moving prop before it arrives. Rest point is physically within reach.
  const meeting=new THREE.Vector3(e.sign*grip,1.44,.13),rest=new THREE.Vector3(e.sign*.66,1.26,.16);
  const target=owning?socket:rest.lerp(meeting,reach);
  sirenaHandoffArm(THREE,e,target);
 }
 root.updateMatrixWorld(true);
 return {owner:t<at?send.spec.actorId:receive.spec.actorId,sockets:entries.map(e=>e.hand.getWorldPosition(new THREE.Vector3()).toArray()),prop:prop.position.toArray()};
}
async function checkSirenaHandoffFraming(scene,width,height,signal){
 const s=scene.objects?.find(o=>o.type==="handoff");if(!s)return [];
 const THREE=await loadSirenaThree();signal?.throwIfAborted();const spec=normalizeSirenaThreeScene(scene),root=sirenaHandoffCreate(THREE,s),camera=new THREE.PerspectiveCamera(42,width/height,.1,1000),report=[];
 try{
  const {entries,prop,grip}=root.userData.handoff;
  const times=[...new Set([...Array.from({length:25},(_,i)=>i/24),s.exchange,s.exchange-.001,s.exchange+.001])].sort((a,b)=>a-b);let previous=null;
  for(const t of times){
   signal?.throwIfAborted();const shot=sirenaHandoffCamera(camera,s,spec.camera,t);const sample=sirenaHandoffUpdate(THREE,root,s,t,spec.duration);
   const ownerIndex=entries.findIndex(e=>e.spec.actorId===sample.owner);
   const error=(i)=>new THREE.Vector3(...sample.sockets[i]).distanceTo(new THREE.Vector3(...sample.prop).add(new THREE.Vector3(entries[i].sign*grip,0,0)));
   if(error(ownerIndex)>.015||Math.abs(t-s.exchange)<.00001&&entries.some((_,i)=>error(i)>.015))throw Error("SIRENA_HANDOFF: контакт рук потерян.");
   if(previous&&new THREE.Vector3(...previous.prop).distanceTo(new THREE.Vector3(...sample.prop))>3*(t-previous.t)+.002)throw Error("SIRENA_HANDOFF: скачок предмета.");
   const bodies=entries.map(e=>measureSirenaProjectedActor(THREE,e.g,camera)),heads=entries.map(e=>measureSirenaProjectedActor(THREE,e.g,camera,true)),hands=entries.map(e=>measureSirenaProjectedActor(THREE,e.hand,camera)),pb=measureSirenaProjectedActor(THREE,prop,camera),bounds=shot==="full"?bodies:heads;
   if([...bounds,...heads,...hands,pb].some(b=>b.behind||b.left<-.97||b.right>.97||b.top>.94||b.bottom<-.96||!Number.isFinite(b.top))||bodies.some(b=>(b.top-b.bottom)/2<.26)||Math.max((pb.right-pb.left)*width,(pb.top-pb.bottom)*height)/(2*Math.min(width,height))<.055)throw Error("SIRENA_HANDOFF: герои или предмет не читаются в кадре.");
   // Compare torso jacket meshes rather than the whole hierarchy, which includes arms/head.
   const chests=entries.map(e=>new THREE.Box3().setFromObject(e.g.userData.actor.torso.children.find(x=>x.name==="jacket"),true));
   const propBox=new THREE.Box3().setFromObject(prop,true);
   if(chests.some(b=>b.intersectsBox(propBox))||chests[0].intersectsBox(chests[1])||bounds.some((b,i)=>i&&Math.min(b.right,bounds[0].right)-Math.max(b.left,bounds[0].left)>.20))throw Error("SIRENA_HANDOFF: герои перекрывают друг друга.");
   for(const e of entries){const feet=e.g.userData.actor.legs.map(l=>new THREE.Box3().setFromObject(l.ankle,true).min.y);if(feet.some(y=>Math.abs(y)>.008))throw Error("SIRENA_HANDOFF: потеряна опора ног.");}
   previous={...sample,t};report.push({...sample,t,shot,contact:error(ownerIndex),bounds,bodies,heads,hands,propBounds:pb});
  }
  return report;
 }finally{disposeSirenaThreeTree(root);}
}
