import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL} from 'node:url';
const ctx=vm.createContext({console});vm.runInContext(fs.readFileSync('js/sirena-three-scene-engine.js','utf8'),ctx);
const run=(code,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(code,ctx);};
const spec={type:"toonBeat",actorId:"hero2",event:"hatFall",side:"right",view:"wide",appearance:{skin:"#a76f4b",shirt:"#537f9c",pants:"#343f58",hair:"#372923",accent:"#d1bc90",outfit:"casual"},propColor:"#bb503e",stage:["#d8c4d9","#ae9bb8"]};

test('falling-hat framing is distinct; bouncing-ball camera remains identical to original',()=>{
 for(const side of ['left','right'])for(const view of ['full','wide']){
  const sign=side==='left'?-1:1,dist=view==='wide'?9.6:9;
  const old={fromPosition:[sign*.9+sign*.35,2.7,dist],toPosition:[sign*.25-sign*.28,2.6,dist*.95],fromTarget:[sign*.9,1.64,0],toTarget:[sign*.25,1.57,0],fov:44};
  const ball=run('JSON.stringify(sirenaToonWorld(s,360,640).camera)',{s:{...spec,event:'ballBounce',side,view}});
  assert.equal(ball,JSON.stringify(old));
  const hat=JSON.parse(run('JSON.stringify(sirenaToonWorld(s,360,640).camera)',{s:{...spec,side,view}}));
  assert.ok(hat.fromPosition[2]<7&&hat.fromPosition[2]>6&&hat.toPosition[2]<hat.fromPosition[2]);
 }
});

test('pinned Three.js: full vertical action, floor/contact and reaction fill at all sampled frames',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);
 let cases=0;
 for(const side of ['left','right'])for(const view of ['full','wide'])for(const outfit of ['hoodie','workwear','casual'])for(const [w,h] of [[360,640],[640,360],[540,540]])for(const duration of [3,5]){
  const s={...spec,side,view,appearance:{...spec.appearance,outfit}};
  const r=run(`(()=>{const c=sirenaToonWorld(s,w,h).camera,root=createSirenaToonBeat(THREE,s),d=root.userData.toon,cam=new THREE.PerspectiveCamera(c.fov,w/h,.1,1000);let min=1,maxExtent=0,maxContact=0,maxFloorGap=0;
  try{for(let i=0;i<=100;i++){const t=i/100;applySirenaThreeCamera(cam,c,t);updateSirenaToonBeat(THREE,root,s,t,duration);
   const b=measureSirenaProjectedActor(THREE,root,cam),a=measureSirenaProjectedActor(THREE,d.actor,cam);
   if(b.behind)throw Error("clipped subject");min=Math.min(min,(a.top-a.bottom)/2);maxExtent=Math.max(maxExtent,Math.abs(b.left),Math.abs(b.right),Math.abs(b.top),Math.abs(b.bottom));
   if(t>=.53){const target=d.actor.userData.actor.head.localToWorld(new THREE.Vector3(0,.575,0));maxContact=Math.max(maxContact,target.distanceTo(d.prop.position));}
   for(const l of d.actor.userData.actor.legs)maxFloorGap=Math.max(maxFloorGap,Math.abs(new THREE.Box3().setFromObject(l.ankle,true).min.y));
  }return {min,maxExtent,maxContact,maxFloorGap};}finally{disposeSirenaThreeTree(root);}})()`,{s,w,h,duration});
  assert.ok(r.min>=(view==='wide'?.48:.50)&&r.maxExtent<.95&&r.maxContact<1e-8&&r.maxFloorGap<.05,JSON.stringify({side,view,outfit,w,h,duration,r}));cases++;
 }
 assert.equal(cases,72);
});
