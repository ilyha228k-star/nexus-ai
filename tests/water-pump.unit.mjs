import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL} from 'node:url';
const cases=JSON.parse(fs.readFileSync('tests/fixtures/water-pump.json','utf8')),ctx=vm.createContext({console});
for(const f of ['sirena-water-pump','sirena-mechanical-assembly','sirena-three-scene-engine'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(fn,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(fn,ctx);};
test('positive water-only intent and strict compact data, no diversions',()=>{
 let o={style:'3D Explainer',duration:'5 секунд',idea:cases[0].idea};
 for(const c of cases){assert.ok(run('sirenaWaterPumpIntent(o)',{o:{...o,idea:c.idea}}));assert.equal(run('normalizeSirenaWaterPump(s).family',{s:c.spec}),'waterPump');}
 for(const idea of ['Explain a pump','Show a high-pressure water pump','Show a fuel pump','A water pump for a gun','Hand pump for gasoline','Show how a hydraulic pump works','Hand-operated water pump fabrication','Hand water pump 12 bar','How does a water pump work in a car?','A water pump with motor','Water pump and gears','Ручной насос для бензина','Ручной насос для воды с чертежом','Водяной насос высокого давления'])assert.equal(run('sirenaWaterPumpIntent(o)',{o:{...o,idea}}),null);
 for(const x of [{duration:'30 секунд'},{duration:'3 секунд'},{style:'3D Render Animation'},{experimentalProvider:'kimi'},{references:['x']},{sculptureTextOnly:false}])assert.equal(run('sirenaWaterPumpIntent(o)',{o:{...o,...x}}),null);
 const s=cases[0].spec;for(const bad of [{...s,script:'alert(1)'},{...s,pressure:50},{...s,cycles:4},{...s,palette:['#fff000','#fff000','#333333']},{...s,first:'both'},{...s,view:'close'},{...s,labels:'ar'}])assert.throws(()=>run('normalizeSirenaWaterPump(s)',{s:bad}),/SIRENA_PUMP/);
 assert.equal(run('sirenaWaterPumpIntent(o).maxCycles',{o:{...o,duration:'8 секунд'}}),2);
});
test('ideal causal water displacement, alternating seated valves and deterministic cycle',()=>{
 for(const c of cases)for(const cycles of [1,2])for(const first of ['suction','discharge']){
  const s={...c.spec,cycles,first};let prev=null;
  for(let i=0;i<=240;i++){const t=i/240,q=run('sirenaWaterPumpState(s,t)',{s,t});
   assert.ok(q.waterHeight>.60&&q.waterHeight<1.80);assert.ok(q.inlet===0||q.outlet===0);
   if(q.stroke==='turn'){assert.equal(q.inlet,0);assert.equal(q.outlet,0);}
   if(q.stroke==='suction'){assert.ok(q.inlet>0);assert.equal(q.outlet,0);if(prev&&prev.stroke==='suction')assert.ok(q.waterHeight>prev.waterHeight);}
   if(q.stroke==='discharge'){assert.ok(q.outlet>0);assert.equal(q.inlet,0);if(prev&&prev.stroke==='discharge')assert.ok(q.waterHeight<prev.waterHeight);}
   prev=q;
  }
  const start=run('sirenaWaterPumpState(s,0)',{s}),end=run('sirenaWaterPumpState(s,1)',{s});assert.ok(Math.abs(start.waterHeight-end.waterHeight)<1e-9);assert.equal(start.stroke,'turn');assert.equal(end.stroke,'turn');
 }
});
test('actual pinned geometry, sector wall, chamber contact and camera safe area',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);run('sirenaThreeModulePromise=Promise.resolve(THREE)');
 let count=0;for(const c of cases)for(const first of ['suction','discharge'])for(const view of ['front','oblique'])for(const focus of ['whole','valves','piston'])for(const [w,h] of [[360,640],[640,360]])for(const cycles of [1,2]){
  const s={...c.spec,first,view,focus,cycles},duration=cycles===2?8:5;
  const report=await run('checkSirenaMechanismFraming({duration,objects:[s],camera:sirenaWaterPumpCamera(s,w,h),environment:{terrain:false,studio:true,studioPreset:"explainer"}},w,h)',{s,duration,w,h});
  assert.equal(report.length,25);assert.ok(report.some(a=>a.pumpState.stroke==='suction'));assert.ok(report.some(a=>a.pumpState.stroke==='discharge'));count++;
 }
 assert.equal(count,96);
 const g=run(`(()=>{const root=createSirenaMechanicalObject(THREE,s),a=root.userData.mechanism,wall=root.children.find(o=>o.name==="removed-front cylinder wall");wall.geometry.computeBoundingBox();const z=wall.geometry.boundingBox.max.z;let valid=true,triangles=0,meshes=0;root.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;valid&&=[...o.geometry.attributes.position.array].every(Number.isFinite);}});const sample=t=>{updateSirenaMechanism(root,s,t,5);const q=root.userData.pumpState,top=a.chamber.position.y+a.chamber.scale.y/2,rod=new THREE.Box3().setFromObject(a.piston.children.find(x=>x.name==="piston rod"),true),guide=new THREE.Box3().setFromObject(root.children.find(x=>x.name==="rod guide"),true),handle=new THREE.Box3().setFromObject(a.piston.children.find(x=>x.name==="manual T handle"),true);return {q,top,piston:a.piston.position.y,balls:a.valves.map(v=>v.ball.position.x-v.closedX),arrows:a.beads.map(b=>b.group.visible),rodPassesGuide:rod.min.y<guide.min.y&&rod.max.y>guide.max.y,handleClear:handle.min.y>guide.max.y,arrowsInPassage:a.beads.every(b=>b.group.children.every(o=>b.sign<0?o.position.x>=-1.77&&o.position.x<=-.62+1e-8:o.position.x>=.62&&o.position.x<=1.77+1e-8))};};const before=sample(.25),down=sample(.75),min=sample(0),max=sample(.5);const again=sample(.25);disposeSirenaThreeTree(root);return {valid,meshes,triangles,z,before,down,min,max,stable:JSON.stringify(before)===JSON.stringify(again)};})()`,{s:cases[0].spec});
 assert.ok(g.valid&&g.stable&&g.z<1e-7);assert.ok(g.meshes<60&&g.triangles<24000,JSON.stringify(g));assert.deepEqual(Array.from(g.before.arrows),[true,false]);assert.deepEqual(Array.from(g.down.arrows),[false,true]);assert.ok(g.before.balls[0]>0&&g.before.balls[1]===0&&g.down.balls[0]===0&&g.down.balls[1]>0);assert.ok(Math.abs(g.before.top-g.before.piston)<1e-9);assert.ok([g.before,g.down,g.min,g.max].every(a=>a.rodPassesGuide&&a.handleClear&&a.arrowsInPassage));
 const controller=new AbortController();controller.abort();await assert.rejects(run('checkSirenaMechanismFraming({duration:5,objects:[s],camera:sirenaWaterPumpCamera(s,360,640),environment:{terrain:false,studio:true,studioPreset:"explainer"}},360,640,signal)',{s:cases[0].spec,signal:controller.signal}),{name:'AbortError'});
});
