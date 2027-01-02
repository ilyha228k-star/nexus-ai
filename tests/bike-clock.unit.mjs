import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const ctx=vm.createContext({console});for(const f of ['sirena-video-rig','sirena-procedural-kit'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(code,v={})=>{Object.assign(ctx,v);return vm.runInContext(code,ctx);};
const make=(preset='waterfront',a={},parallax=.64,duration=5)=>({version:1,duration,environment:{preset,palette:'dusk',groundY:.79,parallax},actors:[{id:'rider',family:'bicycle',rider:'pelican',motion:'ride',size:.76,x:.44,toX:.55,cadence:1.2,...a}]});
test('exact one ridden bike uses shared no-slip contact clock; stationary, other motion and multiple actors untouched',()=>{
 const good=run('resolveSirenaProceduralScene(JSON.parse(s),{width:540,height:960}).bikeClock',{s:JSON.stringify(make())});assert.ok(good.wheelSpeed>380&&good.groundSpeed>370&&Math.abs(good.actorDrift-11.88)<1e-6);
 const park=make('studio',{rider:'none',motion:'park',toX:.44});
 const bird={...make('forest'),actors:[{id:'duck',family:'bird',variant:'duck',motion:'walk',x:.44,toX:.55,size:.65}]};
 const multi={...make(),actors:[make().actors[0],{...make().actors[0],id:'other'}]};
 for(const spec of [park,bird,multi])assert.equal(run('resolveSirenaProceduralScene(JSON.parse(s),{width:540,height:960}).bikeClock',{s:JSON.stringify(spec)}),undefined);
 const extreme=make('street',{size:.25,x:.15,toX:.85,cadence:1.8},1,2);
 assert.throws(()=>run('resolveSirenaProceduralScene(JSON.parse(s),{width:1920,height:540})',{s:JSON.stringify(extreme)}),/SIRENA_KIT_BIKE_CLOCK/);
});
test('actual wheel, root, and contact tile tracks maintain the distance clock in 216 cases and both phase wraps',()=>{
 let count=0,maxError=0,maxGap=0;
 for(const preset of ['waterfront','street','forest','studio'])for(const [w,h] of [[540,960],[960,540],[540,540]])for(const parallax of [0,.64,1])for(const cadence of [.65,1.8])for(const rider of ['pelican','duck','human']){
  const s=make(preset,{rider,cadence,size:.68,x:.45,toX:.54},parallax);
  const r=run(`(()=>{const data=JSON.parse(s),scene=resolveSirenaProceduralScene(data,{width:w,height:h}),q=checkSirenaKitBikeClock(scene,w,h);function walk(l){validateSirenaRigMotion(l);for(const k of l.tracks||[])validateSirenaRigMotion(k);for(const k of l.layers||[])walk(k);}for(const l of scene.layers)walk(l);const rig=scene.layers.find(l=>l.rigId),wheel=rig.layers[0],pedal=rig.layers.at(-1),front=rig.layers[4],rear=rig.layers[1],clock=scene.bikeClock;let grip=0;
  for(let i=0;i<=100;i++){const t=i/100;for(const [leg,j] of [[front,0],[rear,1]]){const f=leg.tracks.find(k=>k.id==="foot"),p=pedal.tracks.find(k=>k.id==="pedal"+j),fp=sirenaRigPose(f,t,t*5,true),pp=sirenaRigPose(p,t,t*5,true);grip=Math.max(grip,Math.abs(f.pivot[0]+fp.x-p.pivot[0]-pp.x),Math.abs(f.pivot[1]+fp.y-p.pivot[1]-pp.y+8));}}
  return {...q,grip,same:JSON.stringify(scene)===JSON.stringify(resolveSirenaProceduralScene(data,{width:w,height:h})),tiles:scene.layers.filter(l=>l.bikeContactPlane).length,period:wheel.tracks[0].cycle,cadence:pedal.tracks[0].cycle};})()`,{s:JSON.stringify(s),w,h});
  assert.ok(r.same&&r.tiles===3&&r.grip<.002&&Math.abs(r.period*1.3-r.cadence)<1e-8,JSON.stringify(r));maxError=Math.max(maxError,r.maxError);maxGap=Math.max(maxGap,r.maxGap);count++;
 }
 assert.equal(count,216);assert.ok(maxError<.003&&maxGap<1e-6);console.log({maxError,maxGap});
});
test('finite low-speed tracking has no wrap, and tampered tile speed fails validation',()=>{
 const s=make('studio',{size:.25,x:.20,toX:.60,cadence:1.8},0,5);
 const r=run(`(()=>{const x=resolveSirenaProceduralScene(JSON.parse(s),{width:960,height:540}),q=checkSirenaKitBikeClock(x,960,540);const tile=x.layers.find(l=>l.bikeContactPlane);const cycle=tile.cycle||0;tile.toX+=.02;let rejected=false;try{checkSirenaKitBikeClock(x,960,540)}catch(e){rejected=e.message.includes("SIRENA_KIT_BIKE_CLOCK")}return {cycle,rejected,error:q.maxError,speed:x.bikeClock.groundSpeed};})()`,{s:JSON.stringify(s)});
 assert.equal(r.cycle,0);assert.ok(r.speed>=0&&r.rejected&&r.error<.003,JSON.stringify(r));
});
