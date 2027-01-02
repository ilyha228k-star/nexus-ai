import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const ctx=vm.createContext({console});for(const f of ['sirena-video-rig','sirena-video-2d-layers','sirena-stick-style','sirena-stick-progress'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const cases=JSON.parse(fs.readFileSync('tests/fixtures/stick-progress.json','utf8')),run=(code,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(code,ctx);};
test('only literal original two-block comparison uses compact contract',()=>{
 for(const c of cases)assert.equal(run('sirenaStickProgressIntent(o,5).task',{o:c}),'stackTwoBlocks');
 const o=cases[0],s=o.spec,p=run('sirenaStickProgressIntent(o,5)',{o});
 for(const x of [{idea:o.idea+' Add text'},{idea:'A stick figure builds a tower'},{idea:'Two stick figures try to build a tower; one hesitates while the other stacks three blocks.'},{style:'2D Cartoon Animation'},{duration:'15 секунд'},{experimentalProvider:'kimi'},{references:['x']},{sculptureTextOnly:false}])assert.equal(run('sirenaStickProgressIntent(o,5)',{o:{...o,...x}}),null);
 assert.equal(run('sirenaStickProgressIntent(o,5,{attachmentData:[{}]})',{o}),null);
 for(const bad of [{...s,task:'buildThreeBlocks'},{...s,script:'1'},{...s,palette:['#ffffff','#ffffff','#000000']},{...s,tempo:'random'},{...s,layout:'copy'}])assert.throws(()=>run('normalizeSirenaStickProgress(s,p)',{s:bad,p}),/SIRENA_STICK_PROGRESS/);
});
test('actual rig transforms: hand contact, grounded feet, support and no block intersection across aspects and timing',()=>{
 let count=0;
 for(const c of cases)for(const d of [5,8])for(const [w,h] of [[540,960],[720,720],[960,540],[1080,1920]])for(const tempo of ['balanced','steady']){
  const s={...c.spec,tempo},p={task:'stackTwoBlocks',duration:d};
  const q=run(`(()=>{const c=compileSirenaStickProgress(s,p,w,h);function walk(l){validateSirenaRigMotion(l);for(const k of l.layers||[])walk(k);}for(const l of c.layers)walk(l);const scene={duration:p.duration,layers:c.layers,captions:[]};validateSirenaStickProgressScene(scene,p,c.proof,w,h);return {same:JSON.stringify(c)===JSON.stringify(compileSirenaStickProgress(s,p,w,h)),panels:c.proof.panels.length,layerCount:c.layers.length};})()`,{s,p,w,h});
  assert.ok(q.same&&q.panels===2&&q.layerCount<80);count++;
 }
 assert.equal(count,32);
});
