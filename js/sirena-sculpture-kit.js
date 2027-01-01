"use strict";

/* Original, bounded authored geometry family for abstract satisfying 3D scenes.
 * The model chooses construction, proportions, materials, timing and camera.
 * No user/model JavaScript, GLSL, external URI, or raw meshes. */
const SIRENA_SCULPTURE_DEFAULTS=Object.freeze({
  palette:Object.freeze(["#eae3d6","#276473","#c79461"]),
  materials:Object.freeze(["ceramic","enamel","metal"])
});
function normalizeSirenaSculpture(item){
  const keys=["type","form","count","lobes","width","wave","twist","palette","materials","trim","core","pedestal","motion","cycles","phase","view"];
  if(!item||item.type!=="sculpture"||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!keys.includes(k)))throw Error("Недопустимые поля sculpture.");
  const enumValue=(v,d,a,label)=>{v=v??d;if(!a.includes(v))throw Error("Неизвестный "+label+".");return v;};
  const finite=(v,d,lo,hi,label,integer=false)=>{v=v??d;if(typeof v!=="number"||!Number.isFinite(v)||v<lo||v>hi||(integer&&!Number.isInteger(v)))throw Error("Некорректный "+label+".");return v;};
  const form=enumValue(item.form,"orbit",["orbit","stack","helix"],"sculpture.form");
  const arr=(v,d,ok,label)=>{v=v??d;if(!Array.isArray(v)||v.length<1||v.length>4||!v.every(ok))throw Error("Некорректный "+label+".");return v.slice();};
  const palette=arr(item.palette,SIRENA_SCULPTURE_DEFAULTS.palette,v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v),"sculpture.palette").map(v=>v.toLowerCase());
  const materials=arr(item.materials,SIRENA_SCULPTURE_DEFAULTS.materials,v=>["ceramic","enamel","metal","matte"].includes(v),"sculpture.materials");
  const core=enumValue(item.core,form==="orbit"?"pearl":"none",["pearl","none"],"sculpture.core");
  if(form!=="orbit"&&core!=="none")throw Error("Центр pearl допустим только для orbit.");
  if(item.trim!==undefined&&typeof item.trim!=="boolean")throw Error("sculpture.trim должен быть boolean.");
  return {type:"sculpture",form,count:finite(item.count,3,2,4,"sculpture.count",true),lobes:finite(item.lobes,3,2,5,"sculpture.lobes",true),
    width:finite(item.width,.72,.25,1,"sculpture.width"),wave:finite(item.wave,.55,0,1,"sculpture.wave"),twist:finite(item.twist,.60,0,1,"sculpture.twist"),
    palette,materials,trim:item.trim??true,core,pedestal:enumValue(item.pedestal,"disc",["disc","none"],"sculpture.pedestal"),
    motion:enumValue(item.motion,"counter",["counter","spin","pulse"],"sculpture.motion"),
    cycles:finite(item.cycles,1,1,2,"sculpture.cycles",true),phase:finite(item.phase,0,0,1,"sculpture.phase"),
    view:enumValue(item.view,"threeQuarter",["threeQuarter","front","top"],"sculpture.view")};
}
// Envelope and conservative clearance for every allowed parameter, not only current examples.
// All component rotations are about y, so radial/vertical bounds stay valid.
function sirenaSculptureLayout(spec){
  const items=[],base=spec.pedestal==="disc"?.32:0,bob=.006,thick=.040,trim=spec.trim?.012:0,margin=thick+trim;
  let top=0,min=Infinity,maxR=0,gaps=[];
  for(let i=0;i<spec.count;i++){
    let r,w,amp,y,h=0,turns=1;
    if(spec.form==="orbit"){
      r=.94+i*.72;w=.14+.095*spec.width;amp=.12+.24*spec.wave+.035*i;y=0;
    }else if(spec.form==="stack"){
      r=1.20+.22*Math.sin(Math.PI*(i+1)/(spec.count+1));w=.14+.095*spec.width;amp=.045+.11*spec.wave;
      y=base+.12+amp+w+margin+i*(.10+2*(amp+margin+w));
    }else{
      r=.72+i*.64;w=.095+.080*spec.width;amp=0;h=2.35+.12*spec.count;turns=1+.25*(spec.lobes-2);y=base+.25+h/2;
    }
    items.push({r,w,amp,y,h,turns,phase:2*Math.PI*(spec.phase+i/spec.count)});
  }
  if(spec.form==="orbit"){
    const max=items.at(-1).amp+margin+items.at(-1).w;
    const center=base+max+.38;
    items.forEach(a=>a.y=center);
    if(spec.core==="pearl"&&items[0].r-items[0].w-margin-.50-bob<=0)throw Error("Недостаточное место для центра.");
  }
  for(let i=0;i<items.length;i++){
    const a=items[i],extra=a.w+margin;
    // Cross-section is contained in ball of radius w+thickness+trim. This
    // gives exact conservative XZ shell and Y-slab independent of twist.
    a.rMin=a.r-extra;a.rMax=a.r+extra;
    a.yMin=a.y-a.amp-a.h/2-extra-bob;
    a.yMax=a.y+a.amp+a.h/2+extra+bob;
    min=Math.min(min,a.yMin);top=Math.max(top,a.yMax);maxR=Math.max(maxR,a.rMax);
    if(i){const prev=items[i-1];let gap=spec.form==="stack"?a.yMin-prev.yMax:a.rMin-prev.rMax;gaps.push(gap);if(gap<.018)throw Error("Ленты пересекаются: измени ширину или форму.");}
  }
  if(spec.pedestal==="disc"&&min<base)throw Error("Скульптура пересекает основание.");
  if(spec.pedestal==="none"&&min<0)throw Error("Скульптура пересекает пол.");
  const pedestalRadius=spec.pedestal==="disc"?Math.min(1.65,Math.max(.85,maxR*.60)):0;
  return {items,base,top,maxR:Math.max(maxR,pedestalRadius),min,gaps,pedestalRadius,bob,thick,trim};
}
function createSirenaSculpture(THREE,input){
  const spec=normalizeSirenaSculpture(input),layout=sirenaSculptureLayout(spec),root=new THREE.Group();root.name="Sculpture_"+spec.form;
  const mats=new Map(),parts=[];
  const material=(kind,color)=>{
    const key=kind+color;if(mats.has(key))return mats.get(key);
    const value={ceramic:{roughness:.24,metalness:.02,clearcoat:.85,clearcoatRoughness:.20},metal:{roughness:.22,metalness:1,clearcoat:.15},enamel:{roughness:.25,metalness:.12,clearcoat:.85,clearcoatRoughness:.18},matte:{roughness:.68,metalness:0}}[kind];
    const m=new THREE.MeshPhysicalMaterial({color,...value});mats.set(key,m);return m;
  };
  const add=(parent,g,m)=>{const o=new THREE.Mesh(g,m);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;};
  const colorAt=i=>spec.palette[i%spec.palette.length],kindAt=i=>spec.materials[i%spec.materials.length];
  const makePath=(d)=>{
    const p=t=>{const a=(spec.form==="helix"?d.turns:1)*Math.PI*2*t+d.phase;return new THREE.Vector3(d.r*Math.cos(a),spec.form==="helix"?d.h*(t-.5):d.amp*Math.sin(spec.lobes*a+d.phase),d.r*Math.sin(a));};
    return t=>{
      const a=(spec.form==="helix"?d.turns:1)*Math.PI*2*t+d.phase,origin=p(t);
      const tangent=p(t+.0005).sub(p(t-.0005)).normalize(),radial=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
      const n=radial.clone().addScaledVector(tangent,-radial.dot(tangent)).normalize(),b=tangent.clone().cross(n).normalize();
      const tw=spec.twist*.7*Math.sin(spec.lobes*a+d.phase);
      return {origin,A:n.clone().multiplyScalar(Math.cos(tw)).addScaledVector(b,Math.sin(tw)),C:b.clone().multiplyScalar(Math.cos(tw)).addScaledVector(n,-Math.sin(tw))};
    };
  };
  function surface(path,d,closed){
    const N=112,M=12,verts=[],norm=[],uv=[],ix=[];
    for(let i=0;i<=N;i++){
      const t=i/N,{origin,A,C}=path(t);
      for(let j=0;j<=M;j++){const a=Math.PI*2*j/M,c=Math.cos(a),s=Math.sin(a),p=origin.clone().addScaledVector(A,d.w*c).addScaledVector(C,layout.thick*s),n=A.clone().multiplyScalar(c/d.w).addScaledVector(C,s/layout.thick).normalize();verts.push(p.x,p.y,p.z);norm.push(n.x,n.y,n.z);uv.push(t,j/M);}
    }
    for(let i=0;i<N;i++)for(let j=0;j<M;j++){const a=i*(M+1)+j,b=a+M+1;ix.push(a,a+1,b,a+1,b+1,b);}
    if(!closed){ // deliberately capped finite ribbon ends
      for(const end of [0,N]){const {origin}=path(end/N),id=verts.length/3,sgn=end===0?-1:1;const t=path(end/N+sgn*.0005).origin.sub(origin).normalize();verts.push(...origin.toArray());norm.push(...t.toArray());uv.push(.5,.5);
        for(let j=0;j<M;j++){const a=end*(M+1)+j,b=a+1;if(end===0)ix.push(id,b,a);else ix.push(id,a,b);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(norm,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeBoundingSphere();return g;
  }
  for(let i=0;i<layout.items.length;i++){
    const d=layout.items[i],g=new THREE.Group();g.position.y=d.y;root.add(g);
    const path=makePath(d),closed=spec.form!=="helix";
    add(g,surface(path,d,closed),material(kindAt(i),colorAt(i)));
    if(spec.trim)for(const side of [-1,1]){
      const pts=[];for(let j=0;j<(closed?112:113);j++){const {origin,A}=path(j/112);pts.push(origin.addScaledVector(A,d.w*side));}
      const curve=new THREE.CatmullRomCurve3(pts,closed,"centripetal");
      add(g,new THREE.TubeGeometry(curve,112,.012,6,closed),material("metal",colorAt(spec.palette.length-1)));
    }
    parts.push(g);
  }
  if(spec.core==="pearl"){
    const core=add(root,new THREE.SphereGeometry(.48,32,20),material("ceramic",colorAt(0)));core.position.y=layout.items[0].y;
  }
  if(spec.pedestal==="disc"){
    const R=layout.pedestalRadius,pts=[[0,0],[R-.05,0],[R,.04],[R,.16],[R-.04,.20],[R-.04,.28],[R-.08,.32],[0,.32]].map(a=>new THREE.Vector2(...a));
    add(root,new THREE.LatheGeometry(pts,56),material("matte","#26343c"));
    const ring=add(root,new THREE.TorusGeometry(R-.03,.012,6,56),material("metal",colorAt(spec.palette.length-1)));ring.rotation.x=Math.PI/2;ring.position.y=.19;
  }
  root.userData.sculpture={spec,layout,parts};return root;
}
function updateSirenaSculpture(root,input,t){
  const {spec,layout,parts}=root.userData.sculpture;
  const u=((t%1)+1)%1,a=2*Math.PI*(u*spec.cycles+spec.phase);
  parts.forEach((g,i)=>{
    const dir=spec.motion==="counter"?(i%2===0?1:-1):1;
    const spin=spec.motion==="pulse"?Math.sin(a+i*.8)*.72:a*dir;
    g.rotation.set(0,spin+(i*.33)+spec.phase*2*Math.PI,0);
    g.position.y=layout.items[i].y+layout.bob*Math.sin(a*(i+1)+i);
  });
  root.updateMatrixWorld(true);
}
function applySirenaSculptureCamera(THREE,camera,input,layout,t){
  const spec=input,u=((t%1)+1)%1,a=2*Math.PI*u;
  camera.fov=40;camera.updateProjectionMatrix();
  const center=new THREE.Vector3(0,layout.top*.50,0),R=layout.maxR,H=layout.top*.5;
  const elev={front:.18,threeQuarter:.52,top:.85}[spec.view],yaw=.64+.13*Math.sin(a);
  // Fit the actual finite bounding cylinder instead of an excessively loose
  // sphere: horizontal maximum of x/(distance-depth) is analytic on a circle,
  // vertical maximum is bounded exactly by its four Y/depth rectangle corners.
  const tv=Math.tan(camera.fov*Math.PI/360)*.90,th=tv*camera.aspect,ce=Math.cos(elev),se=Math.sin(elev);
  const horizontal=H*se+Math.hypot(R*ce,R/th);
  let vertical=0;for(const dy of [-H,H])for(const d of [-R,R])vertical=Math.max(vertical,d*ce+dy*se+Math.abs(dy*ce-d*se)/tv);
  const distance=Math.max(horizontal,vertical)+.05;
  camera.position.copy(center).add(new THREE.Vector3(Math.sin(yaw)*Math.cos(elev),Math.sin(elev),Math.cos(yaw)*Math.cos(elev)).multiplyScalar(distance));
  camera.lookAt(center);camera.updateMatrixWorld(true);
}
async function checkSirenaSculptureFraming(scene,width,height,signal){
  const spec=normalizeSirenaThreeScene(scene),item=spec.objects.find(o=>o.type==="sculpture");if(!item)return [];
  const THREE=await loadSirenaThree();signal?.throwIfAborted();const g=createSirenaSculpture(THREE,item),layout=g.userData.sculpture.layout,camera=new THREE.PerspectiveCamera(spec.camera?.fov||40,width/height,.1,1000),report=[];
  try{
    for(const t of [0,.125,.25,.375,.5,.625,.75,.875,.999]){signal?.throwIfAborted();updateSirenaSculpture(g,item,t);if(spec.camera)applySirenaThreeCamera(camera,spec.camera,t);else applySirenaSculptureCamera(THREE,camera,item,layout,t);
      const v=new THREE.Vector3(),view=new THREE.Vector3();let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity,behind=false;
      g.traverse(o=>{if(!o.geometry)return;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);if(view.copy(v).applyMatrix4(camera.matrixWorldInverse).z>=-camera.near){behind=true;continue;}v.project(camera);left=Math.min(left,v.x);right=Math.max(right,v.x);bottom=Math.min(bottom,v.y);top=Math.max(top,v.y);}});
      if(behind||left<-.98||right>.98||bottom<-.98||top>.98||Math.max(right-left,top-bottom)<.36)throw Error("Скульптура выходит за кадр или слишком мала: измени камеру.");
      report.push({t,left,right,bottom,top,gaps:layout.gaps});
    }return report;
  }finally{disposeSirenaThreeTree(g);}
}
