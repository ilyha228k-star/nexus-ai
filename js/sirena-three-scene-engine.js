"use strict";

/* Structured Three.js scene renderer. Agent output is data-only: no arbitrary JS is executed. */
const SIRENA_THREE_VERSION = "0.180.0";
let sirenaThreeModulePromise = null;

function isSirenaThreeScene(scene) {
  if (!scene || typeof scene !== "object") return false;
  const has3DObjects = Array.isArray(scene.objects) && scene.objects.length > 0;
  const has2DLayers = Array.isArray(scene.layers) && scene.layers.length > 0;
  // 2D scenes may carry descriptive environment/camera metadata from the AI.
  // Do not accidentally route them to Three.js, which would ignore vector layers.
  if (has2DLayers && !has3DObjects) return false;
  return Boolean(has3DObjects || scene.environment || scene.camera || (Array.isArray(scene.lights) && scene.lights.length));
}

/* Bounded original block-character rig. The model supplies semantic data, not
 * executable mesh code. Joint lengths, materials and gait are authored once.
 * Local +Z is facing; the root represents sole contact at world y=0. */
const SIRENA_BLOCK_HEIGHT=2.41;
const SIRENA_BLOCK_PALETTE=Object.freeze({skin:"#dba47d",shirt:"#4d777e",pants:"#34445a",hair:"#513828",accent:"#efb45d"});
function normalizeSirenaBlockActor(item){
  const allowed=new Set(["type","actorId","appearance","height","position","fromPosition","toPosition","rotation","motion","phase"]);
  if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(key=>!allowed.has(key)))throw Error("Некорректные поля 3D-персонажа.");
  if(typeof item.actorId!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(item.actorId))throw Error("3D-персонажу нужен стабильный actorId.");
  const finite=(v,lo,hi,label)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<lo||v>hi)throw Error("Некорректное значение "+label+".");return v;};
  const vec=(v,f,label)=>{v=v??f;if(!Array.isArray(v)||v.length!==3)throw Error("Некорректный вектор "+label+".");return v.map(n=>finite(n,-80,80,label));};
  const appearance=item.appearance??{};
  if(typeof appearance!=="object"||Array.isArray(appearance)||Object.keys(appearance).some(k=>!["skin","shirt","pants","hair","accent","outfit"].includes(k)))throw Error("Некорректная внешность 3D-персонажа.");
  const palette=Object.fromEntries(Object.entries(SIRENA_BLOCK_PALETTE).map(([k,v])=>{
    const color=appearance[k]??v;if(typeof color!=="string"||!/^#[a-f0-9]{6}$/i.test(color))throw Error("Цвет персонажа должен быть #RRGGBB.");return[k,color.toLowerCase()];
  }));
  palette.outfit=appearance.outfit??"hoodie";
  if(!["hoodie","workwear","casual"].includes(palette.outfit))throw Error("Доступная одежда: hoodie, workwear, casual.");
  const motion=item.motion??"idle";
  if(!["idle","walk","wave","surprise","point"].includes(motion))throw Error("Доступные движения 3D-персонажа: idle, walk, wave, surprise, point.");
  const position=vec(item.position,[0,0,0],"position"),fromPosition=vec(item.fromPosition,position,"fromPosition"),toPosition=vec(item.toPosition,fromPosition,"toPosition");
  if([position,fromPosition,toPosition].some(v=>Math.abs(v[1])>.0001))throw Error("3D-персонаж ставится подошвами на плоский пол: y=0.");
  const distance=Math.hypot(toPosition[0]-fromPosition[0],toPosition[2]-fromPosition[2]);
  if(motion==="walk"&&distance<.05)throw Error("walk требует маршрут fromPosition → toPosition.");
  if(motion!=="walk"&&distance>.0001)throw Error("Перенос персонажа поддерживается движением walk.");
  const rotation=vec(item.rotation,[0,0,0],"rotation");
  if(rotation[0]!==0||rotation[2]!==0)throw Error("Корневой поворот персонажа разрешён только вокруг оси Y.");
  return {type:"character",actorId:item.actorId,appearance:palette,height:finite(item.height??SIRENA_BLOCK_HEIGHT,1.4,3.2,"height"),position,fromPosition,toPosition,rotation,motion,phase:finite(item.phase??0,0,180,"phase")};
}
function sirenaBlockActorIdentity(a){return JSON.stringify([a.height,a.appearance]);}
function sirenaBlockActorDistance(a){return Math.hypot(a.toPosition[0]-a.fromPosition[0],a.toPosition[2]-a.fromPosition[2]);}
function createSirenaRoundedBlock(THREE,w,h,d,r){
  // Original rounded-rectangle extrusion. One mesh, intentionally simple
  // silhouette with real bevel highlights, not an unconnected cube pile.
  r=Math.min(r,w*.23,h*.23,d*.23);
  const x=w/2-r,y=h/2-r,s=new THREE.Shape();
  s.moveTo(-x,-y);s.lineTo(x,-y);s.lineTo(x,y);s.lineTo(-x,y);s.closePath();
  const geo=new THREE.ExtrudeGeometry(s,{depth:d-2*r,bevelEnabled:true,bevelSize:r,bevelThickness:r,bevelSegments:2,steps:1,curveSegments:2});
  geo.translate(0,0,-(d-2*r)/2);geo.computeVertexNormals();return geo;
}
function createSirenaSoftBlock(THREE,w,h,d){
 const geo=new THREE.SphereGeometry(1,22,16),pos=geo.getAttribute("position"),power=.78,curve=n=>Math.sign(n)*Math.pow(Math.abs(n),power);
 for(let i=0;i<pos.count;i++)pos.setXYZ(i,curve(pos.getX(i))*w/2,curve(pos.getY(i))*h/2,curve(pos.getZ(i))*d/2);
 geo.computeVertexNormals();return geo;
}
function createSirenaBlockActor(THREE,a,soft=false){
  const g=new THREE.Group(),p=a.appearance,mat=(color,roughness=.79)=>new THREE.MeshStandardMaterial({color,roughness,metalness:0});
  const mats={skin:mat(p.skin,.75),shirt:mat(p.shirt),pants:mat(p.pants),hair:mat(p.hair),accent:mat(p.accent),dark:mat("#202837"),sole:mat("#e1dfd7"),eye:mat("#f9f4e7"),ink:mat("#282936"),lip:mat("#744b48")};
  const block=(parent,name,size,pos,material,r=.035)=>{
    const rounded=soft&&["face","ear","jacket","upper sleeve","lower sleeve","hand","upper leg","lower leg","shoe","hair cap","hair back","side swept lock","white eye","eye pupil"].includes(name);
    const mesh=new THREE.Mesh(rounded?createSirenaSoftBlock(THREE,...size):createSirenaRoundedBlock(THREE,...size,r),material);mesh.name=name;mesh.position.set(...pos);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
  };
  const ball=(parent,name,r,pos,scale,m)=>{
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,16,12),m);mesh.name=name;mesh.position.set(...pos);mesh.scale.set(...scale);mesh.castShadow=true;parent.add(mesh);return mesh;
  };
  const node=(parent,name,pos)=>{const n=new THREE.Group();n.name=name;n.position.set(...pos);parent.add(n);return n;};
  const hip=node(g,"hips",[0,.99,0]),torso=node(hip,"torso",[0,0,0]);
  block(torso,"waist",[.76,.21,.44],[0,.04,0],mats.pants);
  block(torso,"jacket",[.81,.65,.48],[0,.43,0],mats.shirt,.06);
  block(torso,"hem",[.83,.095,.49],[0,.14,0],mats.accent,.022);
  if(p.outfit==="hoodie"){
    const hood=ball(torso,"hood",.26,[0,.76,-.17],[1,.75,.52],mats.shirt);
    hood.rotation.x=.18;
    block(torso,"pouch",[.38,.17,.047],[0,.27,.251],mats.shirt,.012);
    for(const sign of [-1,1])block(torso,"drawcord",[.018,.23,.025],[sign*.11,.60,.261],mats.accent,.005);
  }else if(p.outfit==="workwear"){
    block(torso,"utility band",[.76,.105,.052],[0,.55,.25],mats.accent,.012);
    block(torso,"pocket",[.20,.18,.051],[-.21,.39,.26],mats.shirt,.01);
  }else{block(torso,"chest mark",[.20,.09,.027],[-.19,.54,.254],mats.accent,.01);}
  block(torso,"neck",[.24,.16,.25],[0,.80,0],mats.skin);
  const head=node(torso,"head",[0,.90,0]);
  block(head,"face",[.69,.56,.62],[0,.20,0],mats.skin,.083);
  for(const sign of [-1,1])block(head,"ear",[.12,.18,.19],[sign*.345,.17,.01],mats.skin,.027);
  block(head,"hair cap",[.72,.15,.64],[0,.44,-.015],mats.hair,.055);
  block(head,"hair back",[.71,.29,.12],[0,.31,-.29],mats.hair,.028);
  block(head,"side swept lock",[.38,.13,.095],[-.16,.37,.296],mats.hair,.022).rotation.z=-.18;
  const pupils=[],lids=[];
  for(const sign of [-1,1]){
    block(head,"white eye",[.15,.13,.029],[sign*.148,.228,.312],mats.eye,.02);
    pupils.push(block(head,"eye pupil",[.065,.087,.024],[sign*.148,.226,.335],mats.ink,.013));
    block(head,"catchlight",[.018,.022,.011],[sign*.148-.014,.255,.349],mats.eye,.004);
    const brow=block(head,"eyebrow",[.15,.023,.028],[sign*.148,.314,.321],mats.hair,.005);brow.rotation.z=sign*.08;lids.push(brow);
  }
  const nose=ball(head,"nose",.055,[0,.159,.319],[.9,1,.65],mats.skin);
  const mouth=block(head,"mouth",[.15,.029,.018],[0,.078,.324],mats.lip,.006);
  if(soft){
   head.scale.setScalar(1.14);
   for(const n of head.children){
    if(["white eye","eye pupil","catchlight","eyebrow"].includes(n.name)){n.position.z-=.018;if(n.name==="white eye"||n.name==="eye pupil")n.scale.multiplyScalar(1.13);}
    if(n.name==="hair back"){n.position.z=-.235;n.scale.set(.93,1.14,1.4);}
    if(n.name==="side swept lock"){n.position.set(-.12,.405,.274);n.scale.set(.86,.90,.90);n.rotation.z=-.26;}
    if(n.name==="hair cap"){n.geometry.dispose();const geo=new THREE.SphereGeometry(1,24,14,0,Math.PI*2,0,1.20);geo.scale(.375,.34,.345);n.geometry=geo;n.position.set(0,.23,-.008);}
   }
  }
  const arms=[],legs=[];
  for(const sign of [-1,1]){
    const arm=node(torso,"shoulder"+sign,[sign*.455,.65,0]);
    block(arm,"upper sleeve",[.26,.36,.31],[0,-.15,0],mats.shirt,.035);
    if(soft)ball(arm,"shoulder joint",.138,[0,0,0],[1,1,1],mats.shirt);
    const elbow=node(arm,"elbow",[0,-.31,0]);
    block(elbow,"lower sleeve",[.235,.28,.275],[0,-.10,0],mats.shirt,.025);
    if(soft)ball(elbow,"elbow joint",.116,[0,0,0],[1,1,1],mats.shirt);
    block(elbow,"hand",[.22,.19,.25],[0,-.265,.02],mats.skin,.032);
    block(elbow,"cuff",[.24,.065,.28],[0,-.19,0],mats.accent,.012);
    arms.push({sign,arm,elbow});
    const thigh=node(hip,"hip"+sign,[sign*.205,0,0]);
    block(thigh,"upper leg",[.36,.50,.38],[0,-.22,0],mats.pants,.039);
    if(soft)ball(thigh,"hip joint",.16,[0,0,0],[1,1,1],mats.pants);
    const knee=node(thigh,"knee",[0,-.48,0]);
    block(knee,"lower leg",[.325,.45,.34],[0,-.21,0],mats.pants,.032);
    if(soft)ball(knee,"knee joint",.148,[0,0,0],[1,1,1],mats.pants);
    const ankle=node(knee,"ankle",[0,-.46,0]);
    block(ankle,"shoe",[.36,.19,.55],[0,-.035,.087],mats.dark,.05);
    block(ankle,"sole",[.375,.055,.57],[0,-.112,.087],mats.sole,.013);
    block(ankle,"shoe toe mark",[.25,.05,.028],[0,.018,.369],mats.accent,.006);
    legs.push({sign,thigh,knee,ankle});
  }
  g.scale.setScalar(a.height/SIRENA_BLOCK_HEIGHT);
  g.userData.actor={hip,torso,head,arms,legs,mouth,pupils,brows:lids};
  return g;
}
function updateSirenaBlockActor(g,a,progress,duration){
  const d=g.userData.actor,time=progress*duration+a.phase,cycle=Math.PI*2;
  const mix=(x,y)=>x+(y-x)*progress;
  g.position.set(...a.fromPosition.map((v,i)=>mix(v,a.toPosition[i])));
  const walking=a.motion==="walk",dx=a.toPosition[0]-a.fromPosition[0],dz=a.toPosition[2]-a.fromPosition[2];
  g.rotation.set(0,walking?Math.atan2(dx,dz):a.rotation[1],0);
  const factor=a.height/SIRENA_BLOCK_HEIGHT,localSpeed=walking?sirenaBlockActorDistance(a)/(duration*factor):0;
  const period=walking?Math.max(.62,Math.min(1.12,.92/(.65+localSpeed*.36))):1;
  const beat=time/period;
  // Keep idle knees almost straight; lower the hips only as much as the
  // active stride requires. Hard-coded low hips looked like a perpetual squat.
  const targets=d.legs.map((_,i)=>{
    const phase=((beat+i*.5)%1+1)%1,stance=.60,step=localSpeed*period*stance;
    let z=0,lift=0;
    if(walking){
      if(phase<stance)z=step*(.5-phase/stance);
      else{const q=(phase-stance)/(1-stance),smooth=q*q*(3-2*q);z=step*(smooth-.5);lift=.15*Math.sin(Math.PI*q);}
    }
    return {z,lift};
  });
  const reach=.928;
  const desired=walking?1.054+.007*Math.cos(beat*cycle*2):1.063+.003*Math.sin(time*2.1);
  d.hip.position.y=Math.min(desired,...targets.map(({z,lift})=>.1395+lift+Math.sqrt(Math.max(.01,reach*reach-z*z))));
  d.torso.rotation.set(walking?.03:0,walking?.055*Math.sin(beat*cycle):.022*Math.sin(time*1.6),walking?.026*Math.cos(beat*cycle):0);
  d.head.rotation.set(.015*Math.sin(time*2.3),.05*Math.sin(time*1.5),0);
  d.mouth.scale.set(1,1,1);d.mouth.rotation.z=0;
  const gesture=Math.sin(Math.PI*Math.min(1,Math.max(0,progress)))**2;
  if(a.motion==="surprise"){d.head.rotation.x=-.12*gesture;d.mouth.scale.y=1+3.2*gesture;}
  // Two-bone sagittal inverse kinematics: a planted foot moves backwards
  // relative to the linear root at exactly root speed through stance.
  // Swing arcs lift the foot; its absolute sole stays on y=0 in stance.
  for(let i=0;i<d.legs.length;i++){
    const leg=d.legs[i],{z,lift}=targets[i];
    const down=d.hip.position.y-(.1395+lift),L1=.48,L2=.46;
    const len=Math.min(L1+L2-.0001,Math.max(.04,Math.hypot(down,z)));
    const base=Math.atan2(z,down),bend=Math.acos(Math.max(-1,Math.min(1,(L1*L1+len*len-L2*L2)/(2*L1*len))));
    const upper=base+bend,lower=Math.atan2(z-L1*Math.sin(upper),down-L1*Math.cos(upper));
    leg.thigh.rotation.x=-upper;leg.knee.rotation.x=upper-lower;leg.ankle.rotation.x=lower;
  }
  for(let i=0;i<d.arms.length;i++){
    const {arm,elbow,sign}=d.arms[i];arm.rotation.set(walking?sign*.48*Math.sin(beat*cycle):.025*Math.sin(time*2.1),0,sign*.17);elbow.rotation.set(-.14,0,0);
    if(a.motion==="wave"&&sign===1){arm.rotation.z=.17+1.98*gesture;elbow.rotation.x=-.70*gesture;elbow.rotation.z=.30*Math.sin(time*cycle*2)*gesture;}
    if(a.motion==="point"&&sign===1){arm.rotation.x=-1.35*gesture;elbow.rotation.x=-.08;}
    if(a.motion==="surprise"){arm.rotation.z=sign*(.17+.92*gesture);elbow.rotation.x=-.52*gesture;}
  }
  g.updateMatrixWorld(true);
}
// Original limited paper-character rig. A real alpha-textured 3D plane, not
// a screen-space overlay; the card shares depth/camera with the environment.
function normalizeSirenaHybridActor(item){
 const fail=m=>{throw Error("SIRENA_HYBRID_PLAN: "+m);};
 const keys=new Set(["type","actorId","place","motion","direction","view","outfit","palette","world"]);
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!keys.has(k))||item.type!=="hybridActor"||typeof item.actorId!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(item.actorId))fail("некорректный формат персонажа.");
 if(!["park","street"].includes(item.place)||!["walk","wave"].includes(item.motion)||!["left","right"].includes(item.direction)||!["full","wide"].includes(item.view)||!["coat","hoodie"].includes(item.outfit))fail("неизвестный тип сцены или движения.");
 const colors=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(c=>typeof c==="string"&&/^#[0-9a-f]{6}$/i.test(c));
 if(!colors(item.palette,4)||!colors(item.world,3))fail("palette=[skin,hair,top,pants], world=[sky,ground,accent], HEX only.");
 if(new Set(item.palette.map(c=>c.toLowerCase())).size<3)fail("нужна различимая палитра одежды/лица.");
 return {type:"hybridActor",actorId:item.actorId,place:item.place,motion:item.motion,direction:item.direction,view:item.view,outfit:item.outfit,palette:item.palette.slice(),world:item.world.slice()};
}
const SIRENA_HYBRID_HEIGHT=2.45,SIRENA_HYBRID_WIDTH=1.96;
function sirenaHybridX(spec,t){return spec.motion==="walk"?(spec.direction==="right"?1:-1)*(t-.5)*3.15:0;}
function sirenaHybridWorld(spec,width,height){
 const [sky,ground,accent]=spec.world,objects=[spec],park=spec.place==="park";
 const box=(position,scale,color)=>objects.push({type:"box",position,scale,color,roughness:.88});
 const prop=(type,position,scale,color)=>objects.push({type,position,scale,color});
 // Route at z=0 stays clear. Near/far props occupy different actual depths.
 box([0,-.028,0],[26,.06,2.5],park?"#d2c5ac":"#bfc4c4");
 if(park){
  for(const [x,z,sc] of [[-4.1,-2.8,1.1],[3.7,-3.9,1.3],[1.25,-7.8,1.20],[-6.1,-7,1.15],[7,-8,1.2],[-2.9,-11,.9],[4.8,-13,1.25]])prop("gardenTree",[x,0,z],[sc,sc,sc],accent);
  prop("bench",[2.3,0,-2.25],[1,1,1],"#b68350");prop("streetLamp",[-2.8,0,-2.1],[.85,.85,.85],"#46545b");
  for(const x of [-5,5])box([x,.10,1.75],[1.8,.20,.64],"#b8b29e");
  // Small path edges and low planted clusters strengthen actual depth.
  for(const z of [-1.29,1.29])box([0,.004,z],[26,.035,.055],"#b6b3a3");
  for(const [x,z,sc] of [[-1.7,-4.8,.42],[2.8,-5.5,.48],[-3.7,-5.1,.38]])objects.push({type:"rock",position:[x,.19,z],scale:[sc,.7*sc,sc],color:"#9da99b",roughness:.95});

 }else{
  box([0,-.014,-4],[28,.03,4.2],"#48505a");box([0,.02,-2.04],[28,.10,.13],"#ddddcf");
  for(let i=-4;i<=4;i++)box([i*2.8,.018,-4.1],[1.35,.014,.07],"#e0d6b9");
  for(const [x,z,sc,c] of [[-5.7,-6.8,1.2,"#c4a184"],[-1.4,-7.2,1.3,accent],[3.1,-7.5,1.45,"#b7c8c4"],[7,-8.1,1.4,"#a79b91"]])prop("facade",[x,0,z],[sc,sc,sc],c);
  prop("streetLamp",[-2.7,0,-1.75],[.95,.95,.95],"#535d61");prop("bench",[3.2,0,-1.5],[.9,.9,.9],"#af805d");
  box([-1.4,2.18,-6.15],[1.7,.10,.9],"#e3d3a8");box([-1.4,2.07,-5.77],[1.7,.16,.08],accent);
  for(const x of [-4,4])box([x,.06,1.15],[.65,.12,.12],"#a4adad");

 }
 const dist=spec.view==="wide"?8.7:6.9,shift=spec.motion==="walk"?.69:0,from=sirenaHybridX(spec,0)*shift,to=sirenaHybridX(spec,1)*shift;
 // A stationary wave is an expression shot, not a walking-wide establishing
 // shot. Keep the same spatial card, shadows, street and palette, but move
 // closer with a short lateral dolly so the gesture reads at phone size.
 const waveDist=spec.view==="wide"?6.4:5.8;
 const camera=spec.motion==="wave"?{fromPosition:[.46,2.25,waveDist],toPosition:[.12,2.15,waveDist*.97],fromTarget:[0,1.22,0],toTarget:[0,1.22,0],fov:43}:{fromPosition:[from+.38,2.85,dist],toPosition:[to+.38,2.75,dist],fromTarget:[from,1.22,0],toTarget:[to,1.22,0],fov:43};
 return {objects,environment:{terrain:false,skyColor:sky,horizonColor:"#d9dfdf",groundColor:ground,fogNear:20,fogFar:65},camera,lights:[{type:"directional",color:"#fff4d9",intensity:2.2,position:[-5,8,5]},{type:"ambient",color:"#e3efff",intensity:.66}]};
}
function sirenaHybridFoot(spec,time,duration,index){
 // Foot is truly stationary along the travel direction during stance:
 // body advance per half-cycle equals the inverse sprite offset.
 const period=1.10,speed=3.15/duration,phase=((time/period+index*.5)%1+1)%1,stride=speed*period;
 if(spec.motion!=="walk")return {x:index?-.14:.14,lift:0,stance:true};
 const stance=phase<.5,x=stance?stride*(.25-phase):stride*(-.25+(phase-.5));
 return {x,lift:stance?0:.18*Math.sin((phase-.5)*2*Math.PI),stance};
}
function sirenaHybridWavePose(t,duration){
 const clamp=Math.max(0,Math.min(1,t/.17,(1-t)/.16)),raise=clamp*clamp*(3-2*clamp);
 // Rotate articulated fixed-length limbs rather than stretching between
 // near-face coordinates. The open palm sweeps outside the face silhouette.
 const a=.117+raise*(1.56-.117),b=raise*(2.25+.33*Math.sin(t*duration*7));
 const elbow=[278+67*Math.sin(a),254+67*Math.cos(a)],hand=[elbow[0]+53*Math.sin(b),elbow[1]+53*Math.cos(b)];
 return {raise,elbow,hand};
}
function drawSirenaHybridPaper(ctx,spec,t,duration){
 const w=512,h=640,base=618,scale=640/SIRENA_HYBRID_HEIGHT,outline="#27343d",[skin,hair,top,pants]=spec.palette,time=t*duration;
 ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(w/2,0);ctx.scale(spec.direction==="left"?-1:1,1);ctx.translate(-w/2,0);
 const path=(draw,fill,stroke=outline,width=5)=>{ctx.beginPath();draw(ctx);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineJoin="round";ctx.lineCap="round";ctx.stroke();}};
 const ellipse=(x,y,rx,ry,col,stroke=outline,width=4)=>path(c=>c.ellipse(x,y,rx,ry,0,0,Math.PI*2),col,stroke,width);
 const limb=(pts,width,color)=>{path(c=>{c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);},null,outline,width+8);path(c=>{c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);},null,color,width);};
 const bob=spec.motion==="walk"?3*Math.sin(time*2*Math.PI/1.10*2):0,hipY=408+bob,shoulderY=254+bob;
 // Back limb, then torso, then front limb with distinct silhouettes.
 const farArm=spec.motion==="walk"?34*Math.sin(time*2*Math.PI/1.10):8;
 limb([[237,shoulderY],[209+farArm*.5,318+bob],[215+farArm,372+bob]],39,top);
 ellipse(215+farArm,378+bob,17,18,skin);
 for(const [i,col] of [[1,pants],[0,pants]]){
   const f=sirenaHybridFoot(spec,time,duration,i),x=256+f.x*scale+(i===1?-11:11),y=base-f.lift*scale;
   const kneeX=(254+x)/2+(f.stance?0:21),kneeY=506-f.lift*scale*.45;
   limb([[254+(i===1?-9:9),hipY],[kneeX,kneeY],[x,y-19]],i===1?42:47,col);
   path(c=>{c.moveTo(x-22,y-30);c.quadraticCurveTo(x+7,y-41,x+22,y-21);c.quadraticCurveTo(x+49,y-19,x+47,y-4);c.lineTo(x-23,y-4);c.closePath();},"#403b3c",outline,5);
 }
 // Coat/hoodie, cuffs, collar, cloth seam and pocket, deliberately no logo.
 path(c=>{c.moveTo(210,234+bob);c.quadraticCurveTo(250,222+bob,290,237+bob);c.quadraticCurveTo(309,269+bob,302,325+bob);c.lineTo(313,420+bob);c.quadraticCurveTo(255,440+bob,201,420+bob);c.lineTo(203,335+bob);c.quadraticCurveTo(193,267+bob,210,234+bob);c.closePath();},top);
 if(spec.outfit==="hoodie"){path(c=>{c.moveTo(215,242+bob);c.quadraticCurveTo(253,280+bob,286,240+bob);c.quadraticCurveTo(267,228+bob,252,228+bob);c.closePath();},top);path(c=>{c.moveTo(247,265+bob);c.lineTo(242,298+bob);c.moveTo(264,263+bob);c.lineTo(269,293+bob);},null,outline,4);}
 else{path(c=>{c.moveTo(224,239+bob);c.lineTo(254,278+bob);c.lineTo(282,239+bob);c.moveTo(254,279+bob);c.lineTo(257,420+bob);},null,outline,4);}
 path(c=>{c.moveTo(231,357+bob);c.lineTo(278,357+bob);c.lineTo(285,385+bob);c.quadraticCurveTo(259,397+bob,225,385+bob);c.closePath();},top,outline,3);
 ellipse(254,225+bob,30,32,skin);
 // Curved face/hair silhouette, cheek and nose, small expressive eyes.
 path(c=>{c.moveTo(190,115+bob);c.quadraticCurveTo(180,66+bob,232,49+bob);c.quadraticCurveTo(296,24+bob,326,78+bob);c.quadraticCurveTo(340,110+bob,330,136+bob);c.lineTo(342,156+bob);c.quadraticCurveTo(346,165+bob,326,173+bob);c.quadraticCurveTo(323,217+bob,278,225+bob);c.quadraticCurveTo(229,231+bob,207,198+bob);c.quadraticCurveTo(188,168+bob,190,115+bob);c.closePath();},skin);
 path(c=>{c.moveTo(191,153+bob);c.quadraticCurveTo(159,114+bob,190,75+bob);c.quadraticCurveTo(212,30+bob,270,41+bob);c.quadraticCurveTo(326,36+bob,337,94+bob);c.quadraticCurveTo(309,81+bob,285,74+bob);c.quadraticCurveTo(270,110+bob,224,105+bob);c.lineTo(216,151+bob);c.quadraticCurveTo(205,135+bob,191,153+bob);c.closePath();},hair);
 ellipse(210,159+bob,15,20,skin);path(c=>{c.moveTo(208,153+bob);c.quadraticCurveTo(220,157+bob,210,170+bob);},null,outline,3);
 const blink=Math.abs(time-2.05)<.08;
 if(blink)path(c=>{c.moveTo(283,134+bob);c.quadraticCurveTo(294,141+bob,305,134+bob);},null,outline,4);
 else{ellipse(294,133+bob,11,14,"#fff9ed",outline,3);ellipse(299,134+bob,4.8,7.2,outline,null);}
 path(c=>{c.moveTo(279,112+bob);c.quadraticCurveTo(291,106+bob,303,113+bob);},null,hair,5);
 path(c=>{c.moveTo(293,184+bob);c.quadraticCurveTo(307,194+bob,319,184+bob);},null,outline,3);
 // Near arm wave or reciprocal walk; contiguous hand remains attached.
 const ang=time*2*Math.PI/1.10,arm=spec.motion==="walk"?-43*Math.sin(ang):0,wave=spec.motion==="wave",pose=wave?sirenaHybridWavePose(t,duration):null,raise=pose?.raise||0;
 const elbow=pose?.elbow||[286+arm*.43,322+bob],hand=pose?.hand||[286+arm,374+bob];
 limb([[278,shoulderY],elbow,hand],43,top);
 const palmY=hand[1]+8-18*raise;
 if(wave){
  // Fingers extend continuously from beneath the palm instead of suddenly
  // switching hand silhouettes. Roots remain hidden by the attached palm.
  const v=Math.max(0,Math.min(1,(raise-.25)/.55)),open=v*v*(3-2*v),x=hand[0];
  for(const [dx,spread,length] of [[-9,-7,24],[-3,-3,34],[4,2,29],[10,7,20]]){
   const draw=c=>{c.moveTo(x+dx,palmY-7);c.lineTo(x+dx+spread*open,palmY-7-length*open);};
   path(draw,null,outline,10);path(draw,null,skin,7);
  }
  const thumb=c=>{c.moveTo(x-10,palmY+1);c.lineTo(x-10-15*open,palmY+1-11*open);};
  path(thumb,null,outline,11);path(thumb,null,skin,8);
 }
 ellipse(hand[0],palmY,16,20,skin);
 ctx.restore();
}
function createSirenaHybridActor(THREE,spec){
 const root=new THREE.Group();root.name=spec.actorId;
 const canvas=document.createElement("canvas");canvas.width=512;canvas.height=640;
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=THREE.LinearFilter;
 const card=new THREE.Mesh(new THREE.PlaneGeometry(SIRENA_HYBRID_WIDTH,SIRENA_HYBRID_HEIGHT),new THREE.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.12,depthTest:true,depthWrite:true,side:THREE.DoubleSide}));
 card.name="illustrated paper actor";card.position.y=SIRENA_HYBRID_HEIGHT/2-(640-614)/640*SIRENA_HYBRID_HEIGHT;root.add(card);
 const shadow=new THREE.Mesh(new THREE.CircleGeometry(1,32),new THREE.MeshBasicMaterial({color:"#1b262c",transparent:true,opacity:.20,depthWrite:false}));
 shadow.name="ground contact";shadow.rotation.x=-Math.PI/2;shadow.scale.set(.54,.27,1);shadow.position.y=.036;root.add(shadow);
 root.userData.hybrid={card,texture,canvas};root.userData.hybridOwnedTexture=texture;
 return root;
}
function updateSirenaHybridActor(root,spec,t,duration,camera,paint=true){
 const a=root.userData.hybrid;root.position.set(sirenaHybridX(spec,t),0,0);
 a.card.rotation.y=Math.atan2(camera.position.x-root.position.x,camera.position.z-root.position.z);
 if(paint){drawSirenaHybridPaper(a.canvas.getContext("2d"),spec,t,duration);a.texture.needsUpdate=true;}
 root.updateMatrixWorld(true);
}
async function checkSirenaHybridFraming(scene,width,height,signal){
 const checked=normalizeSirenaThreeScene(scene),a=checked.objects.find(o=>o.type==="hybridActor");if(!a)return [];
 const THREE=await loadSirenaThree(),root=createSirenaHybridActor(THREE,a),c=checked.camera,cam=new THREE.PerspectiveCamera(c.fov,width/height,.1,1000),report=[];
 try{for(const t of [0,.25,.5,.75,1]){
   signal?.throwIfAborted();applySirenaThreeCamera(cam,c,t);updateSirenaHybridActor(root,a,t,checked.duration,cam,false);
   const pts=[];for(const x of [-.39,.39])for(const y of [-.49,.49])pts.push(new THREE.Vector3(x*SIRENA_HYBRID_WIDTH,y*SIRENA_HYBRID_HEIGHT,0).applyMatrix4(root.userData.hybrid.card.matrixWorld).project(cam));
   const X=pts.map(v=>v.x),Y=pts.map(v=>v.y),heightFraction=(Math.max(...Y)-Math.min(...Y))/2;
   if(pts.some(v=>!Number.isFinite(v.x+v.y+v.z)||v.z<0||v.z>1||Math.abs(v.x)>.97||Math.abs(v.y)>.97)||heightFraction<.31)throw Error("SIRENA_HYBRID_PLAN: персонаж слишком мелкий или выходит из кадра.");
   report.push({t,heightFraction,x:root.position.x,y:root.position.y});
 }return report;}finally{disposeSirenaThreeTree(root);}
}
// Bounded original comedy beat: one soft-model actor, one harmless prop.
function normalizeSirenaToonBeat(item){
 const fail=m=>{throw Error("SIRENA_TOON_PLAN: "+m);};
 const keys=new Set(["type","actorId","event","side","view","appearance","propColor","stage"]);
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!keys.has(k))||item.type!=="toonBeat"||typeof item.actorId!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(item.actorId))fail("некорректные поля персонажа.");
 if(!["ballBounce","hatFall"].includes(item.event)||!["left","right"].includes(item.side)||!["full","wide"].includes(item.view))fail("неизвестный безопасный комический эпизод.");
 if(!item.appearance||Object.keys(item.appearance).length!==6||!["skin","shirt","pants","hair","accent","outfit"].every(k=>Object.hasOwn(item.appearance,k)))fail("выбери полную палитру и одежду.");
 const actor=normalizeSirenaBlockActor({type:"character",actorId:item.actorId,appearance:item.appearance,motion:"idle"});
 const hex=c=>typeof c==="string"&&/^#[a-f0-9]{6}$/i.test(c);
 if(!hex(item.propColor)||!Array.isArray(item.stage)||item.stage.length!==2||item.stage.some(c=>!hex(c)))fail("цвет реквизита и два цвета сцены — HEX.");
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),dist=(a,b)=>Math.hypot(...rgb(a).map((v,i)=>v-rgb(b)[i]));
 if(dist(item.propColor,item.stage[0])<55||dist(item.propColor,item.stage[1])<55||dist(actor.appearance.shirt,item.stage[0])<40)fail("реквизит и герой должны выделяться на фоне.");
 return {type:"toonBeat",actorId:item.actorId,event:item.event,side:item.side,view:item.view,appearance:actor.appearance,propColor:item.propColor.toLowerCase(),stage:item.stage.map(c=>c.toLowerCase())};
}
function sirenaToonActorSpec(s){return normalizeSirenaBlockActor({type:"character",actorId:s.actorId,appearance:s.appearance,motion:"idle",position:[0,0,0],rotation:[0,(s.side==="left"?-.12:.12),0]});}
function sirenaToonWorld(s,w,h){
 const ball=s.event==="ballBounce",dist=s.view==="wide"?9.6:ball?9.0:7.3,side=s.side==="left"?-1:1,from=ball?side*.90:0,to=ball?side*.25:0;
 // The falling-hat gag has a vertical action arc. Frame the face/reaction
 // larger and centre the entire arc, without changing the prop, rig or pose.
 // The bouncing-ball path still needs its original wider lateral composition.
 const hatDist=s.view==="wide"?6.8:6.5;
 const camera=ball?{fromPosition:[from+side*.35,2.7,dist],toPosition:[to-side*.28,2.6,dist*.95],fromTarget:[from,1.64,0],toTarget:[to,1.57,0],fov:44}:{fromPosition:[side*.25,2.45,hatDist],toPosition:[-side*.22,2.35,hatDist*.95],fromTarget:[0,1.93,0],toTarget:[0,1.75,0],fov:44};
 return {objects:[s],environment:{terrain:false,skyColor:s.stage[0],horizonColor:s.stage[0],groundColor:s.stage[1],fogNear:22,fogFar:70},camera,lights:[{type:"directional",color:"#fff3da",intensity:2.5,position:[-4,7,6]},{type:"ambient",color:"#dce8ff",intensity:.8}]};
}
function createSirenaToonBeat(THREE,s){
 const root=new THREE.Group(),actor=createSirenaBlockActor(THREE,sirenaToonActorSpec(s),true),prop=new THREE.Group();
 root.name=s.actorId;root.add(actor,prop);prop.name=s.event==="ballBounce"?"bouncing ball":"falling hat";
 const mat=(c,r=.60)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:0});
 const add=(g,m,x,y,z,name)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.name=name;o.castShadow=o.receiveShadow=true;prop.add(o);return o;};
 if(s.event==="ballBounce"){
  add(new THREE.SphereGeometry(.27,28,20),mat(s.propColor,.46),0,0,0,"round ball");
  add(new THREE.TorusGeometry(.254,.018,8,40),mat("#e8e5cb"),0,0,0,"ball stripe");
  add(new THREE.TorusGeometry(.253,.014,8,40),mat("#27323c"),0,0,0,"ball seam").rotation.y=Math.PI/2;
 }else{
  // A solid disk balanced on the hair apex visibly floats. Use an open
  // annular brim and hollow crown, sized to sit around the rounded hair cap.
  const ring=new THREE.Shape(),hole=new THREE.Path();
  ring.absarc(0,0,.48,0,Math.PI*2,false);hole.absarc(0,0,.35,0,Math.PI*2,true);ring.holes.push(hole);
  const brim=new THREE.ExtrudeGeometry(ring,{depth:.075,bevelEnabled:false,curveSegments:16,steps:1});
  brim.rotateX(-Math.PI/2);add(brim,mat(s.propColor),0,.0005,0,"hat brim");
  const crownMat=mat(s.propColor);crownMat.side=THREE.DoubleSide;
  add(new THREE.CylinderGeometry(.295,.352,.30,28,1,true),crownMat,0,.219,0,"hat crown");
  add(new THREE.CylinderGeometry(.351,.366,.062,28,1,true),mat("#27323c"),0,.103,0,"hat band");
  add(new THREE.CircleGeometry(.295,28),crownMat,0,.369,0,"hat top").rotation.x=-Math.PI/2;
 }
 root.userData.toon={actor,prop,actorSpec:sirenaToonActorSpec(s)};
 return root;
}
function sirenaToonBallPath(t,side){
 // Bounded two diminishing rebounds. True ground contact at r=.27; final
 // rolling settle is continuous and remains beside, never inside, the actor.
 const sign=side==="left"?-1:1,x=sign*(2.35-1.27*Math.min(1,t/.85));
 let y;
 if(t<.42){const q=(t+.10)/.52;y=.27+1.38*4*q*(1-q);}
 else if(t<.65){const q=(t-.42)/.23;y=.27+.76*4*q*(1-q);}
 else if(t<.82){const q=(t-.65)/.17;y=.27+.29*4*q*(1-q);}
 else y=.27;
 return {x,y,z:.47};
}
function updateSirenaToonBeat(THREE,root,s,t,duration){
 const {actor,prop,actorSpec}=root.userData.toon,d=actor.userData.actor;
 const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
 const hit=s.event==="ballBounce"?.42:.53,anticipation=ease((t-.10)/.18)*(1-ease((t-hit+.08)/.13)),surprise=ease((t-hit+.02)/.10)*(1-ease((t-.75)/.19)),sign=s.side==="left"?-1:1;
 updateSirenaBlockActor(actor,actorSpec,t,duration);
 d.torso.rotation.z=-sign*(.055*anticipation+.16*surprise);d.head.rotation.z=sign*(.09*anticipation+.12*surprise);
 d.head.rotation.x=-.11*anticipation-.14*surprise;d.head.rotation.y=sign*(.20*anticipation+.28*surprise);
 d.mouth.scale.y=1+3.4*surprise;d.mouth.scale.x=1-.22*surprise;
 for(const brow of d.brows){brow.position.y=.314+.050*surprise;brow.rotation.z=Math.sign(brow.position.x)*(.08+.17*surprise);}
 for(const {arm,elbow,sign:armSign} of d.arms){
  arm.rotation.z=armSign*(.17+.30*anticipation+1.18*surprise);arm.rotation.x=-.10*anticipation-.40*surprise;elbow.rotation.x=-.08-.65*surprise;
 }
 actor.updateMatrixWorld(true);
 if(s.event==="ballBounce"){
  const p=sirenaToonBallPath(t,s.side);prop.position.set(p.x,p.y,p.z);prop.rotation.set(.3,0,-sign*t*3.8);
 }else{
  const target=d.head.localToWorld(new THREE.Vector3(0,.445,0)),q=ease((t-.15)/(.53-.15));
  prop.position.set(target.x* q,3.68+(target.y-3.68)*q,target.z*q);
  if(t>=.53){prop.position.copy(target);d.head.getWorldQuaternion(prop.quaternion);}else prop.rotation.set(.16*(1-q),sign*.36*(1-q),sign*.28*(1-q));
 }
 root.updateMatrixWorld(true);
 root.userData.toonReaction=surprise;root.userData.toonAnticipation=anticipation;
}
async function checkSirenaToonFraming(scene,width,height,signal){
 const checked=normalizeSirenaThreeScene(scene),s=checked.objects.find(o=>o.type==="toonBeat");if(!s)return [];
 const THREE=await loadSirenaThree(),root=createSirenaToonBeat(THREE,s),c=checked.camera,cam=new THREE.PerspectiveCamera(c.fov,width/height,.1,1000),report=[];
 try{for(const t of [0,.16,.35,.42,.53,.66,.85,1]){
  signal?.throwIfAborted();applySirenaThreeCamera(cam,c,t);updateSirenaToonBeat(THREE,root,s,t,checked.duration);
  const bounds=measureSirenaProjectedActor(THREE,root,cam),actorBounds=measureSirenaProjectedActor(THREE,root.userData.toon.actor,cam);
  if(bounds.behind||bounds.left<-.97||bounds.right>.97||bounds.top>.97||bounds.bottom<-.97||(actorBounds.top-actorBounds.bottom)/2<.28)throw Error("SIRENA_TOON_PLAN: герой или реквизит обрезан/слишком мал.");
  report.push({t,bounds,reaction:root.userData.toonReaction});
 }return report;}finally{disposeSirenaThreeTree(root);}
}
function disposeSirenaThreeTree(root){
  const geos=new Set(),mats=new Set(),owned=new Set();root.traverse(o=>{if(o.userData?.hybridOwnedTexture)owned.add(o.userData.hybridOwnedTexture);if(o.userData?.handoffOwnedTexture)owned.add(o.userData.handoffOwnedTexture);if(o.userData?.marbleOwnedTexture)owned.add(o.userData.marbleOwnedTexture);if(o.geometry)geos.add(o.geometry);if(o.material)for(const m of (Array.isArray(o.material)?o.material:[o.material]))mats.add(m);});
  geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());owned.forEach(t=>t.dispose());
}
function applySirenaThreeCamera(camera,spec,t){
  const e=t*t*(3-2*t),mix=(a,b)=>a.map((v,i)=>v+(b[i]-v)*e);
  camera.position.set(...mix(spec.fromPosition,spec.toPosition));camera.lookAt(...mix(spec.fromTarget,spec.toTarget));camera.updateMatrixWorld(true);
}
function measureSirenaProjectedActor(THREE,object,camera,headOnly=false){
  // Project the bounds of each authored mesh (rather than one giant rotated
  // world AABB). This is a conservative framing check, not an occlusion/
  // semantic/artistic-quality verdict.
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity,behind=false;
  const root=headOnly?object.userData.actor.head:object;
  root.traverse(mesh=>{
    if(!mesh.geometry)return;mesh.geometry.computeBoundingBox();const a=mesh.geometry.boundingBox;
    for(const x of [a.min.x,a.max.x])for(const y of [a.min.y,a.max.y])for(const z of [a.min.z,a.max.z]){
      const v=new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld);
      const view=v.clone().applyMatrix4(camera.matrixWorldInverse);
      if(view.z>=-camera.near){behind=true;continue;}
      v.project(camera);l=Math.min(l,v.x);r=Math.max(r,v.x);b=Math.min(b,v.y);t=Math.max(t,v.y);
    }
  });return {left:l,right:r,bottom:b,top:t,behind};
}
async function checkSirenaThreeActorFraming(scene,width,height,signal){
  const spec=normalizeSirenaThreeScene(scene),actors=spec.objects.filter(o=>o.type==="character");
  if(!actors.length)return [];
  const THREE=await loadSirenaThree();signal?.throwIfAborted();
  const cameraSpec=spec.camera||{fromPosition:[0,4,12],toPosition:[0,4,12],fromTarget:[0,1,0],toTarget:[0,1,0],fov:42,shot:"full"};
  const camera=new THREE.PerspectiveCamera(cameraSpec.fov,width/height,.1,1000),entries=actors.map(a=>({a,g:createSirenaBlockActor(THREE,a)})),report=[];
  try{
    for(const t of [0,.25,.5,.75,.999]){
      signal?.throwIfAborted();applySirenaThreeCamera(camera,cameraSpec,t);
      for(const {a,g} of entries){
        updateSirenaBlockActor(g,a,t,spec.duration);
        const head=measureSirenaProjectedActor(THREE,g,camera,true),body=measureSirenaProjectedActor(THREE,g,camera,false);
        const shot=cameraSpec.shot||"full",bounds=shot==="full"?body:head;
        const fraction=(bounds.top-bounds.bottom)/2;
        const out=bounds.behind||bounds.left<-.98||bounds.right>.98||bounds.top>.98||bounds.bottom<-.98||!Number.isFinite(fraction);
        if(out||fraction<(shot==="full"?.22:shot==="close"?.18:.085))throw Error("3D-персонаж "+a.actorId+" обрезан/слишком мал ("+shot+"). Исправь камеру или маршрут, не внешность.");
        report.push({actorId:a.actorId,time:t,shot,fraction,body,head});
      }
    }return report;
  }finally{entries.forEach(({g})=>disposeSirenaThreeTree(g));}
}

