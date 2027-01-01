const {test,expect}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
const fixture=require("./fixtures/three-block-story.json"),opts={style:"Roblox Story Shorts",idea:"Два игрока встречаются и машут рукой"};
const pinnedThree=process.env.SIRENA_TEST_THREE_DIR;
test.beforeEach(async({page})=>{
 await page.route("https://**",route=>route.abort());
 if(pinnedThree)await page.route("**/__sirena_test_three/*",route=>{
   const name=route.request().url().split("/").at(-1);
   if(/^[a-zA-Z0-9._-]+\.js$/.test(name)&&fs.existsSync(path.join(pinnedThree,name)))return route.fulfill({path:path.join(pinnedThree,name),contentType:"application/javascript"});
   return route.abort();
 });
 await page.goto("/");
});
test("Roblox human story uses semantic articulated actor; reject primitive substitution, invalid routes and arbitrary fields",async({page})=>{
 const result=await page.evaluate(({fixture,opts})=>{
  const first=fixture.scenes[0],actor=first.objects[0],parse=s=>parseSirenaShotPlan(JSON.stringify({scenes:[s]}),[3],opts,"3d",540,960);
  const valid=parse(first),bad=[];
  const variants=[
   {...first,objects:[{type:"box"}]},
   {...first,objects:[{...actor,script:"eval(1)"}]},
   {...first,objects:[{...actor,appearance:{skin:"url(https://evil.test/x)"}}]},
   {...first,objects:[{...actor,fromPosition:[0,1,0]}]},
   {...first,objects:[{...actor,toPosition:[0,0,50]}]},
   {...first,objects:[{...actor,motion:"wave"}]},
   {...first,objects:[actor,actor]},
   {...first,environment:{terrain:true}},
  ];
  for(const v of variants){try{parse(v);bad.push(false);}catch{bad.push(true);}}
  const animal=parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[{type:"sphere"}]}]}),[3],{style:"Roblox Story Shorts",idea:"Герой кот идёт по лесу"},"3d",540,960);
  return {bad,id:valid.scenes[0].objects[0].actorId,animalsKeepLegacy:animal.scenes[0].objects[0].type==="sphere",explicit:sirenaBlockActorEligible(opts)};
 },{fixture,opts});
 expect(result).toEqual({bad:Array(8).fill(true),id:"walker",animalsKeepLegacy:true,explicit:true});
});
test("identity and world endpoint inherit across cuts; wrong palette and unknown heroes rejected; continuity can stop safely",async({page})=>{
 const result=await page.evaluate(({fixture,opts})=>{
  const one=parseSirenaShotPlan(JSON.stringify({scenes:[fixture.scenes[0]]}),[3],opts,"3d",540,960);
  const read=s=>parseSirenaShotPlan(JSON.stringify({scenes:[s]}),[2],opts,"3d",540,960,one.registry,3,one.threeRegistry);
  const two=read(fixture.scenes[1]),a=one.scenes[0].objects[0],b=two.scenes[0].objects[0];
  let recolor=false,unknown=false;
  try{read({...fixture.scenes[1],objects:[{...b,appearance:{shirt:"#ff0000"}}]});}catch{recolor=true;}
  try{read({...fixture.scenes[1],objects:[{...b,actorId:"different"}]});}catch{unknown=true;}
  const c=buildSirenaContinuityShot(one.scenes[0],2,540,960,20).objects[0];
  return {recolor,unknown,identity:sirenaBlockActorIdentity(a)===sirenaBlockActorIdentity(b),position:b.position,phase:b.phase,sourceUnchanged:a.phase===0,stop:c.motion,stopAt:c.position,stopPhase:c.phase};
 },{fixture,opts});
 expect(result).toEqual({recolor:true,unknown:true,identity:true,position:[-.7,0,1],phase:3,sourceUnchanged:true,stop:"idle",stopAt:[-.7,0,1],stopPhase:3});
});
test("real Three.js geometry: deterministic pose, planted stance and sampled viewport gate",async({page})=>{
 test.skip(!pinnedThree,"Set SIRENA_TEST_THREE_DIR to the pinned Three.js 0.180.0 build folder.");
 const result=await page.evaluate(async ({fixture,opts})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const p=parseSirenaShotPlan(JSON.stringify(fixture),[3,2],opts,"3d",540,960),t=await loadSirenaThree(),a=p.scenes[0].objects[0],g=createSirenaBlockActor(t,a);
  const footprint=(progress)=>{
   updateSirenaBlockActor(g,a,progress,3);return g.userData.actor.legs.map(l=>({bottom:new t.Box3().setFromObject(l.ankle,true).min.y,ankle:l.ankle.getWorldPosition(new t.Vector3()).toArray()}));
  };
  const earlier=footprint(.05),later=footprint(.10),mid=footprint(.3),again=footprint(.05);
  const samples=[0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1].map(footprint);
  let trim=false,tiny=false,behind=false;
  for(const [kind,cam]of [["trim",{fromPosition:[0,1,1],toPosition:[0,1,1],fromTarget:[0,1,0],toTarget:[0,1,0],fov:30}],["tiny",{fromPosition:[0,4,45],toPosition:[0,4,45],fromTarget:[0,1,0],toTarget:[0,1,0],fov:42}],["behind",{fromPosition:[0,1,5],toPosition:[0,1,5],fromTarget:[0,1,9],toTarget:[0,1,9],fov:42}]]){
   try{await checkSirenaThreeActorFraming({...p.scenes[0],camera:cam},540,960);}catch{if(kind==="trim")trim=true;if(kind==="tiny")tiny=true;if(kind==="behind")behind=true;}
  }
  const framing=(await Promise.all(p.scenes.map(s=>checkSirenaThreeActorFraming(s,540,960)))).flat();
  const slip=Math.hypot(...earlier[0].ankle.map((v,i)=>v-later[0].ankle[i]));
  const contact=samples.every(pair=>pair.some(f=>Math.abs(f.bottom)<.002)&&pair.every(f=>f.bottom>-.002));
  const moved=JSON.stringify(mid)!==JSON.stringify(earlier),stable=JSON.stringify(again)===JSON.stringify(earlier);
  const count=g.children.length;disposeSirenaThreeTree(g);
  return {trim,tiny,behind,slip,contact,moved,stable,frames:framing.length,count};
 },{fixture,opts});
 expect(result).toMatchObject({trim:true,tiny:true,behind:true,contact:true,moved:true,stable:true,frames:20});
 expect(result.slip).toBeLessThan(.002);expect(result.count).toBeGreaterThan(0);
});

