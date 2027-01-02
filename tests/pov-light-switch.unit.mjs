import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {pathToFileURL} from 'node:url';
const cases=JSON.parse(fs.readFileSync('tests/fixtures/pov-light-switch.json','utf8')),ctx=vm.createContext({console});
for(const f of ['sirena-pov-corridor','sirena-pov-light-switch','sirena-three-scene-engine'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(fn,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(fn,ctx);};
test('explicit 3D normal light action only; malformed props, other stories, 2D, references stay separate',()=>{
 let o={style:"POV Story Shorts",duration:"5 секунд",idea:cases[0].idea};
 for(const c of cases){assert.equal(run('sirenaPovLightIntent(o).setting',{o:{...o,idea:c.idea}}),c.spec.setting);assert.equal(run('normalizeSirenaPovLight(s).type',{s:c.spec}),"povLightSwitch");}
 for(const idea of ["POV press a wall switch to turn on a lamp","2D POV: press a wall switch to turn on a lamp","3D POV: press a button to unlock a door","3D POV: press a button to launch a missile","3D POV: press a red emergency button","3D POV: press a switch then walk outside","3D POV: press a switch to turn on a lamp in a submarine","3D POV: walk down a corridor and open a door","3D POV: press a switch to turn on a lamp and then run","3D POV: нажимаю кнопку чтобы открыть замок","3D POV: подключаю выключатель к сети"])assert.equal(run('sirenaPovLightIntent(o)',{o:{...o,idea}}),null);
 for(const x of [{duration:"15 секунд"},{duration:"3 секунд"},{style:"2D Cartoon Animation"},{experimentalProvider:"kimi"},{references:["x"]},{sculptureTextOnly:false}])assert.equal(run('sirenaPovLightIntent(o)',{o:{...o,...x}}),null);
 const s=cases[0].spec;for(const bad of [{...s,script:"1"},{...s,setting:"submarine"},{...s,press:.9},{...s,lamp:"strobe"},{...s,palette:{...s.palette,wall:"#111111"}},{...s,action:"openDoor"}])assert.throws(()=>run('normalizeSirenaPovLight(s)',{s:bad}),/SIRENA_POV_LIGHT/);
});
test('actual Three.js perspective geometry 96 variants, finger contact, light causality, viewport, occlusion, deterministic seek',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);run('sirenaThreeModulePromise=Promise.resolve(THREE)');
 let count=0;for(const setting of ["home","office","gallery"])for(const lens of ["wide","normal"])for(const motion of ["steady","gentle"])for(const press of [.44,.62])for(const [w,h] of [[360,640],[640,360]])for(const duration of [4,8]){
  const s={...cases[count%2].spec,setting,lens,motion,press};
  const report=await run('checkSirenaPovLightFraming({duration,objects:[s]},w,h)',{s,duration,w,h});
  assert.ok(report.length>=41);assert.ok(report[0].light===0&&report[0].lamp.ok);assert.ok(report.at(-1).light>1.74&&report.at(-1).lamp.ok&&!report.at(-1).visible);
  assert.ok(report.every(a=>!(a.on>.001&&a.t<press+.035-1e-6)));assert.ok(report.filter(a=>a.pressed>.001).every(a=>a.contact&&Math.hypot(...a.finger.map((x,i)=>x-a.target[i]))<.013&&a.tip.ok&&a.button.ok));
  assert.ok(report.some(a=>a.pressed>.99&&a.contact));count++;
 }
 assert.equal(count,96);
 const s=cases[0].spec;
 const r=run(`(()=>{const root=createSirenaPovLight(THREE,s),camera=createSirenaPovLightCamera(THREE,s,360,640),a=root.userData.povSwitch;let meshes=0,triangles=0,valid=true;root.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);valid&&=[...o.geometry.attributes.position.array].every(Number.isFinite);}});const f=t=>{const q=updateSirenaPovLight(THREE,root,camera,s,t,5);return JSON.stringify([q.target.toArray(),q.finger.toArray(),q.light,q.glow,q.buttonZ,camera.position.toArray()]);};const before=f(s.press+.035);f(1);f(0);const stable=f(s.press+.035)===before;disposeSirenaPovCorridor(root);return {valid,stable,meshes,triangles};})()`,{s});assert.ok(r.valid&&r.stable&&r.meshes<100&&r.triangles<40000,JSON.stringify(r));
 const ctrl=new AbortController();ctrl.abort();await assert.rejects(run('checkSirenaPovLightFraming({duration:5,objects:[s]},360,640,signal)',{s,signal:ctrl.signal}),{name:'AbortError'});
});