function normalizeSirenaThreeScene(scene) {
  if (!scene || typeof scene !== "object") throw new Error("Некорректная 3D-сцена.");
  const safeNumber = (value, fallback, min, max, label) => {
    const number = Number(value ?? fallback);
    if (!Number.isFinite(number)) throw new Error("Некорректное числовое значение " + label + ".");
    return Math.max(min, Math.min(max, number));
  };
  const vector = (value, fallback, label) => {
    if (value === undefined || (value===null&&fallback===null)) return fallback === null ? null : fallback.slice();
    if (!Array.isArray(value) || value.length !== 3) throw new Error("Вектор " + label + " должен содержать 3 числа.");
    return value.map((part, index) => {
      const number = Number(part);
      if (!Number.isFinite(number) || Math.abs(number) > 1000) throw new Error("Некорректный компонент " + label + "[" + index + "].");
      return number;
    });
  };
  const objects = Array.isArray(scene.objects) ? scene.objects : [];
  if (objects.length > 48) throw new Error("В одной 3D-сцене максимум 48 объектов.");
  const allowed = new Set(["box","sphere","cylinder","cone","torus","plane","tree","rock","mountain","bench","streetLamp","gardenTree","facade"]);
  const cleanObjects = objects.map((item, index) => {
    const type = String(item && item.type || "");
    if(type==="character")return normalizeSirenaBlockActor(item);
    if(type==="hybridActor")return normalizeSirenaHybridActor(item);
    if(type==="toonBeat")return normalizeSirenaToonBeat(item);
    if(type==="handoff")return normalizeSirenaHandoff(item);
    if(type==="mechanism")return normalizeSirenaMechanism(item);
    if(type==="sculpture")return normalizeSirenaSculpture(item);
    if(type==="marbleLoop")return normalizeSirenaMarbleLoop(item);
    if(type==="povCorridor")return normalizeSirenaPovCorridor(item);
    if(type==="povLightSwitch")return normalizeSirenaPovLight(item);
    if (!allowed.has(type)) throw new Error("Неизвестная 3D-геометрия: " + type);
    return {
      type,
      position: vector(item.position, [0,0,0], "object.position"),
      rotation: vector(item.rotation, item.type === "plane" ? [-Math.PI/2,0,0] : [0,0,0], "object.rotation"),
      scale: vector(item.scale, [1,1,1], "object.scale"),
      color: String(item.color || "#9aa7b8").slice(0,80),
      roughness: safeNumber(item.roughness,.78,0,1,"object.roughness"),
      metalness: safeNumber(item.metalness,.05,0,1,"object.metalness"),
      emissive: String(item.emissive || "#000000").slice(0,80),
      emissiveIntensity: safeNumber(item.emissiveIntensity,0,0,3,"object.emissiveIntensity"),
      fromPosition: vector(item.fromPosition, null, "object.fromPosition"),
      toPosition: vector(item.toPosition, null, "object.toPosition"),
      fromRotation: vector(item.fromRotation, null, "object.fromRotation"),
      toRotation: vector(item.toRotation, null, "object.toRotation")
    };
  });
  const camera = scene.camera && typeof scene.camera === "object" ? {
    fromPosition: vector(scene.camera.fromPosition,[0,4,12],"camera.fromPosition"),
    toPosition: vector(scene.camera.toPosition,vector(scene.camera.fromPosition,[0,4,12],"camera.fromPosition"),"camera.toPosition"),
    fromTarget: vector(scene.camera.fromTarget,[0,1,0],"camera.fromTarget"),
    toTarget: vector(scene.camera.toTarget,vector(scene.camera.fromTarget,[0,1,0],"camera.fromTarget"),"camera.toTarget"),
    fov: safeNumber(scene.camera.fov,42,25,90,"camera.fov"),
    shot: ["full","medium","close"].includes(scene.camera.shot)?scene.camera.shot:"full"
  } : null;
  let environment = scene.environment && typeof scene.environment === "object" ? {
    skyColor: String(scene.environment.skyColor || scene.background || "#101a2b").slice(0,80),
    horizonColor: String(scene.environment.horizonColor || "#8297a8").slice(0,80),
    fogColor: String(scene.environment.fogColor || scene.environment.skyColor || "#101a2b").slice(0,80),
    fogNear: safeNumber(scene.environment.fogNear,35,1,500,"environment.fogNear"),
    fogFar: Math.max(safeNumber(scene.environment.fogFar,180,5,1000,"environment.fogFar"), safeNumber(scene.environment.fogNear,35,1,500,"environment.fogNear") + 1),
    groundColor: String(scene.environment.groundColor || "#354238").slice(0,80),
    groundSize: safeNumber(scene.environment.groundSize,140,20,500,"environment.groundSize"),
    terrain: scene.environment.terrain !== false,
    studio: scene.environment.studio === true,
    studioPreset: ["product","explainer"].includes(scene.environment.studioPreset)?scene.environment.studioPreset:null,
    weather: ["rain","snow"].includes(scene.environment.weather) ? scene.environment.weather : "none",
    weatherDensity: safeNumber(scene.environment.weatherDensity,450,0,1800,"environment.weatherDensity"),
    weatherColor: String(scene.environment.weatherColor || "#dce8f7").slice(0,80)
  } : null;
  const handoff=cleanObjects.filter(o=>o.type==="handoff");
  if(handoff.length&&(handoff.length!==1||cleanObjects.length!==1||!camera||!environment||environment.terrain||scene.layers?.length||Number(scene.duration)<4||Number(scene.duration)>8))throw Error("SIRENA_HANDOFF: одна сцена 4–8 сек с проверенной камерой.");
  const toon=cleanObjects.filter(o=>o.type==="toonBeat");
  if(toon.length&&(toon.length!==1||cleanObjects.length!==1||!camera||!environment||environment.terrain))throw Error("SIRENA_TOON_PLAN: одна сцена с плоским полом и проверенной камерой.");
  const hybrid=cleanObjects.filter(o=>o.type==="hybridActor");
  if(hybrid.length&&(hybrid.length!==1||!camera||!environment||environment.terrain||cleanObjects.length>30))throw Error("SIRENA_HYBRID_PLAN: одна бумажная фигура, плоский пол и проверенная камера.");
  const lightPov=cleanObjects.filter(o=>o.type==="povLightSwitch");
  if(lightPov.length&&(cleanObjects.length!==1||lightPov.length!==1||scene.camera||scene.environment||scene.lights?.length||scene.layers?.length||Number(scene.duration)<4||Number(scene.duration)>8))throw Error("SIRENA_POV_LIGHT: одна сцена 4–8 сек без произвольной камеры, света или слоёв.");
  const pov=cleanObjects.filter(o=>o.type==="povCorridor");
  if(pov.length&&(cleanObjects.length!==1||pov.length!==1||scene.camera||scene.environment||scene.lights?.length||scene.layers?.length||Number(scene.duration)<3||Number(scene.duration)>5))throw Error("POV-набор требует одну сцену 3–5 сек без произвольной камеры, света или посторонних слоёв.");
  const marbleLoops=cleanObjects.filter(o=>o.type==="marbleLoop");
  if(marbleLoops.length){
    if(marbleLoops.length!==1||cleanObjects.length!==1||scene.camera||scene.layers?.length||scene.captions?.length||scene.lights?.length||Number(scene.duration)<5||Number(scene.duration)>8||scene.environment?.terrain===true||["rain","snow"].includes(scene.environment?.weather)||scene.environment?.studioPreset&&scene.environment.studioPreset!=="product")throw Error("SIRENA_MARBLE_LOOP: одна цельная декоративная сцена 5–8 сек без произвольной камеры и света.");
    sirenaMarbleLoopLayout(marbleLoops[0]);
    const color="#26333b";
    environment={skyColor:color,horizonColor:color,fogColor:color,fogNear:35,fogFar:180,groundColor:color,groundSize:140,terrain:false,studio:true,studioPreset:"product",weather:"none",weatherDensity:0,weatherColor:"#ffffff"};
  }
  const actors=cleanObjects.filter(o=>o.type==="character"),mechanisms=cleanObjects.filter(o=>o.type==="mechanism"),sculptures=cleanObjects.filter(o=>o.type==="sculpture");
  if(sculptures.length){
    if(cleanObjects.length!==1||sculptures.length!==1)throw Error("Для абстрактной скульптуры нужна одна цельная конструкция, без заменяющих примитивов.");
    if(scene.environment?.terrain===true||["rain","snow"].includes(scene.environment?.weather)||scene.lights?.length||scene.environment?.studioPreset&&scene.environment.studioPreset!=="product")throw Error("Скульптура использует спокойную предметную студию без погоды и дополнительных источников.");
    sirenaSculptureLayout(sculptures[0]);
    const color=scene.environment?.skyColor??scene.background??"#101820";
    if(!/^#[0-9a-f]{6}$/i.test(String(color)))throw Error("Фон скульптуры должен быть #RRGGBB.");
    environment={skyColor:color,horizonColor:color,fogColor:color,fogNear:35,fogFar:180,groundColor:"#26343c",groundSize:140,terrain:false,studio:true,studioPreset:"product",weather:"none",weatherDensity:0,weatherColor:"#ffffff"};
  }
  if(mechanisms.length>1)throw Error("Один наглядный механизм на сцену.");
  const compositeCount=cleanObjects.filter(o=>["bench","streetLamp","gardenTree","facade"].includes(o.type)).length;
  const weights={character:44,mechanism:55,bench:13,streetLamp:5,gardenTree:6,facade:21,tree:4};
  if(compositeCount>12||((actors.length||mechanisms.length||compositeCount)&&cleanObjects.reduce((n,o)=>n+(weights[o.type]||1),0)>230))throw Error("Превышен бюджет составных 3D-объектов; сократи декорации.");
  if(actors.length>3||new Set(actors.map(a=>a.actorId)).size!==actors.length)throw Error("До трёх уникальных 3D-персонажей.");
  if((actors.length||mechanisms.length)&&environment?.terrain)throw Error("Для 3D-персонажа/механизма нужен плоский пол: environment.terrain=false.");
  const duration=safeNumber(scene.duration,1,1/24,8,"scene.duration");
  const pump=mechanisms.find(m=>m.family==="waterPump");
  if(pump&&(cleanObjects.length!==1||!camera||!environment||environment.terrain||scene.layers?.length||Number(scene.duration)<4||Number(scene.duration)>8||pump.cycles===2&&duration<8))throw Error("SIRENA_PUMP: одна условная водяная схема 4–8 сек, не более двух читаемых циклов.");
  for(const actor of actors){
    if(sirenaBlockActorDistance(actor)/duration/(actor.height/SIRENA_BLOCK_HEIGHT)>1.35)throw Error("Маршрут персонажа слишком быстр для связной ходьбы; уменьши расстояние.");
  }
  const lights = Array.isArray(scene.lights) ? scene.lights.slice(0,8).map(light => ({
    type: ["ambient","directional","point","spot"].includes(light.type) ? light.type : "directional",
    color: String(light.color || "#ffffff").slice(0,80),
    intensity: safeNumber(light.intensity,1,0,8,"light.intensity"),
    position: vector(light.position,[5,9,6],"light.position"),
    target: vector(light.target,[0,0,0],"light.target")
  })) : [];
  return {
    duration,
    captions: Array.isArray(scene.captions)?scene.captions:[],
    background: String(scene.background || (environment && environment.skyColor) || "#101a2b").slice(0,80),
    objects: cleanObjects,
    // Shared 2D overlays now retain the same validated shapes, vectors, paths,
    // fades and easing as a standalone vector scene, e.g. labels on 3D diagrams.
    layers: (Array.isArray(scene.layers) ? scene.layers : []).slice(0,80),
    camera,
    environment,
    lights
  };
}

async function loadSirenaThree() {
  if (!sirenaThreeModulePromise) {
    sirenaThreeModulePromise = import("https://cdn.jsdelivr.net/npm/three@" + SIRENA_THREE_VERSION + "/build/three.module.js")
      .catch(error => { sirenaThreeModulePromise = null; throw new Error("Не удалось загрузить Three.js: " + String(error && error.message || error)); });
  }
  return sirenaThreeModulePromise;
}

function createSirenaThreeSky(THREE,topColor,horizonColor) {
  const geometry=new THREE.SphereGeometry(420,32,18);
  const material=new THREE.ShaderMaterial({
    uniforms:{
      topColor:{value:new THREE.Color(topColor)},
      horizonColor:{value:new THREE.Color(horizonColor)}
    },
    vertexShader:[
      "varying vec3 vWorldPosition;",
      "void main(){",
      "  vec4 worldPosition=modelMatrix*vec4(position,1.0);",
      "  vWorldPosition=worldPosition.xyz;",
      "  gl_Position=projectionMatrix*viewMatrix*worldPosition;",
      "}"
    ].join("\n"),
    fragmentShader:[
      "uniform vec3 topColor;",
      "uniform vec3 horizonColor;",
      "varying vec3 vWorldPosition;",
      "void main(){",
      "  float height=normalize(vWorldPosition).y;",
      "  float blend=smoothstep(-0.18,0.72,height);",
      "  gl_FragColor=vec4(mix(horizonColor,topColor,blend),1.0);",
      "}"
    ].join("\n"),
    side:THREE.BackSide,
    depthWrite:false
  });
  const sky=new THREE.Mesh(geometry,material);
  sky.frustumCulled=false;
  sky.renderOrder=-1000;
  return sky;
}

function createSirenaThreeTerrain(THREE, size, baseColor) {
  const segments = 72, half = size / 2, positions = [], colors = [], indices = [];
  const base = new THREE.Color(baseColor);
  const low = new THREE.Color("#26352f"), mid = new THREE.Color("#53634a"), high = new THREE.Color("#9a9b91");
  for (let z=0; z<=segments; z++) {
    for (let x=0; x<=segments; x++) {
      const wx = (x/segments-.5)*size, wz = (z/segments-.5)*size;
      const broad = Math.sin(wx*.095)*Math.cos(wz*.082)*2.3;
      const detail = Math.sin(wx*.31+wz*.17)*.42 + Math.cos(wz*.27-wx*.13)*.3;
      const ridge = Math.max(0,Math.sin(wx*.035+wz*.026)) * 1.4;
      const y = broad + detail + ridge;
      positions.push(wx,y,wz);
      const color = y < -.4 ? low.clone().lerp(mid,Math.max(0,Math.min(1,(y+2)/2))) : mid.clone().lerp(high,Math.max(0,Math.min(1,(y-.2)/3)));
      color.lerp(base,.28);
      colors.push(color.r,color.g,color.b);
      if (x<segments && z<segments) {
        const a=z*(segments+1)+x,b=a+1,c=a+segments+1,d=c+1;
        indices.push(a,c,b,b,c,d);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.receiveShadow = true;
  return mesh;
}

function createSirenaSceneProp(THREE,spec){
  const g=new THREE.Group(),mat=(c,r=.75,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m}),base=mat(spec.color,spec.roughness,spec.metalness),dark=mat("#384650",.65),trim=mat("#e6d7b4"),glass=mat("#527582",.3,.15);
  const mesh=(geo,p,m)=>{const o=new THREE.Mesh(geo,m);o.position.set(...p);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
  const b=(w,h,d,p,m,r=.025)=>mesh(createSirenaRoundedBlock(THREE,w,h,d,r),p,m);
  if(spec.type==="bench"){
    for(const x of [-.75,.75]){b(.10,.46,.47,[x,.23,0],dark);b(.12,.06,.60,[x,.06,0],dark);b(.08,.65,.08,[x,.68,-.25],dark);}
    for(let i=0;i<4;i++)b(1.9,.085,.115,[0,.49,-.21+i*.14],base,.015);
    for(let i=0;i<3;i++)b(1.9,.12,.08,[0,.75+i*.14,-.27],base,.015);
  }else if(spec.type==="streetLamp"){
    mesh(new THREE.CylinderGeometry(.18,.25,.15,12),[0,.075,0],dark);
    mesh(new THREE.CylinderGeometry(.075,.10,2.65,12),[0,1.42,0],dark);
    b(.62,.10,.14,[.26,2.72,0],dark);
    b(.32,.16,.28,[.55,2.66,0],dark);
    b(.27,.035,.22,[.55,2.565,0],new THREE.MeshStandardMaterial({color:"#ffe9aa",emissive:"#e3ab58",emissiveIntensity:.6}),.01);
  }else if(spec.type==="gardenTree"){
    mesh(new THREE.CylinderGeometry(.12,.22,2,10),[0,1,0],mat("#67503b",1));
    for(let i=0;i<5;i++){
      let angle=i*2.399;
      const crown=mesh(new THREE.IcosahedronGeometry(.86-(i%2)*.14,1),[Math.cos(angle)*.56,2.08+(i%3)*.24,Math.sin(angle)*.58],i%2?mat("#6a9561",.95):base);
      crown.scale.set(1,.81,1);
    }
  }else if(spec.type==="facade"){
    // Three-lane modular facade; no trademark or projected textures.
    b(3.5,3.8,1.4,[0,1.90,0],base,.055);
    b(3.68,.15,1.51,[0,3.80,0],trim,.025);
    b(3.6,.14,1.5,[0,.13,0],trim,.022);
    for(const y of [1.42,2.78])for(const x of [-1.12,0,1.12]){
      if(y===1.42&&x===0){b(.67,1.16,.09,[0,.78,.73],dark);b(.47,.62,.025,[0,1.0,.785],glass);continue;}
      b(.74,.72,.09,[x,y,.74],trim);b(.58,.56,.07,[x,y,.81],glass);b(.025,.58,.014,[x,y,.852],trim,.005);
    }
  }
  g.position.set(...spec.position);g.rotation.set(...spec.rotation);g.scale.set(...spec.scale);return g;
}

function createSirenaThreeObject(THREE, spec) {
  if(spec.type==="character")return createSirenaBlockActor(THREE,spec);
  if(spec.type==="hybridActor")return createSirenaHybridActor(THREE,spec);
  if(spec.type==="toonBeat")return createSirenaToonBeat(THREE,spec);
  if(spec.type==="handoff")return sirenaHandoffCreate(THREE,spec);
  if(spec.type==="mechanism")return createSirenaMechanicalObject(THREE,spec);
  if(spec.type==="sculpture")return createSirenaSculpture(THREE,spec);
  if(spec.type==="marbleLoop")return createSirenaMarbleLoop(THREE,spec);
  if(["bench","streetLamp","gardenTree","facade"].includes(spec.type))return createSirenaSceneProp(THREE,spec);
  const material = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness,
    emissive: spec.emissive,
    emissiveIntensity: spec.emissiveIntensity
  });
  let object;
  if (spec.type === "tree") {
    object = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.12,.18,1.5,10),new THREE.MeshStandardMaterial({color:"#60452f",roughness:1}));
    trunk.position.y=.75; trunk.castShadow=true; object.add(trunk);
    for(let i=0;i<3;i++){
      const crown = new THREE.Mesh(new THREE.ConeGeometry(.72-i*.12,1.25,9),material.clone());
      crown.position.y=1.55+i*.52; crown.castShadow=true; object.add(crown);
    }
  } else {
    let geometry;
    switch(spec.type){
      case "box": geometry=new THREE.BoxGeometry(1,1,1); break;
      case "sphere": geometry=new THREE.SphereGeometry(.5,28,20); break;
      case "cylinder": geometry=new THREE.CylinderGeometry(.5,.5,1,24); break;
      case "cone": geometry=new THREE.ConeGeometry(.5,1,24); break;
      case "torus": geometry=new THREE.TorusGeometry(.5,.13,12,32); break;
      case "plane": geometry=new THREE.PlaneGeometry(1,1); break;
      case "rock": geometry=new THREE.DodecahedronGeometry(.58,1); break;
      case "mountain": geometry=new THREE.ConeGeometry(1,2.4,7,3); break;
      default: geometry=new THREE.BoxGeometry(1,1,1);
    }
    object = new THREE.Mesh(geometry,material);
    object.castShadow=true; object.receiveShadow=true;
  }
  object.position.set(...spec.position);
  object.rotation.set(...spec.rotation);
  object.scale.set(...spec.scale);
  return object;
}