test("actual Animations job retries primitive-only human plan and retains honest 3D draft label",async({page})=>{
 test.skip(!pinnedThree,"Set SIRENA_TEST_THREE_DIR to the pinned Three.js 0.180.0 build folder.");
 const result=await page.evaluate(async ({fixture,opts})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const out=document.createElement("section");document.body.appendChild(out);
  const requests=[];let renders=0,renderActor=false,artifactLabel="";
  window.requestSirenaChatApi=async r=>{
   requests.push({retry:r.videoPlanRetry,schema:r.requestMessage.includes("actorId"),mode:r.videoPlan});
   if(requests.length===1)return {reply:JSON.stringify({scenes:[{objects:[{type:"box"}]}]})};
   return {reply:JSON.stringify({scenes:[fixture.scenes[0]],continuity:"walker and friend"})};
  };
  window.checkSirenaFinalVideo=async()=>true;
  window.handleMultiAiToolRequest=async(event,c)=>{
   renders++;renderActor=event.arguments.scenes[0].objects.some(o=>o.type==="character");
   if(await c.videoJob.accept(event,{name:event.arguments.filename,blob:new Blob(["fake"],{type:"video/mp4"}),duration:5},"fixture-id",c.signal)){
     const video=document.createElement("video");video.className="sirena-generated-artifact-video";out.appendChild(video);
   }
   c.sendToolResult("",true,JSON.stringify({file_id:"fixture-id"}));c.addArtifact("Готовое видео","fixture","","fixture.mp4","video/mp4");
  };
  const job=createSirenaVideoJob({...opts,duration:"5 секунд",format:"9:16",voice:false,captions:false},out,document.createElement("div"),new AbortController().signal);
  await job.run({attachmentData:[]});artifactLabel=out.textContent;
  return {requests,renders,renderActor,draft:job.blockActorDraft,completion:job.completionMessage,label:artifactLabel.includes("3D-видеочерновик")};
 },{fixture,opts});
 expect(result).toMatchObject({requests:[{retry:false,schema:true,mode:true},{retry:true,schema:true,mode:true}],renders:1,renderActor:true,draft:true,label:true});
 expect(result.completion).toContain("без визуальной проверки");
});
