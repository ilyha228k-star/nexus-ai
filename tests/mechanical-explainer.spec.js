const {test,expect}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
const fixture=require("./fixtures/optical-mouse-explainer.json");
const opts={style:"3D Explainer",idea:"Как работает беспроводная компьютерная мышь"};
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
test("mouse-only schema rejects invented executable/incorrect assembly and leaves unrelated explainers legacy",async({page})=>{
 const r=await page.evaluate(({fixture,opts})=>{
  const first=fixture.scenes[0],m=first.objects[0],parse=(s,o=opts)=>parseSirenaShotPlan(JSON.stringify({scenes:[s]}),[1],o,"3d",540,960);
  const variants=[
   {...first,objects:[{type:"sphere"}]},
   {...first,objects:[{...m,script:"alert(1)"}]},
   {...first,objects:[{...m,family:"engine"}]},
   {...first,objects:[{...m,palette:{shell:"url(https://evil.test)"} } ]},
   {...first,objects:[{...m,action:"click",toExplode:1}]},
   {...first,objects:[{...m,position:[0,1,0]}]},
   {...first,objects:[m,{...m,mechanismId:"other"}]},
   {...first,environment:{terrain:true}},
  ];
  const rejected=variants.map(s=>{try{parse(s);return false;}catch{return true;}});
  let unrelated=false;try{parse(first,{style:"3D Explainer",idea:"Explain a pump"});}catch{unrelated=true;}
  const legacy=parse({objects:[{type:"box"}]},{style:"3D Explainer",idea:"Explain a pump"});
  return {rejected,unrelated,legacy:legacy.scenes[0].objects[0].type,eligible:sirenaMouseMechanismEligible(opts),animal:sirenaMouseMechanismEligible({style:"3D Explainer",idea:"Мышь бежит в лесу"})};
 },{fixture,opts});
 expect(r).toEqual({rejected:Array(8).fill(true),unrelated:true,legacy:"box",eligible:true,animal:false});
});
test("mechanical identity, explode state and accumulated wheel motion survive cuts and safe recovery",async({page})=>{
 const r=await page.evaluate(({fixture,opts})=>{
  const p=parseSirenaShotPlan(JSON.stringify(fixture),[1,2,2],opts,"3d",540,960),[a,b,c]=p.scenes.map(s=>s.objects[0]);
  const next=(s)=>parseSirenaShotPlan(JSON.stringify({scenes:[s]}),[2],opts,"3d",540,960,p.registry,5,p.threeRegistry,p.mechanismRegistry);
  const base={...fixture.scenes[2],objects:[{type:"mechanism",mechanismId:"mouse01",action:"idle"}]};
  const d=next(base).scenes[0].objects[0];
  const invalid=[
    {...base,objects:[{...base.objects[0],palette:{shell:"#ff9933"}}]},
    {...base,objects:[{...base.objects[0],fromExplode:0}]},
    {...base,objects:[{...base.objects[0],mechanismId:"different",family:"opticalMouse"}]}
  ].map(s=>{try{next(s);return false;}catch{return true;}});
  const stop=buildSirenaContinuityShot(p.scenes[2],2,540,960,20).objects[0];
  return {same:sirenaMechanismIdentity(a)===sirenaMechanismIdentity(b)&&sirenaMechanismIdentity(b)===sirenaMechanismIdentity(c),states:[a.fromExplode,a.toExplode,b.fromExplode,b.toExplode,c.fromExplode,c.toExplode],phase:d.phase,invalid,stop:{action:stop.action,from:stop.fromExplode,to:stop.toExplode,phase:stop.phase},count:p.mechanismRegistry.size};
 },{fixture,opts});
 expect(r).toEqual({same:true,states:[0,0,0,1,1,1],phase:2,invalid:[true,true,true],stop:{action:"idle",from:1,to:1,phase:2},count:1});
});
test("actual Three.js assembly: real hole, slot, coherent bounds, separated components and meaningful connected motion",async({page})=>{
 test.skip(!pinnedThree,"Set SIRENA_TEST_THREE_DIR to exact Three.js 0.180.0 build.");
 const r=await page.evaluate(async({fixture,opts})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const p=parseSirenaShotPlan(JSON.stringify(fixture),[1,2,2],opts,"3d",540,960),t=await loadSirenaThree(),m=p.scenes[0].objects[0],root=createSirenaMechanicalObject(t,m),a=root.userData.mechanism;
  const ray=new t.Raycaster(new t.Vector3(0,1.5,0),new t.Vector3(0,-1,0));
  updateSirenaMechanism(root,m,0,1);
  const hits=(obj,x,z)=>{ray.set(new t.Vector3(x,1.5,z),new t.Vector3(0,-1,0));return ray.intersectObject(obj,true);};
  const baseHole=hits(a.groups.base,0,0).length===0&&hits(a.groups.base,.35,0).length>0;
  const slot=hits(a.groups.buttons,0,.91).length===0&&hits(a.groups.buttons,.50,.91).length>0;
  const switchCovered=[-.48,.48].every(x=>(hits(a.groups.buttons,x,1.02)[0]?.point.y||0)>.47);
  const batteryCovered=[-.95,-.55,-.18].every(z=>(hits(a.groups.shell,0,z)[0]?.point.y||0)>.74);
  let tris=0,meshes=0,valid=true;
  root.traverse(o=>{if(!o.isMesh)return;meshes++;const g=o.geometry;tris+=(g.index?.count||g.getAttribute("position").count)/3;valid&&=[...g.getAttribute("position").array,...g.getAttribute("normal").array].every(Number.isFinite);});
  const scroll={...m,action:"scroll",fromExplode:1,toExplode:1};
  updateSirenaMechanism(root,scroll,.3,2);
  const groups=[a.groups.base,a.groups.circuit,a.groups.battery,a.groups.wheel,a.groups.shell].map(g=>new t.Box3().setFromObject(g,true));
  const separated=groups.slice(1).every((g,i)=>g.min.y>groups[i].max.y+.008);
  const axle=a.rotor.getWorldPosition(new t.Vector3()).toArray(),angle=a.rotor.rotation.x;
  updateSirenaMechanism(root,scroll,.6,2);
  const moved=a.rotor.rotation.x!==angle&&JSON.stringify(a.rotor.getWorldPosition(new t.Vector3()).toArray())===JSON.stringify(axle);
  updateSirenaMechanism(root,scroll,.3,2);const deterministic=a.rotor.rotation.x===angle;
  const clicked={...m,action:"click"};updateSirenaMechanism(root,clicked,.25,1);
  const click=a.left.rotation.x>.025&&a.right.rotation.x===0;updateSirenaMechanism(root,clicked,1,1);
  const returns=Math.abs(a.left.rotation.x)<1e-8;
  const track={...m,action:"track",fromExplode:1,toExplode:1};updateSirenaMechanism(root,track,0,1);const intensity=a.sensorLamp.emissiveIntensity;updateSirenaMechanism(root,track,.1,1);const light=a.sensorLamp.emissiveIntensity!==intensity;
  disposeSirenaThreeTree(root);
  const gate=(await Promise.all(p.scenes.map(s=>checkSirenaMechanismFraming(s,540,960)))).flat();
  const invalid=[];
  for(const cam of [
    {fromPosition:[0,1,1],toPosition:[0,1,1],fromTarget:[0,1,0],toTarget:[0,1,0],fov:30},
    {fromPosition:[0,4,60],toPosition:[0,4,60],fromTarget:[0,1,0],toTarget:[0,1,0],fov:42}
  ]){try{await checkSirenaMechanismFraming({...p.scenes[0],camera:cam},540,960);invalid.push(false);}catch{invalid.push(true);}}
  return {baseHole,slot,switchCovered,batteryCovered,valid,meshes,tris,separated,moved,deterministic,click,returns,light,frames:gate.length,invalid};
 },{fixture,opts});
 expect(r).toMatchObject({baseHole:true,slot:true,switchCovered:true,batteryCovered:true,valid:true,separated:true,moved:true,deterministic:true,click:true,returns:true,light:true,frames:15,invalid:[true,true]});
 expect(r.meshes).toBeLessThan(38);expect(r.tris).toBeLessThan(22000);
});
test("actual Animations job asks for coherent mouse assembly, retries primitive substitute, labels procedural draft",async({page})=>{
 test.skip(!pinnedThree,"Set SIRENA_TEST_THREE_DIR to exact Three.js 0.180.0 build.");
 const r=await page.evaluate(async({fixture,opts})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const out=document.createElement("section");document.body.appendChild(out);let renders=0,mechanical=false,requests=[];
  window.requestSirenaChatApi=async req=>{requests.push({schema:req.requestMessage.includes("opticalMouse"),retry:req.videoPlanRetry});return {reply:JSON.stringify({scenes:[requests.length===1?{objects:[{type:"box"}]}:{...fixture.scenes[1],objects:[{...fixture.scenes[0].objects[0],fromExplode:0,toExplode:1,labels:"en"}]}]})};};
  window.checkSirenaFinalVideo=async()=>true;
  window.handleMultiAiToolRequest=async(event,c)=>{
   renders++;mechanical=event.arguments.scenes[0].objects[0].type==="mechanism";
   if(await c.videoJob.accept(event,{name:event.arguments.filename,blob:new Blob(["fixture"],{type:"video/mp4"}),duration:5},"id",c.signal)){const v=document.createElement("video");v.className="sirena-generated-artifact-video";out.appendChild(v);}
   c.sendToolResult("",true,JSON.stringify({file_id:"id"}));c.addArtifact("Готовое видео","fixture","","fixture.mp4","video/mp4");
  };
  const job=createSirenaVideoJob({...opts,duration:"5 секунд",format:"9:16",voice:false,captions:false},out,document.createElement("div"),new AbortController().signal);
  await job.run({attachmentData:[]});
  return {renders,mechanical,requests,draft:job.mechanismDraft,status:job.completionMessage,label:out.textContent.includes("Условная 3D-схема (черновик)")};
 },{fixture,opts});
 expect(r).toMatchObject({renders:1,mechanical:true,requests:[{schema:true,retry:false},{schema:true,retry:true}],draft:true,label:true});
 expect(r.status).toContain("без визуальной проверки");
});
