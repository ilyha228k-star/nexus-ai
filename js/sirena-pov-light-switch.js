"use strict";
/* One original ordinary light push-button interaction. No electric circuit,
 * wiring, panel controls, locks or generic substitution for another story. */
const SIRENA_POV_LIGHT_POWER=Object.freeze({main:1.75,wall:.35,emissive:.95});
function sirenaPovLightIntent(options){
 const idea=String(options?.idea||"").trim().toLowerCase(),seconds=Number.parseInt(String(options?.duration||"5"),10);
 if(String(options?.style||"")!=="POV Story Shorts"||seconds<4||seconds>8||options.experimentalProvider||idea.length>200||options.references?.length||options.videoReferenceFrames||options.sculptureTextOnly===false)return null;
 const en=idea.match(/^(?:3d pov|pov 3d|3d first[- ]person(?: view)?):?\s*(?:i )?(?:(?:approach|walk up to) (?:a |the )?(?:wall )?(?:light switch|switch|button) and press it|(?:press|push)(?:ing)? (?:a |the )?(?:wall )?(?:light switch|switch|button))(?: to | and )(?:turn(?:s)? on|switch(?:es)? on) (?:a |the )?(?:lamp|light)(?: in (?:a |the |my )?(home|office|gallery|room))?[.!]?$/);
 const ru=idea.match(/^(?:3d pov|pov 3d|3д pov|pov 3д|3d от первого лица|3д от первого лица):?\s*(?:я )?(?:(?:подхожу к выключателю и нажимаю его)|(?:нажимаю|нажать|нажми) (?:на )?(?:настенный )?(?:выключатель|кнопку света))(?:,? и |,\s*| чтобы )(?:включается лампа|включаю лампу|включить лампу|включается свет|включаю свет|включить свет)(?: в (доме|офисе|галерее|комнате)| (дома))?[.!]?$/);
 const m=en||ru;if(!m)return null;
 const map={доме:"home",дома:"home",офисе:"office",галерее:"gallery",комнате:null,room:null},place=m[1]||m[2];
 return {setting:Object.hasOwn(map,place)?map[place]:place||null};
}
function sirenaPovLightPrompt(options,intent,duration){
 return 'Return one compact JSON scene only, no code: {"scenes":[{"objects":[{"type":"povLightSwitch","setting":"'+(intent.setting||"home")+'","palette":{"wall":"#c9c2b1","wood":"#886449","accent":"#486c69","sleeve":"#384f60","skin":"#d8ac89"},"lens":"wide","motion":"gentle","lamp":"warm","press":0.52}]}]}. Real first-person ordinary wall light push-button: approach, index fingertip presses, an ordinary lamp turns on, withdraw and look at lit lamp. Choose setting home/office/gallery'+(intent.setting?' (must be '+intent.setting+')':'')+', five contrasting HEX colors, lens normal/wide, motion steady/gentle, lamp warm/neutral, press time .44–.62. Only this single benign action, no third-person, no electrical wiring, other switches, doors, objects, captions, camera, environment or dialogue. Frame '+options.format+', '+duration+'s. Idea: '+options.idea;
}
function normalizeSirenaPovLight(item){
 const fail=m=>{throw Error("SIRENA_POV_LIGHT: "+m);},keys=["type","setting","palette","lens","motion","lamp","press"];
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).length!==keys.length||Object.keys(item).some(k=>!keys.includes(k))||item.type!=="povLightSwitch")fail("неверный компактный план.");
 const {setting,palette,lens,motion,lamp,press}=item;
 if(!["home","office","gallery"].includes(setting)||!["normal","wide"].includes(lens)||!["steady","gentle"].includes(motion)||!["warm","neutral"].includes(lamp)||typeof press!=="number"||!Number.isFinite(press)||press<.44||press>.62)fail("неверные выборы сцены.");
 const p=["wall","wood","accent","sleeve","skin"],lum=c=>.2126*parseInt(c.slice(1,3),16)+.7152*parseInt(c.slice(3,5),16)+.0722*parseInt(c.slice(5,7),16);
 if(!palette||typeof palette!=="object"||Array.isArray(palette)||Object.keys(palette).length!==5||p.some(k=>typeof palette[k]!=="string"||!/^#[a-f0-9]{6}$/i.test(palette[k])))fail("пять цветов HEX.");
 if(lum(palette.wall)<85||Math.abs(lum(palette.wall)-lum(palette.wood))<24||Math.abs(lum(palette.skin)-lum(palette.sleeve))<20)fail("нужен читаемый контраст комнаты и руки.");
 return {...item,palette:Object.fromEntries(p.map(k=>[k,palette[k].toLowerCase()]))};
}
function createSirenaPovLight(THREE,s){
 const root=new THREE.Group();root.name="Original first-person lamp room";
 const p=s.palette,mat=(c,r=.78,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
 const wall=mat(p.wall),wood=mat(p.wood,.56),accent=mat(p.accent,.73),trim=mat(new THREE.Color(p.wall).lerp(new THREE.Color("#eee4d3"),.64)),cream=mat("#e9e2d3"),dark=mat("#3a4243",.55,.10),brass=mat("#bfa474",.35,.48),skin=mat(p.skin,.65),sleeve=mat(p.sleeve,.82);
 const plaster=sirenaPovSurface(THREE,"plaster"),grain=sirenaPovSurface(THREE,"wood");wall.map=plaster;wood.map=grain;
 const box=(g,name,size,pos,m,r=.012)=>{const o=new THREE.Mesh(r?createSirenaRoundedBlock(THREE,...size,r):new THREE.BoxGeometry(...size),m);o.name=name;o.position.set(...pos);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
 const sphere=(g,name,pos,scale,m)=>{const o=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),m);o.name=name;o.position.set(...pos);o.scale.set(...scale);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
 const cyl=(g,name,r1,r2,h,pos,m)=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,24),m);o.name=name;o.position.set(...pos);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
 const group=(g,name,pos=[0,0,0])=>{const o=new THREE.Group();o.name=name;o.position.set(...pos);g.add(o);return o;};
 const segment=(g,name,a,b,r1,r2,m)=>{const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),d=vb.clone().sub(va);const o=cyl(g,name,r1,r2,d.length(),va.lerp(vb,.5).toArray(),m);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return o;};
 // Real interior, clear walking lane. Only one light control and one lamp.
 const blockers=[];
 blockers.push(box(root,"front plaster wall",[3.65,2.8,.18],[0,1.4,-3.03],wall,0));
 for(const x of [-1.88,1.88]){
  blockers.push(box(root,"side plaster wall",[.17,2.8,5.8],[x,1.4,-.20],wall,0));
  box(root,"side baseboard",[.09,.13,5.58],[x>0?1.75:-1.75,.065,-.20],trim,.006);
  box(root,"side cornice",[.12,.10,5.6],[x>0?1.74:-1.74,2.70,-.20],trim,.008);
 }
 box(root,"ceiling",[3.65,.15,5.8],[0,2.80,-.20],cream,0);
 box(root,"subfloor",[3.66,.11,5.8],[0,-.065,-.20],wood,0);
 box(root,"front baseboard",[3.55,.13,.075],[0,.065,-2.90],trim,.006);
 box(root,"front cornice",[3.55,.10,.12],[0,2.70,-2.88],trim,.008);
 // Instanced floor boards: actual distinct strips, no overlapping base plane.
 const floorMat=mat("#ffffff",.65);floorMat.map=grain;
 const boards=new THREE.InstancedMesh(new THREE.BoxGeometry(.278,.028,1.12),floorMat,13*6),dummy=new THREE.Object3D();
 let id=0;for(let row=0;row<6;row++)for(let col=0;col<13;col++){dummy.position.set(-1.68+col*.28,.001,-2.72+row*1.12);dummy.updateMatrix();boards.setMatrixAt(id,dummy.matrix);boards.setColorAt(id,new THREE.Color(p.wood).lerp(new THREE.Color("#c7ac8e"),.08+.09*Math.sin(row*3.12+col*7.7)));id++;}
 boards.name="wooden board floor";boards.receiveShadow=true;boards.instanceMatrix.needsUpdate=true;if(boards.instanceColor)boards.instanceColor.needsUpdate=true;root.add(boards);
 // Purposeful small console and a genuine visible globe lamp. Setting chooses
 // the finish and a small secondary item; their collision region is off path.
 const furniture=group(root,"lamp console",[-.96,0,-2.59]),tableMat=s.setting==="gallery"?trim:wood;
 blockers.push(box(furniture,"console top",[1.22,.085,.55],[0,.85,0],tableMat,.018));
 for(const x of [-.54,.54])for(const z of [-.20,.20])blockers.push(box(furniture,"console legs",[.075,.80,.075],[x,.42,z],dark,.010));
 box(furniture,"low shelf",[1.10,.035,.48],[0,.28,0],tableMat,.006);
 if(s.setting==="office"){
  for(let i=0;i<3;i++)box(furniture,"file notebook",[.27,.033,.19],[.40,.91+i*.035,.02],i===1?accent:cream,.004);
 }else if(s.setting==="home"){
  cyl(furniture,"ceramic cup",.064,.048,.11,[.41,.95,.09],accent);
  const handle=new THREE.Mesh(new THREE.TorusGeometry(.043,.010,8,24),accent);handle.position.set(.465,.95,.092);handle.rotation.y=Math.PI/2;furniture.add(handle);
 }else box(furniture,"small display plinth",[.22,.09,.19],[.40,.94,.05],accent,.010);
 const lamp=group(furniture,"opal globe lamp",[-.15,.90,.015]);
 cyl(lamp,"lamp metal foot",.16,.18,.055,[0,.027,0],brass);
 cyl(lamp,"lamp upright",.035,.042,.19,[0,.15,0],dark);
 cyl(lamp,"globe socket",.10,.08,.065,[0,.25,0],brass);
 const globeMaterial=new THREE.MeshStandardMaterial({color:"#d7d3c7",emissive:"#000000",emissiveIntensity:0,roughness:.37,metalness:0});
 const globe=sphere(lamp,"opal visible globe",[0,.40,0],[.175,.182,.175],globeMaterial);globe.castShadow=false;
 const globeRing=new THREE.Mesh(new THREE.TorusGeometry(.148,.014,10,36),brass);globeRing.rotation.x=Math.PI/2;globeRing.position.y=.31;lamp.add(globeRing);
 // Broad, natural wall glow and local illumination, not an animated overlay.
 const light=new THREE.PointLight(s.lamp==="warm"?"#ffd198":"#e9f0ff",0,3.5,1.65);light.position.set(0,.42,.06);lamp.add(light);
 const wallLight=new THREE.PointLight(s.lamp==="warm"?"#f9bf82":"#d9e8ff",0,2.2,1.8);wallLight.position.set(0,.50,-.10);lamp.add(wallLight);
 // Additional visual focal point behind lamp, no arbitrary signage.
 const picture=group(root,"original framed art",[-1.12,1.94,-2.92]);
 box(picture,"frame",[.64,.55,.035],[0,0,0],wood,.009);box(picture,"art paper",[.56,.47,.021],[0,0,.025],cream,.003);
 for(let i=0;i<3;i++){const motif=box(picture,"abstract print",[.105,.24-.025*i,.009],[(i-1)*.16,-.025+.055*i,.040],i===1?accent:brass,.004);motif.rotation.z=(i-1)*.24;}
 // Wall button is a small physical momentary control on an ordinary plate.
 const plate=box(root,"light switch plate",[.125,.177,.031],[.43,1.30,-2.862],cream,.008);blockers.push(plate);
 const button=cyl(root,"round light push-button",.036,.036,.029,[.43,1.30,-2.829],dark);button.rotation.x=Math.PI/2;
 const buttonFace=cyl(root,"button face",.029,.029,.009,[.43,1.30,-2.811],cream);buttonFace.rotation.x=Math.PI/2;
 const baseZ=button.position.z,faceZ=buttonFace.position.z;
 // Hand local origin is the actual index fingertip contact surface. A
 // connected pointing hand replaces the door-grip shape, palm behind tip.
 const hand=group(root,"first-person right hand"),tip=sphere(hand,"index finger tip",[0,0,.012],[.012,.014,.012],skin);
 segment(hand,"index distal",[0,0,.018],[.002,-.014,.049],.013,.014,skin);
 segment(hand,"index proximal",[.002,-.014,.049],[.010,-.032,.092],.014,.017,skin);
 sphere(hand,"palm",[.017,-.064,.119],[.059,.050,.036],skin);
 for(let i=0;i<3;i++){
  const x=.030+i*.024,y=-.040-i*.005;
  segment(hand,"curled finger base",[x,y,.112],[x,y-.004,.084],.013,.014,skin);
  segment(hand,"curled finger tip",[x,y-.004,.084],[x-.008,y-.030,.092],.012,.013,skin);
  sphere(hand,"curled fingertip",[x-.008,y-.030,.092],[.012,.014,.012],skin);
 }
 segment(hand,"thumb",[-.025,-.064,.137],[-.038,-.046,.111],.018,.019,skin);
 sphere(hand,"thumb tip",[-.038,-.046,.111],[.017,.017,.015],skin);
 const upper=cyl(root,"upper sleeve",.069,.082,1,[0,0,0],sleeve),fore=cyl(root,"forearm sleeve",.052,.067,1,[0,0,0],sleeve),cuff=cyl(root,"sleeve cuff",.058,.058,.033,[0,0,0],dark),wrist=sphere(root,"wrist",[0,0,0],[.042,.043,.040],skin);
 const ambient=new THREE.HemisphereLight("#dce8f1","#605c50",.88);root.add(ambient);
 const fill=new THREE.PointLight("#dce8f1",2.9,5,1.6);fill.position.set(.5,2.30,-.3);root.add(fill);
 const key=new THREE.SpotLight("#f6ebd9",4.3,7,Math.PI/3,.76,1.4);key.position.set(.8,2.50,.6);key.target.position.set(.15,1.2,-2.7);key.castShadow=true;key.shadow.mapSize.set(512,512);key.shadow.bias=-.00045;key.shadow.normalBias=.018;root.add(key,key.target);
 root.userData.povSwitch={button,buttonFace,baseZ,faceZ,hand,tip,upper,fore,cuff,wrist,globe,globeMaterial,light,wallLight,blockers,plate,lamp,boards};return root;
}
function createSirenaPovLightCamera(THREE,s,w,h){
 const portrait=h>w;return new THREE.PerspectiveCamera(portrait?(s.lens==="wide"?76:68):(s.lens==="wide"?62:54),w/h,.055,30);
}
function updateSirenaPovLight(THREE,root,camera,s,t,duration){
 const a=root.userData.povSwitch,at=s.press,sm=(x,y)=>sirenaPovSmooth(x,y,t),mix=(x,y,q)=>x+(y-x)*q;
 const approach=sm(0,at-.10),reach=sm(at-.23,at-.045),withdraw=sm(at+.15,at+.29),pan=sm(at+.16,.98);
 const press=sm(at-.035,at+.035)*(1-sm(at+.09,at+.15)),on=sm(at+.035,at+.13);
 const bob=s.motion==="gentle"?.012:.003,phase=t*duration*1.6*Math.PI*2;
 const x=mix(.02,.24,approach)-.44*pan+bob*.4*Math.sin(phase)*(1-approach),y=1.60-.040*reach+.036*pan+bob*Math.sin(phase)*(1-approach),z=mix(-.35,-2.20,approach)+.47*pan;
 camera.position.set(x,y,z);
 camera.lookAt(mix(-.31,.43,approach)-1.54*pan,mix(1.51,1.30,approach)+.04*pan,-2.80+.25*pan);camera.updateMatrixWorld(true);
 // Button face and body translate together; activation only after full press.
 a.button.position.z=a.baseZ-.015*press;a.buttonFace.position.z=a.faceZ-.015*press;
 a.globeMaterial.emissive.set(s.lamp==="warm"?"#ffe2b0":"#eff7ff");a.globeMaterial.emissiveIntensity=on*SIRENA_POV_LIGHT_POWER.emissive;
 a.light.intensity=on*SIRENA_POV_LIGHT_POWER.main;a.wallLight.intensity=on*SIRENA_POV_LIGHT_POWER.wall;
 const target=new THREE.Vector3(.43,1.30,a.buttonFace.position.z+.0045),f=reach*(1-withdraw);
 root.updateMatrixWorld(true);
 const rest=camera.localToWorld(new THREE.Vector3(.26,-.44,-.30));
 a.hand.position.copy(rest).lerp(target,f);a.hand.quaternion.copy(camera.quaternion).slerp(new THREE.Quaternion(),f);
 a.hand.visible=a.upper.visible=a.fore.visible=a.cuff.visible=a.wrist.visible=f>.004;
 root.updateMatrixWorld(true);
 const wristWorld=a.hand.localToWorld(new THREE.Vector3(.016,-.105,.145)),shoulder=camera.localToWorld(new THREE.Vector3(.23,-.30,-.24));
 const limb=wristWorld.clone().sub(shoulder),len=limb.length(),dir=limb.clone().normalize(),l1=.34,l2=.33,d=Math.max(.012,Math.min(len,l1+l2-.001));
 const along=(l1*l1-l2*l2+d*d)/(2*d),rise=Math.sqrt(Math.max(0,l1*l1-along*along)),bend=new THREE.Vector3(.28,-1,.14).applyQuaternion(camera.quaternion);bend.addScaledVector(dir,-bend.dot(dir)).normalize();
 const elbow=shoulder.clone().addScaledVector(dir,along).addScaledVector(bend,rise);
 const set=(obj,from,to)=>{const v=to.clone().sub(from);obj.position.copy(from).lerp(to,.5);obj.scale.set(1,v.length(),1);obj.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());};
 set(a.upper,shoulder,elbow);set(a.fore,elbow,wristWorld);
 const low=wristWorld.clone().sub(elbow).normalize();a.cuff.position.copy(wristWorld).addScaledVector(low,-.016);a.cuff.quaternion.copy(a.fore.quaternion);a.wrist.position.copy(wristWorld);
 root.updateMatrixWorld(true);
 // Contact socket belongs to the actual tip mesh, not to the prop or camera.
 const finger=a.tip.localToWorld(new THREE.Vector3(0,0,-1));
 const bulb=a.globe.getWorldPosition(new THREE.Vector3());
 return {target,finger,bulb,contact:f,press,on,visible:a.hand.visible,armLengths:[elbow.distanceTo(shoulder),elbow.distanceTo(wristWorld)],len,buttonZ:a.buttonFace.position.z,light:a.light.intensity,glow:a.globeMaterial.emissiveIntensity};
}
function sirenaPovLightVisible(THREE,camera,point,meshes){
 const ray=new THREE.Raycaster(camera.position,point.clone().sub(camera.position).normalize(),.055,camera.position.distanceTo(point)+.03);
 return ray.intersectObjects(meshes,false);
}
async function checkSirenaPovLightFraming(scene,width,height,signal){
 const s=scene.objects?.find(o=>o.type==="povLightSwitch");if(!s)return [];
 const THREE=await loadSirenaThree();signal?.throwIfAborted();
 const root=createSirenaPovLight(THREE,s),camera=createSirenaPovLightCamera(THREE,s,width,height),a=root.userData.povSwitch,report=[];
 try{
  const at=s.press,ts=[...new Set([...Array.from({length:41},(_,i)=>i/40),at-.045,at-.035,at,at+.035,at+.09,at+.13,at+.15,at+.29])].sort((x,y)=>x-y);
  const vp=(pos)=>{const v=pos.clone().project(camera);return {x:v.x,y:v.y,z:v.z,ok:Math.abs(v.x)<.94&&Math.abs(v.y)<.94&&v.z>-1&&v.z<1};};
  for(const t of ts){
   signal?.throwIfAborted();const q=updateSirenaPovLight(THREE,root,camera,s,t,scene.duration),pos=camera.position,fp=vp(q.finger),bp=vp(q.target),lp=vp(q.bulb),contact=q.contact>.995;
   if(Math.abs(pos.x)>.60||pos.y<1.50||pos.y>1.68||pos.z< -2.26||pos.z>-.25)throw Error("SIRENA_POV_LIGHT: камера вне безопасного пространства.");
   if(q.visible&&(q.len>.669||q.armLengths.some((x,i)=>Math.abs(x-[.34,.33][i])>.004)))throw Error("SIRENA_POV_LIGHT: рука вне достижимости.");
   if(q.press>.001&&(!contact||q.finger.distanceTo(q.target)>.013||!fp.ok||!bp.ok))throw Error("SIRENA_POV_LIGHT: кнопка движется без видимого контакта.");
   if(q.on>.001&&t<at+.035-1e-6||q.light!==q.on*SIRENA_POV_LIGHT_POWER.main)throw Error("SIRENA_POV_LIGHT: свет включился раньше контакта.");
   if(contact){
    const hb=measureSirenaProjectedActor(THREE,a.hand,camera);
    if(hb.behind||hb.left<-.98||hb.right>.98||hb.top>.98||hb.bottom<-.98||(hb.top-hb.bottom)/2<.045)throw Error("SIRENA_POV_LIGHT: рука обрезана или слишком мала при нажатии.");
   }
   const eye=new THREE.Box3().setFromCenterAndSize(pos,new THREE.Vector3(.16,.16,.16));
   if(a.blockers.some(o=>new THREE.Box3().setFromObject(o,true).intersectsBox(eye)))throw Error("SIRENA_POV_LIGHT: камера пересекает геометрию.");
   if(q.visible){
    const b=new THREE.Box3().setFromObject(a.hand,true);
    if(b.min.z< -2.898)throw Error("SIRENA_POV_LIGHT: пальцы пересекают стену.");
   }
   const buttonRay=sirenaPovLightVisible(THREE,camera,q.target,[a.buttonFace,a.button,...a.blockers]);
   if(contact&&(!buttonRay.length||buttonRay[0].object!==a.buttonFace))throw Error("SIRENA_POV_LIGHT: кнопка не видна.");
   const lampRay=sirenaPovLightVisible(THREE,camera,q.bulb,[a.globe,...a.blockers]);
   if((t<.001||t>.94)&&(!lp.ok||!lampRay.length||lampRay[0].object!==a.globe))throw Error("SIRENA_POV_LIGHT: не виден результат — лампа.");
   report.push({t,contact,pressed:q.press,on:q.on,light:q.light,glow:q.glow,len:q.len,armLengths:q.armLengths,camera:pos.toArray(),finger:q.finger.toArray(),target:q.target.toArray(),button:bp,lamp:lp,tip:fp,visible:q.visible});
  }
  if(!report.some(r=>r.pressed>.99&&r.contact)||report[0].light!==0||report.at(-1).light<SIRENA_POV_LIGHT_POWER.main-.01||report.at(-1).visible)throw Error("SIRENA_POV_LIGHT: действие не завершено.");
  return report;
 }finally{disposeSirenaPovCorridor(root);}
}
