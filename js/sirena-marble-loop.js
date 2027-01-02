"use strict";
// Decorative closed-ring motion family. A kinematic display, not a physics
// simulator or engineered mechanism. Original materials, all geometry local.
function sirenaMarbleLoopIntent(options,seconds,request={}){
 const idea=String(options.idea||"").trim(),style=String(options.style||"");
 if(style!=="3D Render Animation"||seconds<5||seconds>8||options.duration!==undefined&&parseInt(String(options.duration),10)!==seconds||idea.length>220||options.experimentalProvider||options.sculptureTextOnly===false||options.marbleTextOnly===false||options.references?.length||options.videoReferenceFrames||request.attachments?.length||request.attachmentData?.length||request.largeAttachmentRefs?.length)return null;
 const en=/^(?:(3|4|5|three|four|five) )?colorful marbles roll(?:ing)? around a closed circular track in a seamless satisfying loop[.!]?$/i;
 const ru=/^(?:(3|4|5|три|четыре|пять) )?цветные шарики катятся по замкнутой круглой дорожке в зацикленной залипательной анимации[.!]?$/iu;
 // Optional number uses natural Russian case (три цветных шарика).
 const ruCount=/^(3|4|5|три|четыре|пять) цветных шарик(?:а|ов) катятся по замкнутой круглой дорожке в зацикленной залипательной анимации[.!]?$/iu;
 const m=en.exec(idea)||ruCount.exec(idea)||ru.exec(idea);if(!m)return null;
 const numbers={three:3,four:4,five:5,три:3,четыре:4,пять:5};
 return {count:m[1]?numbers[m[1].toLowerCase()]||Number(m[1]):null,duration:seconds};
}
function sirenaMarbleLoopPrompt(intent,format){
 return 'One compact JSON scene only: '+JSON.stringify({scenes:[{objects:[{type:"marbleLoop",v:1,count:intent.count||4,profile:"fluted",palette:["#c76e62","#ded6b5","#348a8d"],track:"#305a63",material:"ceramic",tempo:"pulse",view:"threeQuarter"}]}]})+'. Original ornamental display: closed round lane, colored marbles continuously rolling, no launch, no other object, text, camera or executable code. '+(intent.count?'Keep exactly '+intent.count+' marbles. ':'Choose 3–5 marbles. ')+'Choose smooth/fluted base, 3 distinct HEX marble colors, contrasting HEX track color, ceramic/enamel glaze, even/pulse tempo, threeQuarter/overhead view. Studio and actual no-slip circular animation constructed locally. Seamless '+intent.duration+'s loop, '+format+'.';
}
function normalizeSirenaMarbleLoop(s,intent=null){
 const keys=["type","v","count","profile","palette","track","material","tempo","view"],fail=()=>{throw Error("SIRENA_MARBLE_LOOP: нужен один замкнутый круг с 3–5 цветными шариками, указанной палитрой и допустимыми настройками.");};
 if(!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).length!==keys.length||Object.keys(s).some(k=>!keys.includes(k))||s.type!=="marbleLoop"||s.v!==1||!Number.isInteger(s.count)||s.count<3||s.count>5||intent?.count&&s.count!==intent.count||!["smooth","fluted"].includes(s.profile)||!["ceramic","enamel"].includes(s.material)||!["even","pulse"].includes(s.tempo)||!["threeQuarter","overhead"].includes(s.view)||!Array.isArray(s.palette)||s.palette.length!==3||s.palette.some(c=>typeof c!=="string"||!/^#[0-9a-f]{6}$/i.test(c))||typeof s.track!=="string"||!/^#[0-9a-f]{6}$/i.test(s.track))fail();
 const palette=s.palette.map(c=>c.toLowerCase()),track=s.track.toLowerCase(),rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),distance=(a,b)=>Math.hypot(...rgb(a).map((v,i)=>v-rgb(b)[i]));
 if(new Set(palette).size!==3||palette.some((c,i)=>palette.some((b,j)=>i!==j&&distance(c,b)<48))||palette.some(c=>distance(c,track)<40))fail();
 return {...s,palette,track};
}
function sirenaMarbleLoopLayout(s){
 const R=1.65,k=6,r=R/Math.sqrt(k*k-1),floor=.47,top=floor+2*r;
 const baseR=R+.62,profile=[
  [-.49,.18],[.49,.18],[.57,.23],[.59,.30],[.57,.36],[.46,.58],[.43,.63],[.39,.64],[.35,.60],[.33,.54],[.27,floor],[-.27,floor],[-.33,.54],[-.35,.60],[-.39,.64],[-.43,.63],[-.46,.58],[-.57,.36],[-.59,.30],[-.57,.23],[-.49,.18]
 ];
 // Closest distance from any cross-section segment to the ball centre.
 // Rotational symmetry means this fully bounds the lane, not just samples.
 const y=floor+r,distances=profile.slice(0,-1).map((p,i)=>{const q=profile[i+1],dx=q[0]-p[0],dy=q[1]-p[1],t=Math.max(0,Math.min(1,((-p[0])*dx+(y-p[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(p[0]+dx*t,p[1]+dy*t-y);});
 const laneGap=Math.min(...distances)-r,marbleGap=2*R*Math.sin(Math.PI/s.count)-2*r,rimGap=Math.hypot(.414,.647-y)-.012-r;
 if(laneGap<-.000001||marbleGap<.08||rimGap<.06||Math.abs(laneGap)>1e-6)throw Error("SIRENA_MARBLE_LOOP: неверный контакт или пересечение дорожки.");
 return {R,k,r,floor,top,baseR,profile,laneGap,marbleGap,rimGap};
}
function sirenaMarbleLoopAngle(spec,t,index=0){
 const u=((t%1)+1)%1,phase=u+(spec.tempo==="pulse"?.17*Math.sin(2*Math.PI*u)/(2*Math.PI):0);
 return 2*Math.PI*(phase+index/spec.count);
}
function sirenaMarbleLoopPose(THREE,spec,layout,t,i){
 const theta=sirenaMarbleLoopAngle(spec,t,i),axis=new THREE.Vector3(-layout.R/layout.r,-1,0).normalize(),q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),theta);
 q.multiply(new THREE.Quaternion().setFromAxisAngle(axis,theta*layout.k));
 return {position:new THREE.Vector3(layout.R*Math.cos(theta),layout.floor+layout.r,-layout.R*Math.sin(theta)),orientation:q};
}
function sirenaMarbleLoopTexture(THREE,color,index){
 const w=192,h=96,data=new Uint8Array(w*h*4),base=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 // Continuous spherical-coordinate pigmented ribbons, including at the UV seam.
 // Asymmetry stays painted on the actual rotating sphere, not world projected.
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const phi=Math.PI*j/(h-1),theta=2*Math.PI*i/(w-1),x=Math.sin(phi)*Math.cos(theta),y=Math.cos(phi),z=Math.sin(phi)*Math.sin(theta);
  const phase=9*y+3.1*Math.sin(2.6*x+1.5*z+index*.71)+1.8*z+1.2*Math.sin(5*x-2*z);
  const v=Math.sin(phase),ribbon=Math.max(0,Math.min(1,(v-.47)*6)),edge=Math.max(0,1-Math.abs(v-.39)*18);
  const fine=.025*Math.sin(23*x+13*y)*Math.sin(19*z-8*y),cream=[245,236,208];
  const off=(j*w+i)*4;
  for(let c=0;c<3;c++)data[off+c]=Math.round(Math.max(0,Math.min(255,base[c]*(1-ribbon*.84)*(1-edge*.17)+cream[c]*ribbon*.84+fine*255)));
  data[off+3]=255;
 }
 const texture=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;
}
function createSirenaMarbleLoop(THREE,input){
 const spec=normalizeSirenaMarbleLoop(input),layout=sirenaMarbleLoopLayout(spec),{R,r,baseR}=layout,root=new THREE.Group();root.name="OriginalMarbleDisplay";
 const physical=(color,roughness,metalness,coat=.28)=>new THREE.MeshPhysicalMaterial({color,roughness,metalness,clearcoat:coat,clearcoatRoughness:.23,envMapIntensity:1.05});
 const trackMat=physical(spec.track,.31,.08,.69),dark=physical(new THREE.Color(spec.track).multiplyScalar(.40),.46,.14,.25),rim=physical("#c4a577",.26,.82,.25),inset=physical(new THREE.Color(spec.track).multiplyScalar(.72),.60,.04,.24);
 function mesh(g,m,name){const o=new THREE.Mesh(g,m);o.name=name;o.castShadow=true;o.receiveShadow=true;root.add(o);return o;}
 function lathe(points,material,name,fluted=false){
  const g=new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)),128);
  if(fluted){const p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),radius=Math.hypot(x,z);if(radius>baseR-.15&&y>.035&&y<.17){const k=1-.014*(.5+.5*Math.cos(32*Math.atan2(z,x)))*Math.sin(Math.PI*(y-.035)/.135);p.setXYZ(i,x*k,y,z*k);}}p.needsUpdate=true;g.computeVertexNormals();}
  return mesh(g,material,name);
 }
 // Weighted, layered design. Actual uninterrupted matte contact floor in
 // the center of one thick glazed channel with rounded inner/outer walls.
 lathe([[0,0],[baseR-.12,0],[baseR-.05,.027],[baseR,.055],[baseR,.14],[baseR-.035,.18],[baseR-.14,.225],[0,.225]],dark,"Rounded pedestal",spec.profile==="fluted");
 lathe([[baseR-.10,.165],[baseR-.04,.165],[baseR-.036,.183],[baseR-.10,.192],[baseR-.10,.165]],rim,"Satin lower inlay");
 lathe(layout.profile.map(([d,y])=>[R+d,y]),trackMat,"Continuous glazed ceramic channel");
 // Lateral rails are ornamental ridges well clear of the rolling spheres.
 // The single channel surface owns the floor and avoids coplanar overlap.
 function ring(radius,tube,y,mat,name){const o=mesh(new THREE.TorusGeometry(radius,tube,8,128),mat,name);o.rotation.x=Math.PI/2;o.position.y=y;return o;}
 ring(R+.414,.012,.647,rim,"Outer polished rim");
 ring(R-.414,.012,.647,rim,"Inner polished rim");
 lathe([[0,.23],[R-.59,.23],[R-.57,.255],[R-.57,.29],[R-.61,.30],[0,.30]],inset,"Recessed central disk");
 ring(R-.76,.009,.306,rim,"Central concentric inlay");
 ring(R-.91,.007,.307,rim,"Central fine inlay");
 const balls=[],ballGeo=new THREE.SphereGeometry(r,48,32);
 for(let i=0;i<spec.count;i++){
  const texture=sirenaMarbleLoopTexture(THREE,spec.palette[i%3],i);
  const m=new THREE.MeshPhysicalMaterial({color:0xffffff,map:texture,roughness:spec.material==="ceramic"?.26:.19,metalness:spec.material==="ceramic"?.025:.13,clearcoat:.86,clearcoatRoughness:.17,envMapIntensity:1.05});
  const ball=mesh(ballGeo,m,"Painted marble "+(i+1));ball.userData.marbleOwnedTexture=texture;balls.push(ball);
 }
 root.userData.marbleLoop={spec,layout,balls};updateSirenaMarbleLoop(THREE,root,0);return root;
}
function updateSirenaMarbleLoop(THREE,root,t){
 const {spec,layout,balls}=root.userData.marbleLoop;
 for(let i=0;i<balls.length;i++){const p=sirenaMarbleLoopPose(THREE,spec,layout,t,i);balls[i].position.copy(p.position);balls[i].quaternion.copy(p.orientation);}
 root.updateMatrixWorld(true);
}
function applySirenaMarbleLoopCamera(THREE,camera,spec,layout,t){
 const a=2*Math.PI*(((t%1)+1)%1),elev=spec.view==="overhead"?.92:.68,yaw=.67+.11*Math.sin(a);
 camera.fov=39;camera.updateProjectionMatrix();
 const center=new THREE.Vector3(0,layout.top*.5,0),R=layout.baseR,H=layout.top*.5,ce=Math.cos(elev),se=Math.sin(elev),tv=Math.tan(camera.fov*Math.PI/360)*.91,th=tv*camera.aspect;
 const horizontal=H*se+Math.hypot(R*ce,R/th);let vertical=0;
 for(const dy of [-H,H])for(const d of [-R,R])vertical=Math.max(vertical,d*ce+dy*se+Math.abs(dy*ce-d*se)/tv);
 camera.position.copy(center).add(new THREE.Vector3(Math.sin(yaw)*ce,se,Math.cos(yaw)*ce).multiplyScalar(Math.max(horizontal,vertical)+.02));camera.lookAt(center);camera.updateMatrixWorld(true);
}
function measureSirenaMarbleLoopFrame(THREE,root,camera){
 const v=new THREE.Vector3(),view=new THREE.Vector3();let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity,behind=false;
 root.traverse(o=>{if(!o.geometry)return;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);if(view.copy(v).applyMatrix4(camera.matrixWorldInverse).z>=-camera.near){behind=true;continue;}v.project(camera);left=Math.min(left,v.x);right=Math.max(right,v.x);bottom=Math.min(bottom,v.y);top=Math.max(top,v.y);}});
 if(behind||left<-.98||right>.98||bottom<-.98||top>.98||Math.max(right-left,top-bottom)<.52)throw Error("SIRENA_MARBLE_LOOP: круг выходит за кадр или слишком мал.");
 return {left,right,bottom,top};
}
async function checkSirenaMarbleLoopFraming(scene,width,height,signal){
 const normalized=normalizeSirenaThreeScene(scene),spec=normalized.objects.find(o=>o.type==="marbleLoop");if(!spec)return [];
 const THREE=await loadSirenaThree();signal?.throwIfAborted();
 const root=createSirenaMarbleLoop(THREE,spec),{layout}=root.userData.marbleLoop,camera=new THREE.PerspectiveCamera(39,width/height,.1,1000),report=[];
 try{for(const t of [0,.125,.25,.375,.5,.625,.75,.875,1]){signal?.throwIfAborted();updateSirenaMarbleLoop(THREE,root,t);applySirenaMarbleLoopCamera(THREE,camera,spec,layout,t);report.push({t,...measureSirenaMarbleLoopFrame(THREE,root,camera),laneGap:layout.laneGap,marbleGap:layout.marbleGap});}return report;}finally{disposeSirenaThreeTree(root);}
}
