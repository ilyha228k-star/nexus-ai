import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL} from 'node:url';
const cases=JSON.parse(fs.readFileSync('tests/fixtures/marble-loop.json','utf8')),ctx=vm.createContext({console});
for(const f of ['sirena-marble-loop','sirena-three-scene-engine'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(code,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(code,ctx);};
test('exact safe decorative loop grammar, explicit count and strict model descriptor',()=>{
 for(const c of cases){const i=run('sirenaMarbleLoopIntent(o,5)',{o:c});assert.equal(i.count,c.spec.count);assert.equal(run('normalizeSirenaMarbleLoop(s,i).count',{s:c.spec,i}),c.spec.count);}
 const o=cases[0],s=o.spec;
 for(const x of [{idea:'abstract spiral ribbon'},{idea:'Colorful marbles rolling on a spiral track'},{idea:o.idea+' with logo'},{idea:'Marbles on a track then launch into air'},{style:'3D Explainer'},{duration:'15 секунд'},{experimentalProvider:'kimi'},{references:['x']},{sculptureTextOnly:false}])assert.equal(run('sirenaMarbleLoopIntent(o,5)',{o:{...o,...x}}),null);
 assert.equal(run('sirenaMarbleLoopIntent(o,5,{attachmentData:[{}]})',{o}),null);assert.equal(run('sirenaMarbleLoopIntent(o,15)',{o}),null);
 const i=run('sirenaMarbleLoopIntent(o,5)',{o});
 for(const bad of [{...s,count:5},{...s,count:8},{...s,script:'1'},{...s,profile:'spiral'},{...s,palette:['#000000','#000000','#000000']},{...s,track:s.palette[0]},{...s,material:'glass'}])assert.throws(()=>run('normalizeSirenaMarbleLoop(s,i)',{s:bad,i}),/SIRENA_MARBLE_LOOP/);
 for(let count=3;count<=5;count++){const l=run('sirenaMarbleLoopLayout(s)',{s:{...s,count}});assert.ok(Math.abs(l.laneGap)<1e-7&&l.marbleGap>.08&&l.rimGap>.06);}
});
test('actual pinned Three.js geometry, no-slip derivative, closed orientation and camera seam',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);
 let count=0;
 for(const c of cases)for(const n of [3,5])for(const profile of ['smooth','fluted'])for(const tempo of ['even','pulse'])for(const view of ['threeQuarter','overhead'])for(const [w,h] of [[360,640],[640,360],[540,540]]){
  const s={...c.spec,count:n,profile,tempo,view};
  const r=run(`(()=>{const root=createSirenaMarbleLoop(THREE,s),{layout:l,balls}=root.userData.marbleLoop,cam=new THREE.PerspectiveCamera(39,w/h,.1,1000);let maxSlip=0,maxPenetration=0,triangles=0,textures=0,disposed=0;
  root.traverse(o=>{if(o.geometry)triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;if(o.userData.marbleOwnedTexture){textures++;o.userData.marbleOwnedTexture.addEventListener("dispose",()=>disposed++);}});
  const sample=t=>{updateSirenaMarbleLoop(THREE,root,t);applySirenaMarbleLoopCamera(THREE,cam,s,l,t);const b=measureSirenaMarbleLoopFrame(THREE,root,cam);return {positions:balls.map(o=>o.position.toArray()),q:balls.map(o=>o.quaternion.toArray()),camera:cam.position.toArray(),bounds:b};};
  try{
  const start=sample(0),end=sample(1),stable=JSON.stringify(start)===JSON.stringify(end),middle=sample(.41);sample(.81);sample(.02);const seek=JSON.stringify(middle)===JSON.stringify(sample(.41));
  for(const t of [.04,.18,.32,.46,.60,.74,.88,.99])for(let j=0;j<balls.length;j++){
   const eps=1e-5,a=sirenaMarbleLoopPose(THREE,s,l,t-eps,j),b=sirenaMarbleLoopPose(THREE,s,l,t+eps,j),p=sirenaMarbleLoopPose(THREE,s,l,t,j),vel=b.position.clone().sub(a.position).multiplyScalar(1/(2*eps)),dq=b.orientation.clone().multiply(a.orientation.clone().invert());if(dq.w<0)dq.set(-dq.x,-dq.y,-dq.z,-dq.w);
   const ang=2*Math.acos(Math.max(-1,Math.min(1,dq.w))),axis=new THREE.Vector3(dq.x,dq.y,dq.z).normalize(),omega=axis.multiplyScalar(ang/(2*eps)),slip=vel.clone().add(omega.cross(new THREE.Vector3(0,-l.r,0))).length();maxSlip=Math.max(maxSlip,slip/vel.length());
   maxPenetration=Math.max(maxPenetration,l.floor-(p.position.y-l.r));
  }
  for(const t of [.125,.25,.375,.5,.625,.75,.875])sample(t);
  disposeSirenaThreeTree(root);return {stable,seek,maxSlip,maxPenetration,triangles,textures,disposed};
  }catch(e){disposeSirenaThreeTree(root);throw e;}})()`,{s,w,h});
  assert.ok(r.stable&&r.seek,JSON.stringify(r));assert.ok(r.maxSlip<.0003&&r.maxPenetration<1e-8,JSON.stringify(r));assert.ok(r.triangles<40000&&r.textures===n&&r.disposed===n,JSON.stringify(r));count++;
 }
 assert.equal(count,96);
});
