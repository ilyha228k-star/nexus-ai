import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const cases=JSON.parse(fs.readFileSync('tests/fixtures/interface-flow.json','utf8')),ctx=vm.createContext({console});
for(const f of ['sirena-video-rig','sirena-video-2d-layers','sirena-interface-flow'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(fn,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(fn,ctx);};
test('explicit five copy roles only; impossible reading time rejected before planning; no extra content',()=>{
 for(const c of cases){const opts={style:c.style,idea:c.idea,duration:'5 секунд'};const p=run('planSirenaInterfaceFlow(o,5)',{o:opts});assert.deepEqual(Array.from(p.copy),c.spec.copy);assert.ok(p.spare>=0);}
 const o={style:cases[0].style,idea:cases[0].idea,duration:'5 секунд'};
 for(const x of [{idea:'Select an app option then show result'},{idea:'Screen "One", tap "Next", screen "Two", tap "Done", result "Yes", show chart'},{idea:'Screen "A", tap "B", result "C"'},{style:'Logo Reveals'},{experimentalProvider:'kimi'},{references:['x']},{sculptureTextOnly:false}])assert.equal(run('planSirenaInterfaceFlow(o,5)',{o:{...o,...x}}),null);
 assert.equal(run('planSirenaInterfaceFlow(o,5,{attachmentData:[{}]})',{o}),null);assert.equal(run('planSirenaInterfaceFlow(o,15)',{o}),null);
 const long='Screen "This is an unusually lengthy initial heading", tap "Long first action", screen "This is an equally long second heading", tap "Second action", result "Another rather long message".';
 assert.throws(()=>run('planSirenaInterfaceFlow(o,5)',{o:{...o,idea:long}}),/не успевает читаться/);
 const repeated='Screen "Start", tap "Next", screen "Review", tap "Next", result "Done".';assert.deepEqual(Array.from(run('planSirenaInterfaceFlow(o,5).copy',{o:{...o,idea:repeated}})),['Start','Next','Review','Next','Done']);
 const c=cases[0],p=run('planSirenaInterfaceFlow(o,5)',{o}),s=c.spec;
 for(const bad of [{...s,copy:s.copy.slice().reverse()},{...s,copy:[...s.copy.slice(0,4),'Выполнено']},{...s,copy:[...s.copy,'extra']},{...s,script:'1'},{...s,layout:'split'},{...s,palette:['#ffffff','#ffffff','#ffffff','#000000']},{...s,pace:'rush'}])assert.throws(()=>run('normalizeSirenaInterfaceFlow(s,p)',{s:bad,p}),/SIRENA_INTERFACE_FLOW/);
});
test('deterministic three state geometry: full reading holds, real targeted taps, exact copy, portrait/square/landscape',()=>{
 let count=0;
 for(const c of cases)for(const d of [5,8])for(const [w,h] of [[540,960],[540,540],[960,540]])for(const composition of ['card','stack'])for(const motion of ['rise','slide'])for(const pace of ['balanced','holdResult'])for(const layout of c.style==='App Promos'?['phone']:['panel','split']){
  const s={...c.spec,composition,motion,pace,layout},o={style:c.style,idea:c.idea,duration:d};
  const a=run(`(()=>{const p=planSirenaInterfaceFlow(o,d),c=compileSirenaInterfaceFlow(s,p,w,h),scene={duration:d,layers:c.layers,captions:[]};for(const l of c.layers)validateSirenaRigMotion(l);validateSirenaInterfaceFlowScene(scene,p,c.proof,w,h,{measure:false});return {proof:c.proof,layers:c.layers.length,copy:c.layers.filter(l=>l.type==="text").map(l=>l.text),same:JSON.stringify(c)===JSON.stringify(compileSirenaInterfaceFlow(s,p,w,h))};})()`,{s,o,d,w,h});
  assert.ok(a.same&&a.layers<40);assert.deepEqual(Array.from(a.copy),s.copy);assert.ok(a.proof.taps[0]<a.proof.taps[1]);count++;
 }
 assert.equal(count,144);
});
