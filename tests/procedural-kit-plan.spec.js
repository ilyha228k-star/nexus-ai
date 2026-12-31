const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});
const plan={scenes:[{layers:[{type:'kit',spec:{version:1,duration:5,environment:{preset:'waterfront',palette:'storybook',groundY:.79,parallax:.7},actors:[{id:'rider',family:'bicycle',rider:'pelican',motion:'ride',size:.78,x:.45,toX:.55,cadence:1.2}]}}]}]};
test('model-chosen kit builds a visible grounded moving actor through the normal renderer',async({page})=>{
 const r=await page.evaluate(async plan=>{
  const options={idea:'Пеликан едет на велосипеде по набережной',style:'2D Cartoon Animation'};
  const parsed=parseSirenaKitResponse(JSON.stringify(plan),options,540,960,20,'auto'),scene=parsed.scene;
  await prepareSirenaVectorArt(scene);checkSirenaRigPreview(scene,540,960,{strict:true});checkSirenaCharacterQuality(scene,540,960,{motion:true});
  const actor=scene.layers.find(n=>n.type==='rig');
  const y=measureSirenaRigBounds(actor,.5,2.5,540,960).bottom;
  const wrong=structuredClone(plan);wrong.scenes[0].layers[0].spec.actors[0].rider='duck';
  let reject=false;try{parseSirenaKitResponse(JSON.stringify(wrong),options,540,960,20,'auto');}catch{reject=true;}
  let invalid=false;try{resolveSirenaProceduralScene({...parsed.spec,actors:[{...parsed.spec.actors[0],extraScript:'x'}]},{width:540,height:960});}catch{invalid=true;}
  return {y,actor:actor.rigId,hasArt:actor.layers.length>4,reject,invalid,unsupported:sirenaKitEligible({idea:'Собака едет на машине'},{})};
 },plan);expect(r.y).toBeCloseTo(.79,2);expect(r).toMatchObject({actor:'rider',hasArt:true,reject:true,invalid:true,unsupported:false});
});
test('pilot uses a real kit selection, one critic attempt, labels unavailable critic honestly',async({page})=>{
 const r=await page.evaluate(async plan=>{
   const out=document.createElement('section');document.body.appendChild(out);
   const requests=[];let scene;
   window.requestSirenaChatApi=async r=>{requests.push(r.videoReview?'review':r.requestMessage.includes('ARTIST PASS')?'artist':'shot');if(r.videoReview)throw Object.assign(Error('Визуальная проверка недоступна'),{status:502});return {reply:JSON.stringify(plan),provider:'groq'};};
   window.checkSirenaFinalVideo=async()=>true;window.handleMultiAiToolRequest=async(event,c)=>{scene=event.arguments.scenes[0];const result={name:event.arguments.filename,blob:new Blob(['v'],{type:'video/mp4'}),duration:5};if(await c.videoJob.accept(event,result,'id',c.signal)){const node=document.createElement('video');node.className='sirena-generated-artifact-video';out.appendChild(node);}c.sendToolResult('',true,JSON.stringify({file_id:'id'}));};
   const job=createSirenaVideoJob({idea:'Пеликан едет на велосипеде по набережной',style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),new AbortController().signal);
   await job.run({attachmentData:[]});return {requests,actor:scene.layers.some(s=>s.type==='rig'),status:job.completionMessage,review:job.reviewState};
 },plan);expect(r.requests).toEqual(['artist','review']);expect(r.actor).toBe(true);expect(r.status).toContain('без визуальной проверки');expect(r.review).toBe('unavailable');
});
test('visual critic revise stops before encoding rather than presenting a bad output as success',async({page})=>{
 const r=await page.evaluate(async plan=>{
   const out=document.createElement('section');document.body.appendChild(out);let renders=0;
   window.requestSirenaChatApi=async r=>r.videoReview?{reply:JSON.stringify({verdict:'revise',issue:'Персонаж обрезан'})}:{reply:JSON.stringify(plan)};
   window.handleMultiAiToolRequest=async()=>{renders++;throw Error('unexpected render');};
   const job=createSirenaVideoJob({idea:'Пеликан едет на велосипеде по набережной',style:'2D Cartoon Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),new AbortController().signal);
   const error=await job.run({attachmentData:[]}).catch(e=>e.message);return {renders,error};
 },plan);expect(r.renders).toBe(0);expect(r.error).toContain('Персонаж обрезан');
});
test('kit is reusable across species, human rider, forest, street and studio; rejects arbitrary code',async({page})=>{
 const r=await page.evaluate(async()=>{
  const configs=[
   {env:'forest',actor:{id:'duck',family:'bird',variant:'duck',motion:'walk',x:.4,toX:.58,size:.65}},
   {env:'street',actor:{id:'human',family:'bicycle',rider:'human',motion:'ride',x:.44,toX:.56,size:.72}},
   {env:'studio',actor:{id:'gull',family:'bird',variant:'gull',motion:'fly',flightY:.45,x:.4,toX:.58,size:.65}},
   {env:'waterfront',actor:{id:'bike',family:'bicycle',rider:'none',motion:'park',x:.5,size:.64}}
  ];
  const results=[];
  for(const c of configs){
   const req={version:1,duration:5,environment:{preset:c.env,palette:'daylight',groundY:.79,parallax:.6},actors:[c.actor]};
   const scene=resolveSirenaProceduralScene(req,{width:540,height:960});
   const repeat=JSON.stringify(scene)===JSON.stringify(resolveSirenaProceduralScene(req,{width:540,height:960}));
   normalizeSirenaVideoRenderArgs({scenes:[scene],width:540,height:960,fps:20});
   await prepareSirenaVectorArt(scene);checkSirenaRigPreview(scene,540,960,{strict:true});
   const actor=scene.layers.find(x=>x.type==='rig'),b=measureSirenaRigBounds(actor,.5,2.5,540,960);
   results.push({name:c.actor.id,repeat,visible:b.visible,ground:c.actor.motion==='fly'?null:b.bottom});
  }
  return results;
 });expect(r).toHaveLength(4);expect(r.every(x=>x.repeat&&x.visible)).toBe(true);for(const x of r.filter(x=>x.ground!==null))expect(x.ground).toBeCloseTo(.79,2);
});
