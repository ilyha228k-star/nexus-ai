const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path");
const three=process.env.SIRENA_TEST_THREE_DIR;
const cases=[
 {idea:"A person walks in a park.",spec:{type:"hybridActor",actorId:"walker",place:"park",motion:"walk",direction:"right",view:"full",outfit:"coat",palette:["#dca580","#493529","#d87a49","#46566b"],world:["#aad5ed","#91aa73","#527d58"]}},
 {idea:"Человек машет рукой на улице.",spec:{type:"hybridActor",actorId:"wave",place:"street",motion:"wave",direction:"left",view:"wide",outfit:"hoodie",palette:["#986441","#20262a","#6e8da8","#353a45"],world:["#c2dae5","#9fa7a7","#bb876f"]}}
];
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 if(three)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);return /^[a-zA-Z0-9._-]+\.js$/.test(n)&&fs.existsSync(path.join(three,n))?r.fulfill({path:path.join(three,n),contentType:"application/javascript"}):r.abort();});
 await page.goto("/");
});
test("hybrid descriptor only for explicit simple Ricks-style human request; raw arbitrary ideas remain accepted",async({page})=>{
 const r=await page.evaluate(({idea,spec})=>{
  const opts={style:"Ricks Clips Style",idea,duration:"5 секунд"},parse=(scene,o=opts)=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[5],o,"mixed",540,960).scenes[0].objects?.[0]?.type||"raw";}catch(e){return e.message;}};
  const negatives=["A person walks in a park and finds a dog","Two people walk in a park","A person walks through a forest","A person runs along a street","A person walks in a park wearing red clothes","A person waves in a park and walks on a street","A penguin walks in a park"];
  return {contract:sirenaHybridContract(opts),negative:negatives.map(idea=>sirenaHybridContract({...opts,idea})),long:sirenaHybridContract({...opts,duration:"30 секунд"}),reference:sirenaHybridContract({...opts,references:["my character"]}),wrongPlace:parse({objects:[{...spec,place:"street"}]}),wrongAction:parse({objects:[{...spec,motion:"wave"}]}),unknown:parse({objects:[{...spec,script:"alert()"}]}),color:parse({objects:[{...spec,palette:["https://x","#111111","#222222","#333333"]}]}),other:parse({objects:[spec]},{...opts,style:"3D Explainer"}),raw:parse({objects:[{type:"box"}],layers:[{type:"circle",x:.5,y:.5,r:.2,color:"#fff"}]},{...opts,idea:"Original elaborate hybrid story"}),eligibleRaw:parse({layers:[{type:"circle",x:.5,y:.5,r:.2,color:"#fff"}]})};
 },cases[0]);
 expect(r.contract).toEqual({place:"park",motion:"walk"});expect(r.negative.every(x=>x===null)).toBe(true);expect(r.long).toBeNull();expect(r.reference).toBeNull();expect(r.raw).toBe("box");for(const k of ["wrongPlace","wrongAction","unknown","color","other","eligibleRaw"])expect(r[k]).toContain("SIRENA_HYBRID_PLAN");
});
for(const c of cases)test("actual planner and spatial WebGL paper actor, mocked "+c.spec.place,async({page},info)=>{
 test.skip(!three,"Requires exact local Three.js package");
 const r=await page.evaluate(async({idea,spec})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const out=document.createElement("section");document.body.appendChild(out);
  const requests=[],reply=JSON.stringify({scenes:[{objects:[spec]}],continuity:"same character"});let drawn=null;
  window.requestSirenaChatApi=async p=>{requests.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});return {reply,provider:"qwen"};};
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),THREE=await loadSirenaThree(),m=scene.objects.find(o=>o.type==="hybridActor"),root=createSirenaHybridActor(THREE,m),cam=new THREE.PerspectiveCamera(43,9/16,.1,1000),card=root.userData.hybrid.card,texture=root.userData.hybrid.texture;
   const samples=[];for(const t of [0,.25,.5,.75,1]){applySirenaThreeCamera(cam,scene.camera,t);updateSirenaHybridActor(root,m,t,scene.duration,cam);samples.push({x:root.position.x,y:root.position.y,angle:card.rotation.y,sha:root.userData.hybrid.canvas.toDataURL("image/png")});}
   const plane=card.geometry.type==="PlaneGeometry"&&card.material.map===texture&&card.material.depthTest&&card.material.depthWrite&&card.material.alphaTest>0;
   const canvas=root.userData.hybrid.canvas,ctx=canvas.getContext("2d"),data=ctx.getImageData(0,0,512,640).data,alpha=[];for(let i=3;i<data.length;i+=4)alpha.push(data[i]);
   const stance=(m.motion==="walk")?[.11,.22,.33].map(time=>sirenaHybridX(m,time/scene.duration)+(m.direction==="right"?1:-1)*sirenaHybridFoot(m,time,scene.duration,0).x):[];
   const disposeEvent=new Promise(resolve=>texture.addEventListener("dispose",()=>resolve(true)));disposeSirenaThreeTree(root);
   const dispose=await disposeEvent,frames=[];
   const gate=await checkSirenaHybridFraming(scene,360,640);const variants=await Promise.all([[640,360],[540,540]].map(([w,h])=>checkSirenaHybridFraming(scene,w,h)));
   await renderSirenaThreeSceneFrames([scene],360,640,1,async(i,b)=>{const bytes=new Uint8Array(await b.arrayBuffer());frames.push(btoa(String.fromCharCode(...bytes)));});
   drawn={plane,dispose,alpha:alpha.some(a=>a===0)&&alpha.some(a=>a===255),samples:samples.map(({x,y,angle})=>({x,y,angle})),spriteUnique:new Set(samples.map(x=>x.sha)).size,frames,stance,gate,variants,world:scene.objects.map(o=>o.type),actor:m};
   throw Error("test-only codec interception");
  };
  const job=createSirenaVideoJob({style:"Ricks Clips Style",idea,duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:false},out,document.createElement("div"),new AbortController().signal);
  try{await job.run({attachmentData:[]});}catch(error){if(!drawn)throw error;}
  return {drawn,requests,status:out.textContent};
 },c);
 expect(r.drawn,r.status).toBeTruthy();expect(r.requests).toHaveLength(1);expect(r.requests[0]).toMatchObject({compact:true,provider:"auto"});expect(r.requests[0].message).toContain(c.idea);
 const d=r.drawn;expect(d.plane&&d.dispose&&d.alpha).toBe(true);expect(d.actor).toEqual(c.spec);expect(d.world).toContain(c.spec.place==="park"?"gardenTree":"facade");expect(d.world.filter(t=>t==="hybridActor")).toHaveLength(1);expect(d.gate).toHaveLength(5);expect(d.variants.every(v=>v.length===5)).toBe(true);expect(d.samples.every(p=>p.y===0)).toBe(true);expect(d.spriteUnique).toBeGreaterThan(2);expect(new Set(d.frames).size).toBeGreaterThan(2);
 if(c.spec.motion==="walk"){expect(d.samples.at(-1).x).toBeGreaterThan(d.samples[0].x);d.stance.forEach(x=>expect(x).toBeCloseTo(d.stance[0],5));}else expect(d.samples.every(p=>p.x===0)).toBe(true);
 for(const i of [0,2,4]){const b=Buffer.from(d.frames[i],"base64");await info.attach("actual-paper-actor-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_HYBRID_QA_DIR){fs.mkdirSync(process.env.SIRENA_HYBRID_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_HYBRID_QA_DIR,c.spec.place+"-"+i+".jpg"),b);}}
});
test("real Animations style-card selection sends the compact hybrid planner and reaches spatial renderer",async({page})=>{
 test.skip(!three,"Requires exact local Three.js package");
 await page.evaluate(c=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");window.hybridPlans=[];window.hybridRender=null;
  window.requestSirenaChatApi=async p=>{window.hybridPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});return {reply:JSON.stringify({scenes:[{objects:[c.spec]}],continuity:"same actor"}),provider:"qwen"};};
  window.runSirenaVideoRender=async args=>{window.hybridRender=args.scenes[0].objects.map(x=>x.type);throw Error("test-only interception after verified framing");};
 },cases[0]);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill("Ricks Clips Style");await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(cases[0].idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.hybridRender||document.getElementById("cfStatus").textContent.includes("Не удалось"));
 const r=await page.evaluate(()=>({render:window.hybridRender,plans:window.hybridPlans,status:document.getElementById("cfStatus").textContent}));
 expect(r.render,r.status).toContain("hybridActor");expect(r.render).toContain("gardenTree");expect(r.plans).toHaveLength(1);expect(r.plans[0]).toMatchObject({compact:true,provider:"auto"});
});
