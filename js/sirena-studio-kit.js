"use strict";
const createSirenaStudioKit = (()=>{
// Original reusable bounded pure Three.js environment and geometry helper.
// Safe for trusted app renderer; only allowlisted declarative preset and finite numeric parameters.
const clamp=(v,d,a,b)=>{const n=Number(v??d);if(!Number.isFinite(n))throw Error('non-finite studio parameter');return Math.max(a,Math.min(b,n))};
const SPEC={
 product:{ambient:'#d6e5ec',ground:'#594536',key:'#fff1db',fill:'#a9d6ec',rim:'#ffc692',keyI:2.4,fillI:.75,rimI:1.2,envI:.95,background:'#101820'},
 explainer:{ambient:'#f0f3f5',ground:'#8c95a1',key:'#fff8ee',fill:'#d5e7f5',rim:'#e9efff',keyI:2.05,fillI:.65,rimI:.82,envI:.82,background:'#d6dee3'}
};
function createSirenaStudioKit(THREE,renderer,scene,opts={}){
 if(!THREE?.PMREMGenerator||!renderer?.render||!scene?.isScene)throw Error('studio kit requires initialized Three.js renderer/Scene');
 const preset=opts.preset??'product';if(!Object.hasOwn(SPEC,preset))throw Error('unsupported studio preset');
 const quality=opts.quality??'draft';if(!['draft','high'].includes(quality))throw Error('unsupported studio quality');
 const S=SPEC[preset],hi=quality==='high',R=clamp(opts.radius,4.5,2,14),center=opts.center??[0,0,0];
 if(!Array.isArray(center)||center.length!==3||center.some(x=>!Number.isFinite(x)||Math.abs(x)>100))throw Error('invalid studio center');
 const ownedGeometry=new Set(),ownedMaterial=new Set(),lightGroup=new THREE.Group();lightGroup.name='SirenaStudioLighting';
 const prev={environment:scene.environment,intensity:scene.environmentIntensity};let target=null,disposed=false,envError=null;
 const env=new THREE.Scene();env.background=new THREE.Color(preset==='product'?.075:.22,preset==='product'?.084:.23,preset==='product'?.11:.26);
 function panel(w,h,p,color,power){let g=new THREE.PlaneGeometry(w,h),m=new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(power),side:THREE.DoubleSide,toneMapped:false}),o=new THREE.Mesh(g,m);o.position.set(...p);o.lookAt(0,0,0);env.add(o)}
 if(preset==='product'){
  panel(7,3,[-5,5,5],'#fff3df',6.5);panel(3,7,[6,3,0],'#b6d9ed',4.2);panel(9,2,[0,6,-5],'#ffe1b7',5);panel(2,5,[-2,1,-6],'#ffad83',1.8);
 }else{panel(7,5,[-4,5,5],'#ffffff',4.4);panel(5,6,[5,3,2],'#dbeaff',3.5);panel(9,3,[0,6,-5],'#f6f4f0',3.8);panel(5,3,[0,-5,2],'#d1d8dc',.75)}
 let pmrem;
 try{pmrem=new THREE.PMREMGenerator(renderer);target=pmrem.fromScene(env,.045,.1,60,{size:hi?256:128});if(!target?.texture)throw Error('PMREM target unavailable');scene.environment=target.texture;scene.environmentIntensity=S.envI}catch(e){envError=String(e?.message||e);target?.dispose?.();target=null}
 finally{pmrem?.dispose?.();env.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})}
 const hemi=new THREE.HemisphereLight(S.ambient,S.ground,.65);lightGroup.add(hemi);
 const targetObj=new THREE.Object3D();targetObj.position.set(...center);lightGroup.add(targetObj);
 for(const [k,col,i,pos]of [['key',S.key,S.keyI,[-.9,1.5,1.1]],['fill',S.fill,S.fillI,[1.4,.7,.4]],['rim',S.rim,S.rimI,[.6,1.1,-1.1]]]){
  const l=new THREE.DirectionalLight(col,i);l.name=k;l.position.set(center[0]+pos[0]*R,center[1]+pos[1]*R,center[2]+pos[2]*R);l.target=targetObj;
  if(k==='key'&&opts.shadows!==false){l.castShadow=true;l.shadow.mapSize.set(hi?1024:512,hi?1024:512);Object.assign(l.shadow.camera,{left:-R,right:R,top:R,bottom:-R,near:.1,far:Math.max(12,R*5)});l.shadow.camera.updateProjectionMatrix();l.shadow.normalBias=.012;l.shadow.bias=-.00008}
  lightGroup.add(l);
 }
 scene.add(lightGroup);
 const trackG=g=>{ownedGeometry.add(g);return g},trackM=m=>{ownedMaterial.add(m);return m};
 const assertLive=()=>{if(disposed)throw Error('studio kit disposed')};
 // New original rounded box: analytic projection onto inflated inner cuboid, smooth normal, bounded dimensions.
 function roundedBox(w,h,d,r=.08,segments=5){
  assertLive();w=clamp(w,1,.08,25);h=clamp(h,1,.08,25);d=clamp(d,1,.08,25);r=clamp(r,.08,.001,Math.min(w,h,d)*.49);segments=Math.round(clamp(segments,5,3,12));
  const g=new THREE.BoxGeometry(w,h,d,segments,segments,segments),p=g.attributes.position,n=g.attributes.normal,half=[w/2-r,h/2-r,d/2-r];
  const q=new THREE.Vector3(),c=new THREE.Vector3(),normal=new THREE.Vector3();
  for(let i=0;i<p.count;i++){q.fromBufferAttribute(p,i);c.set(Math.max(-half[0],Math.min(half[0],q.x)),Math.max(-half[1],Math.min(half[1],q.y)),Math.max(-half[2],Math.min(half[2],q.z)));normal.copy(q).sub(c);if(normal.lengthSq()<1e-12)normal.set(0,1,0);else normal.normalize();q.copy(c).addScaledVector(normal,r);p.setXYZ(i,q.x,q.y,q.z);n.setXYZ(i,normal.x,normal.y,normal.z)}
  p.needsUpdate=n.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();return trackG(g)
 }
 function roundedCylinder(radius,height,bevel=.06,sides=48){
  assertLive();radius=clamp(radius,.6,.04,15);height=clamp(height,.4,.04,25);bevel=clamp(bevel,.06,.001,Math.min(radius*.48,height*.48));sides=Math.round(clamp(sides,48,16,96));const P=[new THREE.Vector2(0,-height/2),new THREE.Vector2(radius-bevel,-height/2)];
  for(let i=1;i<=5;i++){const a=-Math.PI/2+Math.PI/2*i/5;P.push(new THREE.Vector2(radius-bevel+bevel*Math.cos(a),-height/2+bevel+bevel*Math.sin(a)))}
  P.push(new THREE.Vector2(radius,height/2-bevel));
  for(let i=1;i<=5;i++){const a=Math.PI/2*i/5;P.push(new THREE.Vector2(radius-bevel+bevel*Math.cos(a),height/2-bevel+bevel*Math.sin(a)))}
  P.push(new THREE.Vector2(0,height/2));return trackG(new THREE.LatheGeometry(P,sides))
 }
 function material(kind,color){
  assertLive();const K={ceramic:{color:'#ece6d9',metalness:.02,roughness:.28,clearcoat:.85,clearcoatRoughness:.20},metal:{color:'#d6a36b',metalness:1,roughness:.23,clearcoat:.15},enamel:{color:'#286773',metalness:.15,roughness:.27,clearcoat:.9,clearcoatRoughness:.19},rubber:{color:'#222e34',metalness:0,roughness:.83},matte:{color:'#8ba0a7',metalness:0,roughness:.70}};
  if(!Object.hasOwn(K,kind))throw Error('unsupported studio material');if(color!==undefined&&(!/^#[0-9a-fA-F]{6}$/.test(color)))throw Error('invalid studio color');
  return trackM(new THREE.MeshPhysicalMaterial({...K[kind],...(color?{color}:{}),envMapIntensity:1}))
 }
 function dispose(){if(disposed)return;disposed=true;lightGroup.removeFromParent();for(const l of lightGroup.children)if(l.shadow)l.shadow.dispose?.();for(const g of ownedGeometry)g.dispose();for(const m of ownedMaterial)m.dispose();ownedGeometry.clear();ownedMaterial.clear();
  if(target&&scene.environment===target.texture){scene.environment=prev.environment;scene.environmentIntensity=prev.intensity}target?.dispose();target=null
 }
 return Object.freeze({environmentReady:!!target,environmentError:envError,background:S.background,roundedBox,roundedCylinder,material,lightGroup,dispose})
}

return createSirenaStudioKit;
})();
