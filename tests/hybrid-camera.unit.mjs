import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL} from 'node:url';
// Geometry-only test: fake canvas object is never painted, real pinned Three
// plane, texture, rotations and projected points. Browser tests do real pixels.
const ctx=vm.createContext({console,document:{createElement:()=>({width:0,height:0})}});
vm.runInContext(fs.readFileSync('js/sirena-three-scene-engine.js','utf8'),ctx);
const run=(code,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(code,ctx);};
const s={type:"hybridActor",actorId:"wave",place:"street",motion:"wave",direction:"left",view:"wide",outfit:"hoodie",palette:["#986441","#20262a","#6e8da8","#353a45"],world:["#c2dae5","#9fa7a7","#bb876f"]};
test('wave uses closer expression shot; walk route, world and original camera unchanged',()=>{
 for(const view of ['full','wide'])for(const direction of ['left','right'])for(const place of ['park','street']){
  const v={...s,view,direction,place},distance=view==='wide'?8.7:6.9,sign=direction==='right'?1:-1,from=sign*(-.5)*3.15*.69,to=sign*.5*3.15*.69;
  const old={fromPosition:[from+.38,2.85,distance],toPosition:[to+.38,2.75,distance],fromTarget:[from,1.22,0],toTarget:[to,1.22,0],fov:43};
  assert.equal(run('JSON.stringify(sirenaHybridWorld({...s,motion:"walk"},360,640).camera)',{s:v}),JSON.stringify(old));
  assert.equal(run('JSON.stringify(sirenaHybridWorld(s,360,640).objects.slice(1))',{s:v}),run('JSON.stringify(sirenaHybridWorld({...s,motion:"walk"},360,640).objects.slice(1))',{s:v}));
 }
});
test('actual pinned Three.js: wave fills more height, entire alpha-card and shadow remain in frame',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);let cases=0;
 for(const view of ['full','wide'])for(const direction of ['left','right'])for(const place of ['park','street'])for(const outfit of ['hoodie','coat'])for(const [w,h] of [[360,640],[640,360],[540,540]]){
  const r=run(`(()=>{const c=sirenaHybridWorld(s,w,h).camera,root=createSirenaHybridActor(THREE,s),cam=new THREE.PerspectiveCamera(c.fov,w/h,.1,1000);let min=1,extent=0,maxGround=0;
  try{for(let i=0;i<=100;i++){const t=i/100;applySirenaThreeCamera(cam,c,t);updateSirenaHybridActor(root,s,t,5,cam,false);
   const pts=[];for(const x of [-.5,.5])for(const y of [-.5,.5])pts.push(new THREE.Vector3(x*SIRENA_HYBRID_WIDTH,y*SIRENA_HYBRID_HEIGHT,0).applyMatrix4(root.userData.hybrid.card.matrixWorld).project(cam));
   if(pts.some(v=>!Number.isFinite(v.x+v.y+v.z)||v.z<0||v.z>1))throw Error("outside clipping planes");
   const X=pts.map(v=>v.x),Y=pts.map(v=>v.y);min=Math.min(min,(Math.max(...Y)-Math.min(...Y))/2);
   extent=Math.max(extent,...X.map(Math.abs),...Y.map(Math.abs));maxGround=Math.max(maxGround,Math.abs(root.position.y));
   const bound=measureSirenaProjectedActor(THREE,root,cam);if(bound.behind)throw Error("shadow behind camera");
   extent=Math.max(extent,Math.abs(bound.left),Math.abs(bound.right),Math.abs(bound.top),Math.abs(bound.bottom));
  }return {min,extent,maxGround};}finally{disposeSirenaThreeTree(root);}})()`,{s:{...s,view,direction,place,outfit},w,h});
  assert.ok(r.min>=(view==='wide'?.46:.50)&&r.extent<.94&&r.maxGround===0,JSON.stringify({view,direction,place,outfit,w,h,r}));cases++;
 }
 assert.equal(cases,48);
});
test('wave joint lengths stay fixed, palm sweeps outside the facial silhouette and stays inside the texture',()=>{
 for(const duration of [3,4,5]){
  let min=Infinity,max=-Infinity;
  for(let i=0;i<=200;i++){
   const t=i/200,p=JSON.parse(run('JSON.stringify(sirenaHybridWavePose(t,duration))',{t,duration}));
   assert.ok(Math.abs(Math.hypot(p.elbow[0]-278,p.elbow[1]-254)-67)<1e-8);
   assert.ok(Math.abs(Math.hypot(p.hand[0]-p.elbow[0],p.hand[1]-p.elbow[1])-53)<1e-8);
   assert.ok(p.hand[0]>0&&p.hand[0]+30<512&&p.hand[1]-45>0&&p.hand[1]+25<640);
   if(p.raise===1){assert.ok(p.hand[0]-20>342);min=Math.min(min,p.hand[0]);max=Math.max(max,p.hand[0]);}
  }
  assert.ok(max-min>15);
 }
});
