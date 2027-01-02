const {test,expect}=require('@playwright/test');
const crypto=require('node:crypto'),fs=require('node:fs');
const cases=[
 {duration:'15 секунд',seconds:15,phrases:['Make room.','Think further.','Stay curious.','Move forward.'],idea:'Show exactly "Make room." then "Think further." then "Stay curious." then "Move forward." in a bold typography animation.',palette:['#14252d','#f8faf9','#c8ef69'],retry:true},
 {duration:'30 секунд',seconds:30,phrases:['Сначала слушай.','Не торопись.','Задавай вопросы.','Проверяй факты.','Будь терпелив.','Говори по делу.','Сохраняй ясность.','Действуй.'],idea:'Покажи дословно «Сначала слушай.» затем «Не торопись.» затем «Задавай вопросы.» затем «Проверяй факты.» затем «Будь терпелив.» затем «Говори по делу.» затем «Сохраняй ясность.» затем «Действуй.» в минималистичном стиле.',palette:['#f3f0e8','#263740','#00634f'],retry:false}
];
const options=c=>({style:'Kinetic Typography',idea:c.idea,duration:c.duration,format:'9:16',quality:'auto',voice:false,captions:true});
test.beforeEach(async({page})=>{await page.route('https://**',r=>r.abort());await page.goto('/');});
test('deterministic contiguous allocation with 5–8s groups, rejects impossible reading or too few phrases, leaves raw scope intact',async({page})=>{
 const r=await page.evaluate(cases=>{
  const plan=(idea,seconds,extra={},request={})=>planSirenaKineticSequence({style:'Kinetic Typography',idea,...extra},seconds,splitSirenaContentDuration(String(seconds)).parts,request);
  const valid=cases.map(c=>{const first=plan(c.idea,c.seconds),second=plan(c.idea,c.seconds);return {same:JSON.stringify(first)===JSON.stringify(second),copy:first.groups.flatMap(g=>g.phrases),groups:first.groups.map(g=>({duration:g.duration,beats:g.beats,length:g.phrases.length,read:g.phrases.map(sirenaKineticSequenceReadingSeconds)}))};});
  const errors=[['Show exactly "Pause."',30],['Show exactly "'+('Long phrase '.repeat(7)).trim()+'" then "'+('Another phrase '.repeat(6)).trim()+'" then "'+('Third phrase '.repeat(7)).trim()+'"',15],['Show exactly "A  B" then "C"',15],['Show exactly "https://example.com" then "C"',15]].map(([idea,s])=>{try{plan(idea,s);return '';}catch(e){return e.message;}});
  const originals=['Make an inspirational animation','Use "A" as an example and show a different slogan','Show exactly "A" in red then "B" in blue','Show exactly "A" then "B" with a narrated story','Static poster: show exactly "A" then "B"','Show exactly "A" and "B" then add a title'];
  const legacy=originals.map(idea=>plan(idea,15)===null);
  legacy.push(plan(cases[0].idea,5)===null,plan(cases[0].idea,15,{references:['reference.png']})===null,plan(cases[0].idea,15,{style:'App Promos'})===null);
  const ordered=plan('Animate "One." then "Two." then "Three."',15).phrases;
  const repeated=plan('Show exactly "Go." then "Go." then "Stop."',15).groups.flatMap(g=>g.phrases);
  const numbered=plan('Kinetic typography: use exactly in order:\n1. \"Alpha.\"\n2. \"Bravo.\"\n3. \"Charlie.\" no extra words',15).phrases;
  return {valid,errors,legacy,ordered,repeated,numbered};
 },cases);
 for(let i=0;i<cases.length;i++){
  const v=r.valid[i],c=cases[i];expect(v.same).toBe(true);expect(v.copy).toEqual(c.phrases);expect(v.groups).toHaveLength(Math.ceil(c.seconds/8));expect(v.groups.reduce((sum,g)=>sum+g.duration,0)).toBe(c.seconds);
  for(const g of v.groups){expect(g.duration).toBeGreaterThanOrEqual(5);expect(g.duration).toBeLessThanOrEqual(8);expect(g.length).toBeLessThanOrEqual(4);expect(g.beats.reduce((sum,x)=>sum+x,0)).toBeCloseTo(g.duration,6);expect(g.beats.every((beat,i)=>beat>=g.read[i]+.3999)).toBe(true);}
 }
 expect(r.errors.every(e=>e.includes('SIRENA_KINETIC_SEQUENCE'))).toBe(true);expect(r.legacy.every(Boolean)).toBe(true);expect(r.ordered).toEqual(['One.','Two.','Three.']);expect(r.repeated).toEqual(['Go.','Go.','Stop.']);expect(r.numbered).toEqual(['Alpha.','Bravo.','Charlie.']);
});
test('strict raw plan and final validator reject changed boundaries, duplicate/invented text, raw overlays and forged metadata',async({page})=>{
 const r=await page.evaluate(c=>{
  const opts={style:'Kinetic Typography',idea:c.idea,duration:c.duration,captions:true,quality:'auto'},seq=planSirenaKineticSequence(opts,15,[8,7]);
  const group=seq.groups[0],m={type:'motionDesign',phrases:group.phrases,palette:c.palette,align:'left',layout:'replace',motion:'rise',accent:[0]};
  const parse=(scene,g=group)=>parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[g.duration],{...opts,kineticShot:g},'2d',540,960).scenes[0];
  const rejected=f=>{try{f();return false;}catch(e){return /SIRENA_(?:KINETIC_SEQUENCE|MOTION_LAYOUT)/.test(e.message);}};
  const variants=[{layers:[{...m,phrases:[...m.phrases].reverse()}]},{layers:[{...m,phrases:[m.phrases[0],m.phrases[0]]}]},{layers:[{...m,phrases:[m.phrases.join(' ')]}]},{layers:[{...m,phrases:m.phrases.map(s=>s.toUpperCase())}]},{layers:[{...m,layout:'poster'}]},{layers:[m],caption:'Invented'},{layers:[m,{type:'text',text:'Fake'}]},{layers:[{type:'text',text:m.phrases[0]}],motionDesignCompiled:true,kineticSequenceStyle:{palette:c.palette}},{layers:[m],duration:3}];
  const scenes=seq.groups.map(g=>parse({layers:[{...m,phrases:g.phrases}]},g));
  const good=validateSirenaKineticSequenceFinal(scenes,seq,false),prefix=validateSirenaKineticSequenceFinal(scenes.slice(0,1),seq,true);
  return {variants:variants.map(s=>rejected(()=>parse(s))),good,prefix,wrongFinal:rejected(()=>validateSirenaKineticSequenceFinal([scenes[0],scenes[0]],seq,false)),notFull:rejected(()=>validateSirenaKineticSequenceFinal(scenes.slice(0,1),seq,false)),captions:scenes.map(s=>s.captions.length),texts:scenes.flatMap(s=>s.layers.filter(l=>l.type==='text').map(l=>l.text))};
 },cases[0]);
 expect(r.variants).toEqual(Array(9).fill(true));expect(r.good).toEqual({count:4,total:4});expect(r.prefix).toEqual({count:2,total:4});expect(r.wrongFinal).toBe(true);expect(r.notFull).toBe(true);expect(r.captions).toEqual([0,0]);expect(r.texts).toEqual(cases[0].phrases);
});
for(const [index,c] of cases.entries())test('actual UI '+c.seconds+'s: shot-local mock plans, real Canvas sampled exact typography',async({page},testInfo)=>{
 test.setTimeout(180000);
 await page.evaluate(c=>{
  const seq=planSirenaKineticSequence({style:'Kinetic Typography',idea:c.idea},c.seconds,splitSirenaContentDuration(String(c.seconds)).parts);window.captured={plans:[],shots:[],seq,concat:null};let wrong=false;
  window.requestSirenaChatApi=async req=>{
   const prompt=req.requestMessage,promptExample=prompt.slice(prompt.indexOf('in this shape: ')+15,prompt.indexOf('. The phrases array'));
   const schema=JSON.parse(promptExample),descriptor=schema.scenes[0].layers[0];const idx=seq.groups.findIndex(g=>sirenaKineticSequenceSame(g.phrases,descriptor.phrases));
   window.captured.plans.push({prompt,copy:descriptor.phrases.slice(),idx,retry:req.videoPlanRetry===true,compact:req.compactVideoPlan===true,provider:req.requestOptions.provider});
   if(c.retry&&!wrong){wrong=true;descriptor.phrases=descriptor.phrases.map(()=>descriptor.phrases[0]);}
   descriptor.palette=c.palette;descriptor.align=['left','center','right'][idx%3];descriptor.motion=['rise','pop','slide'][idx%3];descriptor.accent=[idx%descriptor.phrases.length];
   schema.continuity='DO NOT FORWARD fake model continuity '+c.phrases.join(' / ');return {reply:JSON.stringify(schema),provider:'qwen',model:'mock'};
  };
  window.handleMultiAiToolRequest=async(event,context)=>{
   if(event.name==='video_render'){
    const scene=event.arguments.scenes[0],width=event.arguments.width,height=event.arguments.height,cv=document.createElement('canvas');cv.width=width;cv.height=height;const ctx=cv.getContext('2d',{alpha:false}),texts=scene.layers.filter(l=>l.type==='text'),samples=[];
    for(const layer of texts){const opaque=layer.keys.filter(k=>k.opacity===1&&k.scale===1);for(const [kind,t] of [['entrance',(layer.start+opaque[0].t)/2],['hold',(opaque[0].t+opaque.at(-1).t)/2]]){drawSirenaSceneBackground(ctx,scene,width,height);for(const l of scene.layers)drawSirena2DLayer(ctx,l,t,width,height,t*scene.duration);samples.push({kind,t,phrase:layer.text,lineCopy:layoutSirenaMotionText(ctx,layer,width,height).lines.join(" "),hold:(opaque.at(-1).t-opaque[0].t)*scene.duration,url:cv.toDataURL('image/png'),visible:texts.filter(l=>{const p=sirenaRigPose(l,t,t*scene.duration,false);return p&&p.opacity>.95}).map(l=>l.text)});}}
    window.captured.shots.push({duration:scene.duration,texts:texts.map(l=>l.text),style:scene.kineticSequenceStyle,captions:scene.captions.length,samples,partial:context.videoJob.partial,copyCount:context.videoJob.kineticCopyCount});
    context.sendToolResult('',true,JSON.stringify({file_id:'test-shot-'+window.captured.shots.length}));return;
   }
   if(event.name==='ffmpeg_process'){window.captured.concat=event.arguments.inputs.slice();context.sendToolResult('',false,'','KINETIC_TEST_FRAME_CAPTURE_ONLY');return;}
   context.sendToolResult('',false,'','unexpected tool');
  };
  showView('animationsView');
 },c);
 await page.locator('#cfOpenStyles').click();await page.locator('#cfSearch').fill('Kinetic Typography');await page.locator('#cfStyleGrid .cf-style-card').click();
 await page.selectOption('#cfDuration',c.duration);await page.uncheck('#cfVoice');await page.check('#cfCaptions');await page.fill('#cfPrompt',c.idea);await page.click('#cfCreate');
 await page.waitForFunction(()=>window.captured.concat!==null||document.getElementById('cfStatus').textContent.includes('Не удалось'),{},{timeout:150000});
 const r=await page.evaluate(()=>window.captured);
 expect(r.concat,'status='+await page.locator('#cfStatus').textContent()).not.toBeNull();expect(r.shots).toHaveLength(Math.ceil(c.seconds/8));expect(r.shots.flatMap(s=>s.texts)).toEqual(c.phrases);expect(r.shots.reduce((n,s)=>n+s.duration,0)).toBe(c.seconds);
 expect(r.plans).toHaveLength(r.shots.length+(c.retry?1:0));expect(r.plans.every(p=>p.compact&&p.provider==='auto'&&p.idx>=0)).toBe(true);
 for(const p of r.plans){expect(p.prompt).not.toContain('DO NOT FORWARD');for(const foreign of c.phrases.filter(x=>!p.copy.includes(x)))expect(p.prompt).not.toContain(foreign);}
 const hashes=new Set();for(const [i,shot] of r.shots.entries()){
  expect(shot.captions).toBe(0);expect(shot.partial).toBe(false);expect(shot.copyCount).toBe(c.phrases.length);expect(shot.style.palette).toEqual(c.palette);
  for(const [j,sample] of shot.samples.entries()){
   const b=Buffer.from(sample.url.split(',')[1],'base64');expect(b.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));hashes.add(crypto.createHash('sha256').update(b).digest('hex'));
   if(sample.kind==='hold'){expect(sample.visible).toEqual([sample.phrase]);expect(sample.lineCopy).toBe(sample.phrase);expect(sample.hold).toBeGreaterThanOrEqual(.99);const f=testInfo.outputPath(`brief-${index}-shot-${i}-phrase-${j}.png`);fs.writeFileSync(f,b);await testInfo.attach('actual Canvas hold '+sample.phrase,{path:f,contentType:'image/png'});}
  }
 }
 expect(hashes.size).toBeGreaterThan(c.phrases.length);await expect(page.locator('#cfStatus')).toContainText('KINETIC_TEST_FRAME_CAPTURE_ONLY');
});
test('failure retains validated prefix, no continuation copies; cancellation and impossible duration never render',async({page})=>{
 test.setTimeout(120000);
 const r=await page.evaluate(async c=>{
  const opts={style:'Kinetic Typography',idea:c.idea,duration:c.duration,format:'9:16',quality:'auto',captions:false,voice:false},seq=planSirenaKineticSequence(opts,30,[8,8,8,6]);
  let calls=0,renders=[],mode='partial',abort;
  window.requestSirenaChatApi=async req=>{
   calls++;
   if(mode==='cancel'&&calls===2){abort.abort(new DOMException('Stop','AbortError'));throw abort.signal.reason;}
   const group=seq.groups[0],phrases=calls===1?group.phrases:['WRONG COPY'];
   return {reply:JSON.stringify({scenes:[{layers:[{type:'motionDesign',phrases,palette:c.palette,align:'left',layout:'replace',motion:'rise',accent:[0]}]}]})};
  };
  window.handleMultiAiToolRequest=async(event,ctx)=>{renders.push({text:event.arguments.scenes?.[0]?.layers.filter(l=>l.type==='text').map(l=>l.text),partial:ctx.videoJob.partial,count:ctx.videoJob.kineticCopyCount,recovered:ctx.videoJob.recoveredScenes.length});ctx.sendToolResult('',false,'','TEST_ONLY');};
  async function run(o){abort=new AbortController();const out=document.createElement('section');document.body.append(out);const job=createSirenaVideoJob(o,out,document.createElement('div'),abort.signal);try{await job.run({attachmentData:[]});}catch(e){return {message:e.message,partial:job.partial,recovered:job.recoveredScenes.length};}finally{out.remove();}}
  const partial=await run(opts),prefix={calls,renders:renders.slice(),partial};
  mode='cancel';calls=0;renders=[];const cancelled=await run(opts),stop={calls,renders:renders.slice(),cancelled};
  mode='impossible';calls=0;renders=[];const impossible=await run({...opts,idea:'Show exactly "Only one."'});return {prefix,stop,impossible:{calls,renders,impossible},expected:seq.groups[0].phrases};
 },cases[1]);
 expect(r.prefix.calls).toBe(3);expect(r.prefix.partial.partial).toBe(true);expect(r.prefix.renders).toEqual([{text:r.expected,partial:true,count:r.expected.length,recovered:0}]);
 expect(r.stop.calls).toBe(2);expect(r.stop.renders).toEqual([]);expect(r.stop.cancelled.message).toContain('Stop');expect(r.impossible.calls).toBe(0);expect(r.impossible.renders).toEqual([]);expect(r.impossible.impossible.message).toContain('не меньше 4');
});