function createSirenaThreeWeather(THREE, environment) {
  if (!environment || environment.weather === "none" || !environment.weatherDensity) return null;
  const count = Math.floor(environment.weatherDensity),positions = new Float32Array(count*3),speeds = new Float32Array(count);
  for(let i=0;i<count;i++){
    positions[i*3]=(Math.sin(i*12.9898)*.5)*100;
    positions[i*3+1]=(Math.abs(Math.sin(i*78.233)))*38+2;
    positions[i*3+2]=(Math.cos(i*4.123)*.5)*100;
    speeds[i]=environment.weather==="rain"?(.65+(i%7)*.08):(.12+(i%5)*.035);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  const material=new THREE.PointsMaterial({color:environment.weatherColor,size:environment.weather==="rain"?.045:.11,transparent:true,opacity:.78,sizeAttenuation:true});
  const points=new THREE.Points(geometry,material);
  points.userData.speeds=speeds;
  return points;
}

function drawSirenaThreeOverlay(ctx,layers,progress,width,height,localTime) {
  for(const layer of layers||[])drawSirena2DLayer(ctx,layer,progress,width,height,localTime);
}

async function renderSirenaThreeSceneFrames(scenes,width,height,fps,onFrame,onProgress,signal) {
  const THREE=await loadSirenaThree();
  signal?.throwIfAborted();
  for(const spec of scenes){
    if(spec.objects?.some(a=>a.type==="character"))await checkSirenaThreeActorFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="hybridActor"))await checkSirenaHybridFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="toonBeat"))await checkSirenaToonFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="handoff"))await checkSirenaHandoffFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="mechanism"))await checkSirenaMechanismFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="sculpture"))await checkSirenaSculptureFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="marbleLoop"))await checkSirenaMarbleLoopFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="povCorridor"))await checkSirenaPovFraming(spec,width,height,signal);
    if(spec.objects?.some(a=>a.type==="povLightSwitch"))await checkSirenaPovLightFraming(spec,width,height,signal);
  }
  let renderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:"high-performance"});}
  catch(error){throw Error("3D-рендер требует WebGL 2.0: "+String(error?.message||error));}
  renderer.setPixelRatio(1);
  renderer.setSize(width,height,false);
  const overlayCanvas=document.createElement("canvas");
  overlayCanvas.width=width;overlayCanvas.height=height;
  const overlayContext=overlayCanvas.getContext("2d");
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  if (THREE.SRGBColorSpace) renderer.outputColorSpace=THREE.SRGBColorSpace;
  const totalDuration=scenes.reduce((sum,scene)=>sum+scene.duration,0);
  const frameCount=Math.ceil(totalDuration*fps-1e-7);
  let sceneIndex=0,sceneStart=0,current=null;
  const disposeCurrent=()=>{
    if(!current)return;
    current.studioKit?.dispose();
    if(current.pov)disposeSirenaPovCorridor(current.pov.object);else disposeSirenaThreeTree(current.scene);
    current=null;
  };
  const buildScene=spec=>{
    const scene=new THREE.Scene();
    const lightPov=spec.objects.find(o=>o.type==="povLightSwitch");
    if(lightPov){const object=createSirenaPovLight(THREE,lightPov);scene.add(object);scene.background=new THREE.Color("#ddd9d0");return {scene,camera:createSirenaPovLightCamera(THREE,lightPov,width,height),entries:[],pov:{object,spec:lightPov},weather:null,studioKit:null};}
    const povSpec=spec.objects.find(o=>o.type==="povCorridor");
    if(povSpec){
      const object=createSirenaPovCorridor(THREE,povSpec);scene.add(object);scene.background=new THREE.Color("#e4dfd4");
      return {scene,camera:createSirenaPovCamera(THREE,povSpec,width,height),entries:[],pov:{object,spec:povSpec},weather:null,studioKit:null};
    }
    scene.background=new THREE.Color(spec.background||"#101a2b");
    const env=spec.environment;
    const studioPreset=env?.studioPreset&&!env.terrain&&env.weather==="none"&&!spec.lights.length?env.studioPreset:null;
    const studio=(env?.studio&&spec.objects.some(o=>o.type==="mechanism"))||!!studioPreset;
    const skySpec=env||{skyColor:spec.background||"#17243b",horizonColor:"#8297a8"};
    if(studio)scene.background=new THREE.Color(env.skyColor);
    else{
      scene.add(createSirenaThreeSky(THREE,skySpec.skyColor,skySpec.horizonColor));
      if(env)scene.fog=new THREE.Fog(env.fogColor,env.fogNear,env.fogFar);
    }
    if(studio){
      // Only the explicit abstract sculpture uses a seamless matte studio floor.
      // Existing product/mechanism backgrounds and scenes remain unchanged.
      const abstractStudio=spec.objects.some(o=>o.type==="sculpture"||o.type==="marbleLoop");
      const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),abstractStudio?new THREE.MeshStandardMaterial({color:env.skyColor,roughness:.88,metalness:.02}):new THREE.ShadowMaterial({opacity:.33}));
      if(abstractStudio)scene.fog=new THREE.Fog(env.skyColor,25,90);
      ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
    } else if(env && env.terrain) scene.add(createSirenaThreeTerrain(THREE,env.groundSize,env.groundColor));
    else {
      const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:env?env.groundColor:"#354238",roughness:1}));
      ground.rotation.x=-Math.PI/2;ground.position.y=spec.objects.some(o=>o.type==="character"||o.type==="mechanism"||o.type==="hybridActor"||o.type==="toonBeat"||o.type==="handoff")?0:-.06;if(spec.objects.some(o=>o.type==="handoff"))ground.position.y=-.045; // textured handoff floor owns y=0; avoid z-fighting
      ground.receiveShadow=true;scene.add(ground);
    }
    let studioKit=null;
    if(studioPreset&&typeof createSirenaStudioKit==="function"){
      // Optional authored environment; no texture downloads. Use a bounded
      // PMREM size on low-memory devices and dispose before the next shot.
      const memory=Number(navigator.deviceMemory);
      const high=width*height>921600&&!(memory>0&&memory<=4);
      try{studioKit=createSirenaStudioKit(THREE,renderer,scene,{preset:studioPreset,quality:high?"high":"draft",radius:4.5,center:[0,1,0]});}catch(_){studioKit=null;}
    }
    if(spec.objects.some(o=>o.type==="sculpture"||o.type==="marbleLoop")&&!studioKit?.environmentReady){
      // Premium reflection is part of this optional family. Do not silently
      // deliver black unlit metal on a device that cannot allocate PMREM.
      studioKit?.dispose();disposeSirenaThreeTree(scene);
      throw Error(spec.objects.some(o=>o.type==="marbleLoop")?"Не удалось создать студийные отражения для декоративного круга. Попробуй меньший размер кадра.":"Не удалось создать студийные отражения для 3D-скульптуры. Попробуй меньший размер кадра или обычную 3D-сцену.");
    }
    if(studioKit){/* studio kit supplies reflection map and lights */}
    else if(!spec.lights.length){
      scene.add(new THREE.HemisphereLight("#dce8ff","#34402f",1.35));
      const sun=new THREE.DirectionalLight("#fff0d8",2.2);sun.position.set(-8,15,9);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
    }else{
      if(!spec.lights.some(light=>light.type==="ambient"))scene.add(new THREE.HemisphereLight("#dbe8ff","#34402f",.65));
      let shadowBudget=1;
      spec.lights.forEach(lightSpec=>{
        let light;
        if(lightSpec.type==="ambient")light=new THREE.AmbientLight(lightSpec.color,lightSpec.intensity);
        else if(lightSpec.type==="point")light=new THREE.PointLight(lightSpec.color,lightSpec.intensity,100);
        else if(lightSpec.type==="spot")light=new THREE.SpotLight(lightSpec.color,lightSpec.intensity,120,Math.PI/5);
        else light=new THREE.DirectionalLight(lightSpec.color,lightSpec.intensity);
        light.position.set(...lightSpec.position);
        if(light.target && lightSpec.type!=="point")light.target.position.set(...lightSpec.target);
        light.castShadow=shadowBudget>0&&(lightSpec.type==="directional"||lightSpec.type==="spot");
        if(light.castShadow){
          shadowBudget--;
          light.shadow?.mapSize?.set(1024,1024);
          if(light.shadow?.camera&&lightSpec.type==="directional"){
            const handoff=spec.objects.some(o=>o.type==="handoff");
            Object.assign(light.shadow.camera,handoff?{left:-7,right:7,top:7,bottom:-7,near:.1,far:25}:{left:-14,right:14,top:14,bottom:-14,near:.1,far:80});
            if(handoff){light.shadow.bias=-.00012;light.shadow.normalBias=.025;light.shadow.radius=3;}
            light.shadow.camera.updateProjectionMatrix?.();
          }
        }
        scene.add(light);
        if(light.target)scene.add(light.target);
      });
    }
    const entries=spec.objects.map(item=>{
      const object=createSirenaThreeObject(THREE,item);
      scene.add(object);
      return {object,spec:item};
    });
    const weather=createSirenaThreeWeather(THREE,env);
    if(weather)scene.add(weather);
    const sculpture=entries.find(e=>e.spec.type==="sculpture"),marbleLoop=entries.find(e=>e.spec.type==="marbleLoop");
    const cameraSpec=spec.camera||{fromPosition:[0,4,12],toPosition:[0,4,12],fromTarget:[0,1,0],toTarget:[0,1,0],fov:42};
    const camera=new THREE.PerspectiveCamera(cameraSpec.fov,width/height,.1,1000);
    return {scene,camera,cameraSpec,entries,weather,studioKit,sculpture,marbleLoop,autoSculptureCamera:!!sculpture&&!spec.camera};
  };
  try{
    for(let frame=0;frame<frameCount;frame++){
      signal?.throwIfAborted();
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time+1e-7>=sceneStart+scenes[sceneIndex].duration){
        sceneStart+=scenes[sceneIndex].duration;sceneIndex++;disposeCurrent();
      }
      const spec=scenes[sceneIndex];
      if(!current){await prepareSirenaVectorArt(spec);current=buildScene(spec);}
      const progress=Math.max(0,Math.min(1,(time-sceneStart)/spec.duration));
      const camera=current.camera,cameraSpec=current.cameraSpec;
      const lerp=(a,b,t)=>a+(b-a)*t;
      const mixVector=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
      if(current.pov){if(current.pov.spec.type==="povLightSwitch")updateSirenaPovLight(THREE,current.pov.object,camera,current.pov.spec,progress,spec.duration);else updateSirenaPovCorridor(THREE,current.pov.object,camera,current.pov.spec,progress,spec.duration);}
      else if(current.marbleLoop)applySirenaMarbleLoopCamera(THREE,camera,current.marbleLoop.spec,current.marbleLoop.object.userData.marbleLoop.layout,progress);
      else if(current.autoSculptureCamera)applySirenaSculptureCamera(THREE,camera,current.sculpture.spec,current.sculpture.object.userData.sculpture.layout,progress);
      else if(current.entries.some(e=>e.spec.type==="handoff"))sirenaHandoffCamera(camera,current.entries.find(e=>e.spec.type==="handoff").spec,cameraSpec,progress);
      else applySirenaThreeCamera(camera,cameraSpec,progress);
      current.entries.forEach(({object,spec:objectSpec})=>{
        if(objectSpec.type==="character"){updateSirenaBlockActor(object,objectSpec,progress,spec.duration);return;}
        if(objectSpec.type==="hybridActor"){updateSirenaHybridActor(object,objectSpec,progress,spec.duration,camera);return;}
        if(objectSpec.type==="toonBeat"){updateSirenaToonBeat(THREE,object,objectSpec,progress,spec.duration);return;}
        if(objectSpec.type==="handoff"){sirenaHandoffUpdate(THREE,object,objectSpec,progress,spec.duration);return;}
        if(objectSpec.type==="mechanism"){updateSirenaMechanism(object,objectSpec,progress,spec.duration);return;}
        if(objectSpec.type==="sculpture"){updateSirenaSculpture(object,objectSpec,progress);return;}
        if(objectSpec.type==="marbleLoop"){updateSirenaMarbleLoop(THREE,object,progress);return;}
        if(objectSpec.fromPosition&&objectSpec.toPosition)object.position.set(...mixVector(objectSpec.fromPosition,objectSpec.toPosition,progress));
        if(objectSpec.fromRotation&&objectSpec.toRotation)object.rotation.set(...mixVector(objectSpec.fromRotation,objectSpec.toRotation,progress));
      });
      if(current.weather){
        const attribute=current.weather.geometry.getAttribute("position"),speeds=current.weather.userData.speeds;
        for(let i=0;i<speeds.length;i++){
          let y=attribute.getY(i)-speeds[i]*(24/fps);
          if(y<0)y=38;
          attribute.setY(i,y);
          if(spec.environment.weather==="snow")attribute.setX(i,attribute.getX(i)+Math.sin(time+i)*.006);
        }
        attribute.needsUpdate=true;
      }
      renderer.render(current.scene,camera);
      let frameSource=renderer.domElement;
      if(spec.layers?.length||spec.captions?.length||spec.objects?.some(o=>o.type==="mechanism"&&o.labels!=="none")){
        overlayContext.clearRect(0,0,width,height);
        overlayContext.drawImage(renderer.domElement,0,0,width,height);
        if(spec.layers?.length)drawSirenaThreeOverlay(overlayContext,spec.layers,progress,width,height,time-sceneStart);
        drawSirenaMechanismLabels(THREE,overlayContext,current.entries,camera,width,height);
        drawSirenaSceneCaptions(overlayContext,spec.captions,time-sceneStart,width,height);
        frameSource=overlayCanvas;
      }
      const blob=await new Promise((resolve,reject)=>frameSource.toBlob(value=>value?resolve(value):reject(new Error("Не удалось получить 3D-кадр.")),"image/jpeg",.90));
      signal?.throwIfAborted();
      await onFrame(frame,blob);
      if(onProgress)onProgress((frame+1)/frameCount*.72);
    }
    return {frames:frameCount,duration:totalDuration};
  }finally{
    disposeCurrent();
    renderer.dispose();
    try{renderer.forceContextLoss();}catch(_){}
    renderer.domElement.remove();
  }
}

// Retained for existing direct callers: both paths now share the exact encoder.
async function runSirenaThreeVideoRender(args,onProgress,signal){
  return runSirenaVideoRender(args,onProgress,signal);
}
