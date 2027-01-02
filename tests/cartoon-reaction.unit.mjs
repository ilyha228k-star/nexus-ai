import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const ctx=vm.createContext({console});for(const f of ['sirena-video-rig','sirena-video-2d-layers','sirena-procedural-kit','sirena-cartoon-reaction'])vm.runInContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const run=(code,vars={})=>{Object.assign(ctx,vars);return vm.runInContext(code,ctx);};
const o={style:'2D Cartoon Animation',idea:'A duck watches a bouncing ball and looks surprised in a forest.'},s={type:'cartoonReaction',v:1,bird:'duck',prop:'ball',reaction:'surprise',environment:'forest',palette:'mint',ball:'#d16a49',beat:.4,framing:'medium'};
test('only exact benign beat routes; no changes to identity, props or action',()=>{
 const p=run('sirenaCartoonReactionIntent(o,5)',{o});assert.equal(p.bird,'duck');assert.equal(p.reaction,'surprise');
 assert.equal(run('sirenaCartoonReactionIntent(o,8).reaction',{o:{...o,idea:'Чайка смотрит на прыгающий мяч и радуется в студии.'}}),'delight');
 for(const x of [{idea:o.idea+' With a logo'},{idea:'A duck watches a ball'},{idea:'A dog watches a bouncing ball and looks surprised in a forest.'},{idea:o.idea.replace('surprised','angry')},{style:'Toon Stories'},{experimentalProvider:'kimi'},{references:['x']},{sculptureTextOnly:false}])assert.equal(run('sirenaCartoonReactionIntent(o,5)',{o:{...o,...x}}),null);
 assert.equal(run('sirenaCartoonReactionIntent(o,15)',{o}),null);assert.equal(run('sirenaCartoonReactionIntent(o,5)',{o:{...o,duration:"15 секунд"}}),null);assert.equal(run('sirenaCartoonReactionIntent(o,5,{attachmentData:[{}]})',{o}),null);
 for(const palette of ['storybook','daylight','dusk','mint'])assert.equal(run('normalizeSirenaCartoonReaction(s,p).palette',{s:{...s,palette},p}),palette);
 for(const bad of [{...s,ball:'#38555c'},{...s,bird:'gull'},{...s,prop:'book'},{...s,reaction:'delight'},{...s,environment:'street'},{...s,beat:.6},{...s,ball:'https://example.com'},{...s,script:'run()'}])assert.throws(()=>run('normalizeSirenaCartoonReaction(s,p)',{s:bad,p}),/SIRENA_CARTOON_REACTION/);
});
test('ground contact, exact causal expression and deterministic seek across 432 combinations',()=>{
 let count=0;
 for(const bird of ['duck','pelican','gull'])for(const reaction of ['surprise','delight'])for(const environment of ['forest','street','studio'])for(const d of [5,8])for(const [w,h] of [[540,960],[540,540],[960,540]])for(const framing of ['medium','wide'])for(const beat of [.32,.46]){
  const spec={...s,bird,reaction,environment,framing,beat},p={bird,reaction,environment,duration:d};
  try{assert.equal(run(`(()=>{const c=compileSirenaCartoonReaction(s,p,w,h);for(const l of c.layers){validateSirenaRigMotion(l);for(const t of l.tracks||[])validateSirenaRigMotion(t);}validateSirenaCartoonReactionScene({duration:p.duration,layers:c.layers,captions:[]},p,c.proof,w,h);return JSON.stringify(c)===JSON.stringify(compileSirenaCartoonReaction(s,p,w,h));})()`,{s:spec,p,w,h}),true);}catch(e){throw Error(JSON.stringify({spec,p,w,h})+' '+e.message);}
  count++;
 }
 assert.equal(count,432);
});
