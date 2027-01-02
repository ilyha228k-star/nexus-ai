import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';
import {pathToFileURL} from 'node:url';
const cases=JSON.parse(fs.readFileSync('tests/fixtures/actor-handoff.json','utf8'));
const ctx=vm.createContext({console});
for(const f of ['sirena-actor-handoff','sirena-three-scene-engine'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(fn,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(fn,ctx);};
test('positive exact grammar, bounded descriptor and no diversion of other jobs',()=>{
 for(const c of cases){const opts={...c,duration:'5 секунд'};assert.equal(run('sirenaHandoffIntent(o).prop',{o:opts}),c.spec.prop);assert.equal(run('normalizeSirenaHandoff(s).look',{s:c.spec}),c.spec.look);}
 const opts={...cases[0],duration:'5 секунд'};
 for(const idea of ['two players pass a gun','two players pass a ball to each other','two players pass a red ball','two players pass a ball and run','a dog passes a book','two players pass a book in Paris','two players pass a book then jump','two 2D players pass a ball','two players exchange a book','три игрока передают мяч'])assert.equal(run('sirenaHandoffIntent(o)',{o:{...opts,idea}}),null);
 for(const x of [{duration:'15 секунд'},{style:'2D Cartoon Animation'},{experimentalProvider:'kimi'},{references:['x']},{sculptureTextOnly:false}])assert.equal(run('sirenaHandoffIntent(o)',{o:{...opts,...x}}),null);
 const spec=cases[0].spec;
 for(const v of [{...spec,script:'1'},{...spec,giver:'wrong'},{...spec,actors:[spec.actors[0],spec.actors[0]]},{...spec,prop:'gun'},{...spec,exchange:.9},{...spec,stage:[spec.color,spec.color]},{...spec,color:'url(https://example.com)'},{...spec,actors:[spec.actors[0]]}])assert.throws(()=>run('normalizeSirenaHandoff(s)',{s:v}),/SIRENA_HANDOFF/);
});
test('real pinned Three.js geometry matrix, deterministic seek, support, grip and frame gates',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);run('sirenaThreeModulePromise=Promise.resolve(THREE)');
 let count=0;for(const c of cases)for(const prop of ['book','parcel','ball'])for(const side of ['left','right'])for(const exchange of [.44,.62])for(const view of ['full','wide'])for(const [w,h] of [[360,640],[640,360]]){
  const s={...c.spec,prop,side,exchange,view};
  const report=await run('checkSirenaHandoffFraming({duration:5,...sirenaHandoffWorld(normalizeSirenaHandoff(s),w,h)},w,h)',{s,w,h});
  assert.ok(report.length>=25);assert.ok(report.every(a=>a.contact<.015));
  assert.equal(report[0].shot,"full");assert.equal(report.at(-1).shot,"full");
  const exchangeFrame=report.find(a=>Math.abs(a.t-exchange)<1e-7);assert.equal(exchangeFrame.shot,"medium");
  assert.ok(exchangeFrame.heads.every(b=>b.left>=-.97&&b.right<=.97&&b.top<=.94&&b.bottom>=-.96));
  assert.ok(exchangeFrame.hands.every(b=>b.left>=-.97&&b.right<=.97&&b.top<=.94&&b.bottom>=-.96));
  assert.ok((exchangeFrame.propBounds.top-exchangeFrame.propBounds.bottom)>(report[0].propBounds.top-report[0].propBounds.bottom));

  assert.equal(report[0].owner,s.giver);assert.notEqual(report.at(-1).owner,s.giver);count++;
 }
 assert.equal(count,96);
 const controller=new AbortController();controller.abort();
 await assert.rejects(run('checkSirenaHandoffFraming({duration:5,...sirenaHandoffWorld(normalizeSirenaHandoff(s),360,640)},360,640,signal)',{s:cases[0].spec,signal:controller.signal}),{name:"AbortError"});
 const s=cases[0].spec;assert.equal(run(`(()=>{const g=sirenaHandoffCreate(THREE,s);try{const f=t=>JSON.stringify(sirenaHandoffUpdate(THREE,g,s,t,5));const a=f(.44);f(.9);f(0);return f(.44)===a;}finally{disposeSirenaThreeTree(g);}})()`,{s}),true);
});

test('authored material resources are bounded, disposed, and deterministic camera seek',{skip:!process.env.SIRENA_TEST_THREE_DIR},async()=>{
 ctx.THREE=await import(pathToFileURL(path.join(process.env.SIRENA_TEST_THREE_DIR,'three.module.js')).href);
 for(const c of cases)for(const place of ["office","park","studio"]){
  const r=run(`(()=>{const g=sirenaHandoffCreate(THREE,s),textures=new Set();let meshes=0,triangles=0,disposed=0;g.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;}if(o.userData.handoffOwnedTexture){const x=o.userData.handoffOwnedTexture;if(!textures.has(x)){textures.add(x);x.addEventListener("dispose",()=>disposed++);}}});const base=sirenaHandoffWorld(s,360,640).camera,cam=new THREE.PerspectiveCamera(42,360/640,.1,1000),f=t=>{const shot=sirenaHandoffCamera(cam,s,base,t);return JSON.stringify([shot,cam.position.toArray(),cam.quaternion.toArray()]);};const before=f(s.exchange);f(.99);f(.01);const stable=f(s.exchange)===before;disposeSirenaThreeTree(g);return {meshes,triangles,textures:textures.size,disposed,stable};})()`,{s:{...c.spec,place}});
  assert.ok(r.stable);assert.ok(r.meshes<225&&r.triangles<120000,JSON.stringify(r));assert.ok(r.textures>=2&&r.textures<=3);assert.equal(r.disposed,r.textures);
 }
});
