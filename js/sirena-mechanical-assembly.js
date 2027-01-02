"use strict";
/*
 * Original, bounded technical visualization. This is a simplified generic
 * optical wireless mouse, not a commercial product model, a real PCB diagram,
 * CAD specification, or arbitrary renderer code supplied by an AI.
 */
const SIRENA_MOUSE_PALETTE=Object.freeze({shell:"#c9d6da",accent:"#328ca2",board:"#31735d"});
function normalizeSirenaGearTrain(item){
 const fields=new Set(["type","family","mechanismId","teeth","palette","drive","speed","view","labels","phase"]);
 const fail=m=>{throw Error("SIRENA_GEAR_PLAN: "+m);};
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!fields.has(k))||typeof item.mechanismId!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(item.mechanismId))fail("некорректные поля схемы.");
 const {teeth,palette,drive,speed,view,labels}=item;
 if(!Array.isArray(teeth)||teeth.length<2||teeth.length>3||teeth.some(n=>![12,16,20,24].includes(n)))fail("выбери 2–3 условные шестерёнки (12,16,20,24 зуба).");
 if(!Array.isArray(palette)||palette.length!==3||palette.some(c=>typeof c!=="string"||!/^#[a-f0-9]{6}$/i.test(c))||new Set(palette.map(c=>c.toLowerCase())).size!==3)fail("нужны три разных HEX цвета [ведущая, ведомая, опора].");
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),[a,b]=palette.map(rgb);
 if(palette.some(c=>Math.max(...rgb(c))<65)||Math.hypot(...a.map((v,i)=>v-b[i]))<60)fail("выбери два хорошо различимых цвета шестерёнок и видимую опору.");
 if(!["cw","ccw"].includes(drive)||!["front","oblique"].includes(view)||!["ru","en","none"].includes(labels)||typeof speed!=="number"||!Number.isFinite(speed)||speed<.25||speed>.65)fail("некорректный режим учебной демонстрации.");
 return {type:"mechanism",family:"gearTrain",mechanismId:item.mechanismId,teeth:teeth.slice(),palette:palette.map(c=>c.toLowerCase()),drive,speed,view,labels,phase:0};
}
function normalizeSirenaMechanism(item){
 if(item?.family==="gearTrain")return normalizeSirenaGearTrain(item);
 if(item?.family==="waterPump")return normalizeSirenaWaterPump(item);
  const fields=new Set(["type","mechanismId","family","palette","size","position","rotation","fromExplode","toExplode","action","focus","labels","phase"]);
  if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!fields.has(k)))throw Error("Некорректные поля механизма.");
  if(typeof item.mechanismId!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(item.mechanismId))throw Error("Механизму нужен стабильный mechanismId.");
  if(item.family!=="opticalMouse")throw Error("Поддерживаемый механизм: opticalMouse.");
  const finite=(v,min,max,key)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)throw Error("Некорректный параметр механизма "+key+".");return v;};
  const vec=(v,f,key)=>{v=v??f;if(!Array.isArray(v)||v.length!==3)throw Error("Некорректный вектор механизма "+key+".");return v.map(n=>finite(n,-24,24,key));};
  const palette=item.palette??{};
  if(typeof palette!=="object"||Array.isArray(palette)||Object.keys(palette).some(k=>!Object.hasOwn(SIRENA_MOUSE_PALETTE,k)))throw Error("Некорректная палитра механизма.");
  const clean=Object.fromEntries(Object.entries(SIRENA_MOUSE_PALETTE).map(([k,fallback])=>{
    const v=palette[k]??fallback;if(typeof v!=="string"||!/^#[a-f0-9]{6}$/i.test(v))throw Error("Цвет механизма должен быть #RRGGBB.");return[k,v.toLowerCase()];
  }));
  const action=item.action??"idle",focus=item.focus??"none",labels=item.labels??"none";
  if(!["idle","scroll","click","track"].includes(action))throw Error("Движение мыши: idle, scroll, click, track.");
  if(!["none","sensor","scroll","click","battery","circuit"].includes(focus))throw Error("Акцент мыши: none, sensor, scroll, click, battery, circuit.");
  if(!["none","ru","en"].includes(labels))throw Error("Подписи механизма: none, ru, en.");
  const position=vec(item.position,[0,0,0],"position"),rotation=vec(item.rotation,[0,0,0],"rotation");
  if(position[1]!==0||rotation[0]!==0||rotation[2]!==0)throw Error("Сборка мыши размещается на плоской поверхности y=0; поворот только по Y.");
  const fromExplode=finite(item.fromExplode??0,0,1,"fromExplode"),toExplode=finite(item.toExplode??fromExplode,0,1,"toExplode");
  // A click demonstration is valid only with the button and switch in the
  // assembled relationship; exploded cutaway can demonstrate wheel rotation.
  if(action==="click"&&(fromExplode>.001||toExplode>.001))throw Error("Нажатие кнопки показывай в собранном состоянии, чтобы кнопка оставалась над переключателем.");
  if((["sensor","battery","circuit"].includes(focus)||action==="track")&&Math.max(fromExplode,toExplode)<.62)throw Error("Внутренний узел показывай при разнесении деталей не менее .62; сквозь закрытый корпус он не виден.");
  return {type:"mechanism",family:"opticalMouse",mechanismId:item.mechanismId,palette:clean,size:finite(item.size??1,.65,1.5,"size"),position,rotation,fromExplode,toExplode,action,focus,labels,phase:finite(item.phase??0,0,180,"phase")};
}
function sirenaMechanismIdentity(s){return JSON.stringify([s.family,s.size,s.palette,s.teeth||null]);}
function sirenaMouseHalfWidth(z){
  const rows=[[-1.65,.22],[-1.48,.57],[-1.13,.80],[-.60,.94],[0,.91],[.55,.85],[1.05,.78],[1.42,.64],[1.65,.26]];
  if(z<=rows[0][0])return rows[0][1];
  for(let i=1;i<rows.length;i++)if(z<=rows[i][0]){
    const a=rows[i-1],b=rows[i],t=(z-a[0])/(b[0]-a[0]),v=t*t*(3-2*t);return a[1]+(b[1]-a[1])*v;
  }
  return rows.at(-1)[1];
}
function sirenaMouseOutline(THREE,sx=1,sz=1,segments=40){
  const p=[];
  for(let i=0;i<=segments;i++){const z=-1.65+3.3*i/segments;p.push(new THREE.Vector2(sirenaMouseHalfWidth(z)*sx,-z*sz));}
  for(let i=segments;i>=0;i--){const z=-1.65+3.3*i/segments;p.push(new THREE.Vector2(-sirenaMouseHalfWidth(z)*sx,-z*sz));}
  return p;
}
function sirenaMouseShape(THREE,sx=1,sz=1,holes=[]){
  const pts=sirenaMouseOutline(THREE,sx,sz),shape=new THREE.Shape(pts);
  for(let p of holes){
    if(THREE.ShapeUtils.isClockWise(p)===THREE.ShapeUtils.isClockWise(pts))p=[...p].reverse();
    shape.holes.push(new THREE.Path(p));
  }return shape;
}
function sirenaMouseExtrude(THREE,shape,depth,bevel=0){
  const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:1,curveSegments:8});
  g.rotateX(-Math.PI/2);return g;
}
// Closed, two-sided sculpted shell surface using indexed custom geometry.
// Top and bottom are distinct; side strips preserve actual shell thickness.
function sirenaMousePanel(THREE,{z0,z1,side=0,rows=26,cols=18}){
  const verts=[],indices=[],count=(rows+1)*(cols+1);
  for(let k=0;k<2;k++)for(let j=0;j<=rows;j++){
    const z=z0+(z1-z0)*j/rows,w=sirenaMouseHalfWidth(z)-.015;
    for(let i=0;i<=cols;i++){
      const u=i/cols,inner=.025+.16*Math.exp(-(((z-.91)/.36)**4));
      let x=side>0?inner+u*(w-inner):side<0?-w+u*(w-inner):w*(u*2-1);
      // Smooth ergonomic crown; the front button surfaces are independent.
      const across=Math.max(0,1-Math.pow(x/Math.max(.01,w),2)),rear=Math.exp(-(((z+.48)/1.04)**2));
      const front=.335+(.13+.30*Math.max(0,1-(z-.30)/1.35))*Math.pow(across,.68);
      const crown=.335+(.34+.30*rear)*Math.pow(across,.65)*(.55+.45*Math.sin(Math.PI*Math.min(1,Math.max(0,(z+1.65)/1.96))*.70));
      const blend=Math.max(0,Math.min(1,(z-.04)/.275));
      const top=side===0?crown+(front-crown)*blend*blend*(3-2*blend):front;
      const bottom=side===0?Math.max(.315,top-.075):Math.max(.31,top-.055);
      verts.push(x,k===0?top:bottom,z);
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const a=j*(cols+1)+i,b=a+1,c=a+cols+1,d=c+1;
    indices.push(a,c,b,b,c,d,a+count,b+count,c+count,b+count,d+count,c+count);
  }
  const edge=(a,b)=>indices.push(a,b,a+count,b,b+count,a+count);
  for(let i=0;i<cols;i++){edge(i+1,i);const a=rows*(cols+1)+i;edge(a,a+1);}
  for(let j=0;j<rows;j++){const a=j*(cols+1);edge(a,a+cols+1);const b=a+cols;edge(b+cols+1,b);}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
// Merge decorative geometry per subassembly/material. Moving groups stay
// separate (wheel, left/right hinge, battery, board, housing).
function mergeSirenaMechanismDecor(THREE,group){
  group.updateMatrixWorld(true);const by=new Map(),children=[...group.children].filter(o=>o.isMesh&&!o.isInstancedMesh);
  for(const o of children){if(Array.isArray(o.material))continue;const k=o.material;
    if(!by.has(k))by.set(k,[]);by.get(k).push(o);
  }
  for(const [m,objects] of by){
    if(objects.length<2)continue;
    const pos=[],norm=[];
    for(const o of objects){
      o.updateMatrix();const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geo.applyMatrix4(o.matrix);
      const p=geo.getAttribute("position"),n=geo.getAttribute("normal");
      for(let i=0;i<p.count;i++){pos.push(p.getX(i),p.getY(i),p.getZ(i));norm.push(n.getX(i),n.getY(i),n.getZ(i));}
      geo.dispose();o.geometry.dispose();group.remove(o);
    }
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(norm,3));
    const mesh=new THREE.Mesh(g,m);mesh.name="detail_"+m.name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
}
function createSirenaOpticalMouse(THREE,s){
  const root=new THREE.Group();root.name=s.mechanismId;
  const group=(name,parent=root)=>{const g=new THREE.Group();g.name=name;parent.add(g);return g;};
  const mat=(n,c,r=.65,m=0)=>{const v=new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});v.name=n;return v;};
  const shell=mat("housing",s.palette.shell,.47,.05),accent=mat("accent",s.palette.accent,.52,.16),rubber=mat("rubber","#272e34",.82),baseMat=mat("tray","#34434c",.62),boardMat=mat("PCB",s.palette.board,.72),gold=mat("trace","#c9a669",.43,.45),steel=mat("metal","#adbcc6",.34,.66),dark=mat("chip","#202e36",.67),cream=mat("cell","#ece4ca",.54,.10),cellRing=mat("cell ring","#607d88",.52,.2),lens=mat("lens","#428aa1",.28,.12);
  const groups={base:group("base"),circuit:group("circuit"),battery:group("battery"),wheel:group("wheel"),shell:group("shell"),buttons:group("buttons")};
  const draw=(parent,g,p,m,name)=>{const o=new THREE.Mesh(g,m);o.position.set(...p);o.name=name;o.castShadow=o.receiveShadow=true;parent.add(o);return o;};
  const cube=(parent,name,w,h,d,p,m,r=.015)=>draw(parent,createSirenaRoundedBlock(THREE,w,h,d,r),p,m,name);
  const cyl=(parent,name,r,depth,p,m,axis="y",segments=24)=>{
    const o=draw(parent,new THREE.CylinderGeometry(r,r,depth,segments),p,m,name);if(axis==="x")o.rotation.z=Math.PI/2;if(axis==="z")o.rotation.x=Math.PI/2;return o;
  };
  const plate=(parent,name,shape,depth,y,m,bev=0)=>draw(parent,sirenaMouseExtrude(THREE,shape,depth,bev),[0,y,0],m,name);
  // Bottom enclosure and physically cut optical opening. Plate and rim are
  // separate parts; the optical aperture is a real Shape hole.
  const ap=[];for(let i=0;i<24;i++){const a=i*Math.PI*2/24;ap.push(new THREE.Vector2(.18*Math.cos(a),.18*Math.sin(a)));}
  const tray=plate(groups.base,"baseplate",sirenaMouseShape(THREE,1,1,[ap]),.10,.055,baseMat,.012);
  plate(groups.base,"perimeter rim",sirenaMouseShape(THREE,1,1,[sirenaMouseOutline(THREE,.91,.94)]),.145,.162,baseMat,.012);
  plate(groups.base,"seam band",sirenaMouseShape(THREE,1.005,1.003,[sirenaMouseOutline(THREE,.934,.952)]),.043,.28,accent,.006);
  for(const z of [-1.15,1.18])for(const x of [-.48,.48])cube(groups.base,"slide foot",.37,.040,.34,[x,.031,z],rubber,.015);
  for(const x of [-.57,.57])for(const z of [-.68,.83]){cyl(groups.base,"mount post",.085,.16,[x,.235,z],baseMat);cyl(groups.base,"post insert",.04,.025,[x,.317,z],steel);}
  // Original board with schematic, nonfunctional trace routes and board
  // components. Exact brands, circuitry or firmware not asserted.
  const board=plate(groups.circuit,"pcb",sirenaMouseShape(THREE,.79,.78),.065,.327,boardMat,.008);
  const sensor=group("sensor",groups.circuit),switches=group("switches",groups.circuit);
  cube(sensor,"optical package",.46,.14,.47,[0,.466,0],dark,.025);
  cyl(sensor,"top sensor window",.125,.035,[0,.552,0],lens, "y",20);
  cyl(sensor,"optical lens",.145,.126,[0,.25,0],lens,"y",24);
  // Small stylized light source adjacent to lens, not a literal circuit schematic.
  cube(sensor,"emitter housing",.15,.075,.16,[.245,.433,-.04],cream,.012);
  const sensorLamp=mat("optical activity","#54b8e3",.35);sensorLamp.emissive=new THREE.Color("#37a9ce");sensorLamp.emissiveIntensity=.14;
  cyl(sensor,"activity window",.045,.02,[.245,.483,-.04],sensorLamp);
  cube(groups.circuit,"controller",.37,.09,.41,[-.30,.427,-.42],dark,.012);
  for(const x of [-.51,-.09])for(let i=0;i<6;i++)cube(groups.circuit,"controller pin",.08,.022,.025,[x,.421,-.56+i*.056],steel,.004);
  for(const x of [-.49,.49]){
    cube(switches,"click switch",.23,.065,.30,[x,.413,1.02],dark,.02);
    cube(switches,"switch button",.12,.019,.075,[x,.452,1.06],cream,.006);
    for(let i=0;i<3;i++)cube(groups.circuit,"smd",.11,.052,.08,[x,.416,.26+i*.17],cream,.006);
  }
  cube(groups.circuit,"wireless controller",.26,.085,.25,[.33,.43,-.38],dark,.014);
  // PCB trace accents, shallow intentional paths that align component regions.
  const trace=(a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],o=cube(groups.circuit,"trace",.018,.009,Math.hypot(dx,dz),[(a[0]+b[0])/2,.400,(a[1]+b[1])/2],gold,.002);o.rotation.y=Math.atan2(dx,dz);};
  for(const sx of [-1,1])for(let i=0;i<5;i++){
    const x=sx*(.27+i*.065),z=-.33+i*.09,z2=.43+i*.10;
    trace([x,z],[x,z2]);trace([x,z2],[sx*.50,z2+.105]);
  }
  for(let i=0;i<6;i++){const x=-.14+i*.055;trace([x,-.73],[x,-.22]);}
  for(const x of [-.55,.55])for(const z of [-.68,.83])cyl(groups.circuit,"screw head",.048,.035,[x,.411,z],steel);
  // Battery lies lengthwise behind the sensor as a generic replaceable cell.
  const battery=groups.battery;
  for(const z of [-1.04,-.09]){cube(battery,"battery holder",.43,.12,.13,[0,.405,z],rubber,.02);cube(battery,"battery contact",.29,.21,.065,[0,.515,z],steel,.016);}
  cyl(battery,"cell jacket",.16,.86,[0,.58,-.56],cream,"z");
  cyl(battery,"cell cap+",.158,.055,[0,.58,-.103],steel,"z");
  cyl(battery,"cell cap-",.158,.055,[0,.58,-1.016],steel,"z");
  cyl(battery,"cell button",.070,.035,[0,.58,-.056],steel,"z");
  for(const z of [-.88,-.25])cyl(battery,"cell band",.162,.085,[0,.58,z],cellRing,"z");
  // The axle and scroll wheel remain geometrically connected during motion.
  const wheelFrame=groups.wheel;
  for(const x of [-.16,.16])cube(wheelFrame,"axle support",.072,.20,.21,[x,.46,.91],baseMat,.018);
  cube(wheelFrame,"rotary encoder",.09,.12,.20,[.14,.50,.91],dark,.018);
  const rotor=group("scroll rotor",wheelFrame);rotor.position.set(0,.66,.91);
  cyl(rotor,"axle",.046,.36,[0,0,0],steel,"x",16);
  cyl(rotor,"rubber scroll wheel",.235,.235,[0,0,0],rubber,"x",32);
  for(const x of [-.132,.132])cyl(rotor,"wheel hub",.15,.025,[x,0,0],steel,"x",24);
  cube(rotor,"rotation index",.018,.052,.035,[.153,.104,0],accent,.005);
  for(let i=0;i<20;i++){
    const a=i*Math.PI*2/20,o=cube(rotor,"tread",.245,.029,.051,[0,.237*Math.cos(a),.237*Math.sin(a)],rubber,.006);
    o.rotation.x=a;
  }
  // Original two-piece top housing. The wheel slot and button gap exist
  // geometrically; no transparency is used to fake the exploded diagram.
  draw(groups.shell,sirenaMousePanel(THREE,{z0:-1.62,z1:.315,rows:28,cols:24}),[0,0,0],shell,"rear sculpted housing");
  const left=group("left button hinge",groups.buttons),right=group("right button hinge",groups.buttons);
  for(const [g,side] of [[left,-1],[right,1]]){
    g.position.set(0,.50,.325);
    const geo=sirenaMousePanel(THREE,{z0:.325,z1:1.62,side,rows:20,cols:12});geo.translate(0,-.50,-.325);
    draw(g,geo,[0,0,0],shell,side<0?"left button panel":"right button panel");
  }
  // Narrow black center insert closes the front/back gap outside the actual wheel slot.
  cube(groups.buttons,"front center insert",.13,.075,.35,[0,.397,1.43],rubber,.015);
  cube(groups.buttons,"rear center insert",.15,.070,.27,[0,.565,.46],rubber,.012);
  // Merge only local static decorations grouped by material; semantic
  // components, optical aperture, independent wheel and clicking panels remain.
  for(const g of [groups.base,groups.circuit,sensor,switches,battery,wheelFrame,rotor])mergeSirenaMechanismDecor(THREE,g);
  const focusRoot={sensor,scroll:rotor,click:left,battery,circuit:groups.circuit}[s.focus];
  if(focusRoot)focusRoot.traverse(o=>{if(o.isMesh&&!Array.isArray(o.material)&&o.material!==sensorLamp){o.material=o.material.clone();o.material.emissive=new THREE.Color("#65bdc5");o.material.emissiveIntensity=.055;}});
  root.scale.setScalar(s.size);root.position.set(...s.position);root.rotation.set(...s.rotation);
  root.userData.mechanism={groups,sensor,switches,sensorLamp,rotor,left,right,
    anchors:{sensor:{group:sensor,p:[0,.55,0]},circuit:{group:groups.circuit,p:[-.6,.42,-.45]},battery:{group:battery,p:[0,.74,-.56]},scroll:{group:wheelFrame,p:[0,.83,.91]},click:{group:groups.buttons,p:[-.5,.60,1.12]}}};
  return root;
}
// Generic educational spur gears, NOT a precise involute or CAD design. The
// abstract pitch-circle relation and alternating motion illustrate the idea.
function sirenaGearLayout(teeth){
 const radii=teeth.map(n=>n*.044),centers=[0];
 for(let i=1;i<radii.length;i++)centers.push(centers.at(-1)+radii[i-1]+radii[i]);
 const left=-radii[0]-.075,right=centers.at(-1)+radii.at(-1)+.075,mid=(left+right)*.5;
 return {radii,centers:centers.map(x=>x-mid),span:right-left,height:Math.max(...radii)+.40};
}
function sirenaGearCamera(spec,width,height){
 const g=sirenaGearLayout(spec.teeth),aspect=width/height,fov=38,angle=spec.view==="oblique"?.20:0;
 const dist=Math.max((g.span+.45)/(2*Math.tan(fov*Math.PI/360)*aspect)*1.20,(g.height*2+.45)/(2*Math.tan(fov*Math.PI/360))*1.28);
 const target=[0,g.height*.76,0],position=[Math.sin(angle)*dist,target[1]+dist*.12,Math.cos(angle)*dist];
 return {fromPosition:position,toPosition:position,fromTarget:target,toTarget:target,fov};
}
function createSirenaGearTrain(THREE,s){
 const root=new THREE.Group(),g=sirenaGearLayout(s.teeth);root.name=s.mechanismId;
 const mat=(color,metalness=.35,roughness=.37)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
 const support=mat(s.palette[2],.12,.64),shaft=mat("#aeb9c0",.6,.28),dark=mat("#24313b",.32,.50),drive=mat(s.palette[0]),output=mat(s.palette[1]);
 const add=(parent,geometry,material,x,y,z,name)=>{const o=new THREE.Mesh(geometry,material);o.position.set(x,y,z);o.name=name;o.castShadow=o.receiveShadow=true;parent.add(o);return o;};
 const base=add(root,createSirenaRoundedBlock(THREE,g.span+.38,.20,.86,.06),support,0,.10,-.12,"support base");
 const axles=[],rotors=[];
 // Fixed support behind the moving gears: one post under each axle, and a
 // shared back beam. No meaningless floating parts.
 add(root,createSirenaRoundedBlock(THREE,g.span-.13,.16,.20,.035),support,0,g.height,-.48,"cross support");
 s.teeth.forEach((n,i)=>{
  const x=g.centers[i],r=g.radii[i],m=i===0?drive:output;
  add(root,createSirenaRoundedBlock(THREE,.18,g.height-.14,.25,.025),support,x,(g.height+.14)/2,-.48,"support post "+i);
  const axial=add(root,new THREE.CylinderGeometry(.10,.10,.78,24),shaft,x,g.height,-.12,"fixed axle "+i);axial.rotation.x=Math.PI/2;axles.push(axial);
  const rotor=new THREE.Group();rotor.name="gear "+(i+1);rotor.position.set(x,g.height,0);root.add(rotor);rotors.push(rotor);
  // A single extruded toothed outline with real flank gaps, not a stack of
  // disconnected boxes. Tooth shapes intentionally schematic.
  const shape=new THREE.Shape(),pitches=[[-.5,-.070],[-.28,-.070],[-.15,.072],[.15,.072],[.28,-.070],[.5,-.070]];
  for(let tooth=0;tooth<n;tooth++)for(const [f,offset] of pitches){const a=(tooth+f)*Math.PI*2/n,rr=r+offset;if(tooth===0&&f===-.5)shape.moveTo(Math.cos(a)*rr,Math.sin(a)*rr);else shape.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);}
  shape.closePath();const hole=new THREE.Path();hole.absarc(0,0,.112,0,Math.PI*2,true);shape.holes.push(hole);
  const geo=new THREE.ExtrudeGeometry(shape,{depth:.15,bevelEnabled:true,bevelThickness:.014,bevelSize:.012,bevelSegments:1,steps:1,curveSegments:16});geo.translate(0,0,-.075);
  add(rotor,geo,m,0,0,0,"continuous toothed wheel");
  const hub=add(rotor,new THREE.TorusGeometry(.19,.048,8,32),shaft,0,0,.10,"hub ring");
  const washer=add(root,new THREE.TorusGeometry(.113,.025,8,24),dark,x,g.height,.18,"axle washer "+i);
  // One offset contrasting marker makes speed and direction legible.
  add(rotor,new THREE.CylinderGeometry(.058,.058,.025,16),shaft,r*.66,0,.103,"rotation marker").rotation.x=Math.PI/2;
 });
 root.userData.mechanism={rotors,axles,anchors:{input:{group:rotors[0],p:[0,0,.14]},output:{group:rotors.at(-1),p:[0,0,.14]}}};
 return root;
}
function updateSirenaGearTrain(root,s,t,duration){
 const a=root.userData.mechanism,angle=(s.drive==="cw"?-1:1)*t*duration*s.speed*Math.PI*2;
 a.rotors.forEach((g,i)=>{g.rotation.z=(i%2?Math.PI/s.teeth[i]:0)+(i%2?-1:1)*angle*s.teeth[0]/s.teeth[i];});
 root.userData.explode=0;root.updateMatrixWorld(true);
}
function updateSirenaMechanism(root,s,t,duration){
  if(s.family==="gearTrain"){updateSirenaGearTrain(root,s,t,duration);return;}
  if(s.family==="waterPump"){updateSirenaWaterPump(root,s,t,duration);return;}
  const a=root.userData.mechanism,p=t*t*(3-2*t),e=s.fromExplode+(s.toExplode-s.fromExplode)*p,time=t*duration+s.phase;
  // Stages follow one assembly axis; separation never changes colors or the
  // identity of a functional component. The optical sensor follows its PCB.
  a.groups.circuit.position.y=.74*e;
  a.groups.battery.position.y=1.28*e;
  a.groups.wheel.position.y=1.91*e;
  a.groups.shell.position.y=2.72*e;
  a.groups.buttons.position.y=2.72*e;
  a.rotor.rotation.x=(s.phase+(s.action==="scroll"?t*duration:0))*Math.PI*2*1.7;
  const click=s.action==="click"?Math.pow(Math.max(0,Math.sin(t*Math.PI*2)),3):0;
  a.left.rotation.x=.045*click;a.right.rotation.x=0;
  a.sensorLamp.emissiveIntensity=s.action==="track"?.45+.28*Math.sin(t*duration*Math.PI*2*2):.14;
  root.updateMatrixWorld(true);root.userData.explode=e;
}
function createSirenaMechanicalObject(THREE,s){return s.family==="gearTrain"?createSirenaGearTrain(THREE,s):s.family==="waterPump"?createSirenaWaterPump(THREE,s):createSirenaOpticalMouse(THREE,s);}
function measureSirenaMechanismBounds(THREE,root,camera){
  let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity,behind=false;
  root.traverse(o=>{
    if(!o.isMesh)return;o.geometry.computeBoundingBox();const b=o.geometry.boundingBox;
    for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z]){
      const v=new THREE.Vector3(x,y,z).applyMatrix4(o.matrixWorld),view=v.clone().applyMatrix4(camera.matrixWorldInverse);
      if(view.z>=-camera.near){behind=true;continue;}v.project(camera);
      left=Math.min(left,v.x);right=Math.max(right,v.x);bottom=Math.min(bottom,v.y);top=Math.max(top,v.y);
    }
  });return {left,right,top,bottom,behind};
}
async function checkSirenaMechanismFraming(scene,width,height,signal){
  const spec=normalizeSirenaThreeScene(scene),list=spec.objects.filter(o=>o.type==="mechanism");
  if(!list.length)return [];
  const THREE=await loadSirenaThree();signal?.throwIfAborted();
  const cSpec=spec.camera||{fromPosition:[0,4,12],toPosition:[0,4,12],fromTarget:[0,1,0],toTarget:[0,1,0],fov:42};
  const camera=new THREE.PerspectiveCamera(cSpec.fov,width/height,.1,1000),entries=list.map(s=>({s,root:createSirenaMechanicalObject(THREE,s)})),report=[];
  try{
    for(const t of list.some(s=>s.family==="waterPump")?Array.from({length:25},(_,i)=>i/24):[0,.25,.5,.75,.999]){
      signal?.throwIfAborted();applySirenaThreeCamera(camera,cSpec,t);
      for(const {s,root} of entries){
        updateSirenaMechanism(root,s,t,spec.duration);const b=measureSirenaMechanismBounds(THREE,root,camera),w=(b.right-b.left)/2,h=(b.top-b.bottom)/2;
        if(b.behind||b.left<-.98||b.right>.98||b.top>.98||b.bottom<-.98||!Number.isFinite(w+h)||Math.max(w,h)<.32||w*h<.075)throw Error("Механизм "+s.mechanismId+" обрезан или слишком мал. Исправь камеру с учётом разнесения деталей.");
        if(s.family==="waterPump"){
          // Reserve clear heading/footer space; validate actual valve and
          // piston geometry and chamber continuity, not only model fields.
          const a=root.userData.mechanism,state=root.userData.pumpState;
          if(b.top>.77||b.bottom<-.69||state.inlet>0&&state.outlet>0||Math.abs(a.chamber.position.y+a.chamber.scale.y/2-a.piston.position.y)>.0001||a.valves.some(v=>Math.abs(v.ball.position.x-v.closedX-.22*(v.sign<0?state.inlet:state.outlet))>.0001))throw Error("SIRENA_PUMP: нарушено положение механизма, клапана или место для подписи.");
        }
        report.push({mechanismId:s.mechanismId,t,explode:root.userData.explode,...b,...(s.family==="waterPump"?{pumpState:root.userData.pumpState}:{})});
      }
    }return report;
  }finally{entries.forEach(({root})=>disposeSirenaThreeTree(root));}
}
const SIRENA_MOUSE_LABELS=Object.freeze({
  en:{sensor:"Optical sensor",circuit:"Circuit board",battery:"Battery",scroll:"Scroll wheel",click:"Click button"},
  ru:{sensor:"Датчик",circuit:"Плата",battery:"Батарея",scroll:"Колесо",click:"Кнопка"}
});
// Diagram callouts are optional and localized; anchors are tied to actual
// component groups, not hand-drawn screen guesses. Limit to four labels.
function drawSirenaMechanismLabels(THREE,ctx,entries,camera,width,height){
  const item=entries.find(({spec})=>spec.type==="mechanism"&&spec.labels!=="none");
  if(!item)return;
  const root=item.object,s=item.spec,e=root.userData.explode,a=root.userData.mechanism;
  if(s.family==="waterPump"){sirenaWaterPumpLabels(THREE,ctx,root,s,camera,width,height);return;}
  const gear=s.family==="gearTrain";
  const labels=gear?(s.labels==="ru"?{input:"Ведущая",output:"Ведомая"}:{input:"Input gear",output:"Output gear"}):SIRENA_MOUSE_LABELS[s.labels];if(!labels)return;
  const keys=gear?["input","output"]:s.focus!=="none"?(["sensor","battery","circuit"].includes(s.focus)&&e<.62?[]:[s.focus]):e>.62?["scroll","battery","sensor"]:[];
  if(!keys.length)return;
  const font=Math.max(12,Math.round(Math.min(width,height)*.031)),pad=font*.50,boxH=font*1.80,gap=boxH+font*.34;
  ctx.save();ctx.font="600 "+font+"px Arial,sans-serif";ctx.textBaseline="middle";
  if(gear){
    // A visible honest diagram label; no model-invented engineering claims.
    const title=s.labels==="ru"?"Условная зубчатая передача":"Simplified gear train";
    const heading=Math.floor(Math.min(width,height)*.047);ctx.font="700 "+heading+"px Arial,sans-serif";ctx.textAlign="center";ctx.fillStyle="#e8f1f5";
    ctx.fillText(title,width*.5,height*.105);
    ctx.font="600 "+font+"px Arial,sans-serif";ctx.textAlign="left";
  }
  const points=keys.map((key,i)=>{
    const anchor=a.anchors[key],v=new THREE.Vector3(...anchor.p).applyMatrix4(anchor.group.matrixWorld).project(camera);
    return {key,i,x:(v.x*.5+.5)*width,y:(.5-v.y*.5)*height,side:v.x<0?"left":"right",text:labels[key]};
  });
  for(const side of ["left","right"]){
    const subset=points.filter(p=>p.side===side).sort((a,b)=>a.y-b.y);let end=0;
    for(const p of subset){
      const w=ctx.measureText(p.text).width+pad*2,x=side==="left"?width*.035:width*.965-w;
      let y=Math.max(height*.08+boxH/2,Math.min(height*.86-boxH/2,p.y));y=Math.max(y,end+gap/2);if(y>height*.88)y=height*.88;
      end=y+gap/2;
      const edge=side==="left"?x+w:x;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(edge+(side==="left"?font*.45:-font*.45),y);ctx.lineTo(edge,y);
      ctx.strokeStyle="#dae7e7";ctx.lineWidth=Math.max(1,Math.min(width,height)/450);ctx.stroke();
      ctx.beginPath();ctx.arc(p.x,p.y,Math.max(2,font*.16),0,Math.PI*2);ctx.fillStyle="#72d5e4";ctx.fill();
      ctx.fillStyle="rgba(14,25,33,.88)";ctx.fillRect(x,y-boxH/2,w,boxH);ctx.fillStyle="#f1f6f3";ctx.fillText(p.text,x+pad,y);
    }
  }
  ctx.restore();
}
