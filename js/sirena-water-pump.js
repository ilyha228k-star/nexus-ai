"use strict";
/* Original idealized single-acting water-pump section. Not a CAD model,
 * engineering specification, pressure calculation or manufacturing guide.
 * Educational principle: DOE-HDBK-1018/1-93, Mechanical Science, pumps. */
function sirenaWaterPumpIntent(options){
 const style=String(options.style||""),seconds=Number.parseInt(String(options.duration||"5"),10),idea=String(options.idea||"").trim().toLowerCase();
 if(style!=="3D Explainer"||seconds<4||seconds>8||options.experimentalProvider||options.references?.length||options.sculptureTextOnly===false||idea.length>180)return null;
 // Positive whole-brief grammar; only ordinary water, not arbitrary pumps,
 // motors, gas, fuel, pressure equipment or requested fabrication.
 const en=/^(?:(?:show|explain|illustrate|animate) (?:the )?(?:cutaway of |cross[- ]section of |how )?|how (?:does )?)?(?:a |the )?(?:(?:hand[- ]operated|manual|hand) (?:piston )?water pump|(?:single[- ]acting )?piston water pump)(?: works?| working principle| in (?:a )?(?:cutaway|cross[- ]section)| with (?:a )?(?:cutaway|cross[- ]section))?[.!?]?$/;
 const ru=/^(?:(?:покажи|объясни|анимируй) (?:как работает |принцип работы |разрез )?|как работает |принцип работы |разрез )?(?:ручн(?:ой|ого|ый) (?:поршнев(?:ой|ого|ый) )?(?:водян(?:ой|ого|ый) насос(?:а)?|насос(?:а)? для воды)|поршнев(?:ой|ого|ый) водян(?:ой|ого|ый) насос(?:а)?)(?: в разрезе| с разрезом)?[.!?]?$/;
 if(!en.test(idea)&&!ru.test(idea))return null;
 return {locale:/[а-яё]/i.test(idea)?"ru":"en",maxCycles:seconds>=8?2:1};
}
function sirenaWaterPumpPrompt(options,intent,duration){
 return 'Return one compact JSON scene only: {"scenes":[{"objects":[{"type":"mechanism","family":"waterPump","mechanismId":"pump","palette":["#507084","#3bb9d5","#d6ae67"],"cycles":1,"first":"suction","view":"front","focus":"valves","labels":"'+intent.locale+'"}]}]}. Original simple manually operated water pump cutaway, idealized one-way water flow. Choose three contrasting HEX colors [body,blue/cyan water,piston], cycles 1'+(intent.maxCycles===2?' or 2':'')+', first suction/discharge, view front/oblique, focus whole/valves/piston, labels '+intent.locale+'/none. Local renderer connects piston and check valves and animates water. No dimensions, pressure, engineering specifications, energy claims, extra objects, camera, environment, code or dialogue. Frame '+options.format+', '+duration+'s. Idea: '+options.idea;
}
function normalizeSirenaWaterPump(item){
 const fail=m=>{throw Error("SIRENA_PUMP: "+m);},keys=["type","family","mechanismId","palette","cycles","first","view","focus","labels"];
 if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).length!==keys.length||Object.keys(item).some(k=>!keys.includes(k))||item.type!=="mechanism"||item.family!=="waterPump"||typeof item.mechanismId!=="string"||!/^[a-zA-Z0-9_-]{1,24}$/.test(item.mechanismId))fail("неверный компактный план.");
 const {palette,cycles,first,view,focus,labels}=item,rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),dist=(a,b)=>Math.hypot(...rgb(a).map((v,i)=>v-rgb(b)[i]));
 if(!Array.isArray(palette)||palette.length!==3||palette.some(c=>typeof c!=="string"||!/^#[a-f0-9]{6}$/i.test(c))||palette.some((c,i)=>palette.some((b,j)=>i!==j&&dist(c,b)<65))||palette.some(c=>Math.max(...rgb(c))<80))fail("различимые корпус, вода и поршень — три HEX цвета.");
 const [wr,wg,wb]=rgb(palette[1]);if(wb<wr+15||Math.max(wg,wb)<wr+25)fail("вода показана читаемым голубым/бирюзовым акцентом.");
 if(![1,2].includes(cycles)||!["suction","discharge"].includes(first)||!["front","oblique"].includes(view)||!["whole","valves","piston"].includes(focus)||!["ru","en","none"].includes(labels))fail("неверный учебный режим.");
 return {...item,palette:palette.map(c=>c.toLowerCase())};
}
/* A deterministic ideal cycle. At extrema both check valves seat. The
 * chamber remains filled; piston displacement changes liquid volume, not
 * its apparent free-surface level. No fluid simulation or pressure numbers. */
function sirenaWaterPumpState(s,t){
 const p=(Math.min(1,Math.max(0,t))*s.cycles+(s.first==="discharge"?.5:0))*Math.PI*2;
 const lift=(1-Math.cos(p))*.5,velocity=Math.sin(p),stroke=Math.abs(velocity)<1e-7?"turn":velocity>0?"suction":"discharge";
 const opening=stroke==="turn"?0:Math.min(1,Math.abs(velocity)*2);
 return {lift,stroke,opening,inlet:stroke==="suction"?opening:0,outlet:stroke==="discharge"?opening:0,waterHeight:.65+lift*1.12,pistonY:1.24+lift*1.12};
}
function sirenaWaterPumpCamera(s,w,h){
 const fov=38,aspect=w/h,angle=s.view==="oblique"?.21:0;
 const d=Math.max(3.9/(2*Math.tan(fov*Math.PI/360)*aspect)*1.12,4.75/(2*Math.tan(fov*Math.PI/360))*1.54);
 const y=2.15+(s.focus==="piston"?.10:s.focus==="valves"?-.09:0);
 return {fromPosition:[Math.sin(angle)*d,y+d*.035,Math.cos(angle)*d],toPosition:[Math.sin(angle)*d*.99,y+d*.035,Math.cos(angle)*d*.99],fromTarget:[0,y,0],toTarget:[0,y,0],fov};
}
/* Extruded half-annulus or half-disc. A genuine removed front sector,
 * not transparency painted onto a closed tube. Units are illustration only. */
function sirenaPumpSection(THREE,outer,inner,length){
 const shape=new THREE.Shape(),n=32;
 for(let i=0;i<=n;i++){const a=Math.PI*i/n,x=outer*Math.cos(a),y=outer*Math.sin(a);i?shape.lineTo(x,y):shape.moveTo(x,y);}
 if(inner>0){for(let i=n;i>=0;i--){const a=Math.PI*i/n;shape.lineTo(inner*Math.cos(a),inner*Math.sin(a));}}
 else shape.lineTo(0,0);
 shape.closePath();const g=new THREE.ExtrudeGeometry(shape,{depth:length,bevelEnabled:false,steps:1,curveSegments:1});g.rotateX(-Math.PI/2);g.translate(0,-length/2,0);g.computeVertexNormals();return g;
}
function createSirenaWaterPump(THREE,s){
 const root=new THREE.Group();root.name=s.mechanismId;
 const mat=(color,roughness=.42,metalness=.25)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
 const shell=mat(s.palette[0],.34,.40),edge=mat("#dce4e5",.35,.5),seal=mat("#293137",.65,.07),moving=mat(s.palette[2],.33,.35),rodmat=mat("#b8c6ce",.26,.65),water=mat(s.palette[1],.36,.02),flow=mat("#d8f7f5",.6,0);
 const add=(parent,g,m,pos,name)=>{const o=new THREE.Mesh(g,m);o.position.set(...pos);o.name=name;o.castShadow=o.receiveShadow=true;parent.add(o);return o;};
 const block=(parent,size,m,pos,name)=>add(parent,createSirenaRoundedBlock(THREE,...size,.025),m,pos,name);
 const cyl=(parent,r,h,m,pos,name)=>add(parent,new THREE.CylinderGeometry(r,r,h,40),m,pos,name);
 const section=(parent,r,inside,h,m,pos,name,alongX=false)=>{const o=add(parent,sirenaPumpSection(THREE,r,inside,h),m,pos,name);if(alongX)o.rotation.z=-Math.PI/2;return o;};
 // Foot and lower manifold, rear cutaway column and fixed open ring guide.
 block(root,[3.00,.14,1.15],shell,[0,.07,-.08],"support foot");
 block(root,[1.52,.43,.62],shell,[0,.34,-.18],"rear manifold housing");
 section(root,.75,.615,2.20,shell,[0,1.69,0],"removed-front cylinder wall");
 for(const y of [.59,2.79])section(root,.80,.61,.12,edge,[0,y,0],"sectioned cylinder flange");
 section(root,.79,.61,.055,seal,[0,2.67,0],"upper gasket");
 // Fixed rod guide as hollow half-ring, no closed front hiding the chamber.
 section(root,.30,.105,.22,edge,[0,2.95,0],"rod guide");
 section(root,.31,.105,.045,seal,[0,3.075,0],"guide seal");
 const piston=new THREE.Group();root.add(piston);piston.name="connected piston and handle";
 // Piston full-width disk seen as flat face; edge sealing ring meets the
 // chamber bore visually. All rod and handle pieces translate as a group.
 cyl(piston,.608,.115,moving,[0,.058,0],"piston head");
 cyl(piston,.615,.035,seal,[0,.018,0],"piston sealing ring");
 cyl(piston,.085,1.96,rodmat,[0,1.055,0],"piston rod");
 block(piston,[.91,.14,.20],moving,[0,2.07,0],"manual T handle");
 for(const x of [-.39,.39])block(piston,[.15,.20,.24],seal,[x,2.07,0],"handle grips");
 const chamber=section(root,.604,0,1,water,[0,1,0],"water volume, sectioned");
 // Visible cut-face water is a half-disc extrusion; top stays under piston.
 // Two horizontal half-section valve housings lead to the same lower chamber.
 const valves=[],beads=[];
 for(const sign of [-1,1]){
  const x=sign*1.19,pipeY=.82;
  section(root,.235,.166,1.16,shell,[x,pipeY,0],sign<0?"water inlet passage":"water outlet passage",true);
  section(root,.268,.166,.075,edge,[sign*1.78,pipeY,0],"sectioned pipe rim",true);
  // Larger cutaway body reveals the independently seating check element.
  section(root,.30,.21,.52,edge,[x,pipeY,0],"sectioned one-way valve cage",true);
  const seatX=x-.17,seat=section(root,.212,.091,.045,seal,[seatX,pipeY,0],"one-way valve seat",true);
  const ball=add(root,new THREE.SphereGeometry(.126,24,16),moving,[seatX+.10,pipeY,0],"check valve element");
  // Static short half-volume in pipe; only directional markers animate
  // while the relevant valve is open. The chamber also remains water-filled.
  section(root,.158,0,.28,water,[sign*1.63,pipeY,-.008],"water in outside pipe",true);
  section(root,.158,0,.28,water,[sign*.72,pipeY,-.008],"water near chamber",true);
  valves.push({ball,seat,closedX:seatX+.10,sign});
  const group=new THREE.Group();root.add(group);group.name=sign<0?"moving inlet flow markers":"moving outlet flow markers";
  for(let i=0;i<3;i++){
   const o=add(group,new THREE.ConeGeometry(.057,.13,12),flow,[0,pipeY,.15],"flow direction");o.rotation.z=-Math.PI/2;o.castShadow=false;
  }
  beads.push({group,sign,pipeY});
 }
 root.userData.mechanism={piston,chamber,valves,beads,anchors:{piston:{group:piston,p:[0,.07,.30]},inlet:{group:root,p:[-1.2,.82,.1]},outlet:{group:root,p:[1.2,.82,.1]}}};
 return root;
}
function updateSirenaWaterPump(root,s,t,duration){
 const a=root.userData.mechanism,state=sirenaWaterPumpState(s,t);
 a.piston.position.y=state.pistonY;
 a.chamber.scale.y=state.waterHeight;a.chamber.position.y=.59+state.waterHeight/2;
 a.valves.forEach(v=>{v.ball.position.x=v.closedX+.22*(v.sign<0?state.inlet:state.outlet);});
 a.beads.forEach(b=>{
  const active=b.sign<0?state.inlet:state.outlet;b.group.visible=active>.004;
  // Track spatial progress only on the open fluid passage. Movement is
  // proportional to displaced chamber volume, not arbitrary animation time.
  const q=state.stroke==="suction"?state.lift:1-state.lift;
  b.group.children.forEach((o,i)=>{const phase=(q*1.75+i/3)%1;o.position.x=b.sign<0?-1.77+phase*1.15:.62+phase*1.15;});
 });
 root.userData.explode=0;root.userData.pumpState=state;root.updateMatrixWorld(true);
}
function sirenaWaterPumpLabels(THREE,ctx,root,s,camera,width,height){
 if(s.labels==="none")return;
 const ru=s.labels==="ru",state=root.userData.pumpState,short=Math.min(width,height),font=Math.max(12,Math.round(short*.039)),title=Math.max(15,Math.round(short*.050));
 ctx.save();ctx.textAlign="center";ctx.textBaseline="middle";
 ctx.fillStyle="#e9f3f4";ctx.font="700 "+title+"px Arial,sans-serif";
 ctx.fillText(ru?"Ручной водяной насос":"Hand water pump",width*.5,height*.064);
 ctx.font="500 "+font+"px Arial,sans-serif";ctx.fillStyle="#adc7cd";ctx.fillText(ru?"Условный разрез":"Simplified cutaway",width*.5,height*.064+title*1.16);
 const text=state.stroke==="suction"?(ru?"Всасывание · вход открыт":"Suction · inlet open"):state.stroke==="discharge"?(ru?"Нагнетание · выход открыт":"Discharge · outlet open"):(ru?"Смена хода · клапаны закрыты":"Stroke reversal · valves closed");
 ctx.fillStyle="rgba(15,31,41,.9)";ctx.fillRect(width*.055,height*.88,width*.89,font*2.0);ctx.font="600 "+font+"px Arial,sans-serif";ctx.fillStyle="#e6f5f4";ctx.fillText(text,width*.5,height*.88+font);
 const anchor=root.userData.mechanism.anchors;
 const keys=s.focus==="piston"?["piston"]:s.focus==="whole"?["piston","inlet","outlet"]:["inlet","outlet"];
 for(const key of keys){
  const a=anchor[key],v=new THREE.Vector3(...a.p).applyMatrix4(a.group.matrixWorld).project(camera),px=(v.x*.5+.5)*width,py=(.5-v.y*.5)*height;
  const label=key==="piston"?(ru?"Поршень":"Piston"):key==="inlet"?(ru?"Вход":"Inlet"):(ru?"Выход":"Outlet");
  const xx=key==="piston"?width*.18:key==="inlet"?width*.21:width*.79,yy=key==="piston"?Math.max(height*.25,Math.min(height*.70,py-font*1.9)):Math.min(height*.81,py+font*2.0);
  ctx.strokeStyle="#c2d9dd";ctx.lineWidth=Math.max(1,short/420);ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(xx,yy);ctx.stroke();
  ctx.fillStyle="#e5f2f3";ctx.beginPath();ctx.arc(px,py,Math.max(2,short*.006),0,Math.PI*2);ctx.fill();
  ctx.font="600 "+font+"px Arial,sans-serif";const bw=ctx.measureText(label).width+font*.9;ctx.fillStyle="rgba(14,28,38,.88)";ctx.fillRect(xx-bw/2,yy-font*.75,bw,font*1.5);ctx.fillStyle="#eaf4f5";ctx.fillText(label,xx,yy);
 }
 ctx.restore();
}
