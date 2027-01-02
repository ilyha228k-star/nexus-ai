const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path");
const three=process.env.SIRENA_TEST_THREE_DIR;
const cases=[
 {idea:"A person is surprised by a bouncing ball.",spec:{type:"toonBeat",actorId:"hero",event:"ballBounce",side:"left",view:"full",appearance:{skin:"#dba47d",shirt:"#d27b51",pants:"#354b63",hair:"#534036",accent:"#d7c490",outfit:"hoodie"},propColor:"#e7ad42",stage:["#b9d7db","#94abb1"]}},
 {idea:"На голову человека падает шляпа.",spec:{type:"toonBeat",actorId:"hero2",event:"hatFall",side:"right",view:"wide",appearance:{skin:"#a76f4b",shirt:"#537f9c",pants:"#343f58",hair:"#372923",accent:"#d1bc90",outfit:"casual"},propColor:"#bb503e",stage:["#d8c4d9","#ae9bb8"]}}
];
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 if(three)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);return /^[a-zA-Z0-9._-]+\.js$/.test(n)&&fs.existsSync(path.join(three,n))?r.fulfill({path:path.join(three,n),contentType:"application/javascript"}):r.abort();});
 await page.goto("/");
});
test("narrow exact comedic requests only, no substitution and literal 2D/complex/reference routes remain legacy",async({page})=>{
 const r=await page.evaluate(({idea,spec})=>{
  const opts={style:"Toon Stories",idea,duration:"5 секунд"},parse=(scene,o=opts,mode="3d")=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[5],o,mode,540,960).scenes[0].objects?.[0]?.type||"2d";}catch(e){return e.message;}};
  const negatives=["A person is surprised by a bouncing ball and a dog","A person is surprised by a bouncing ball in the kitchen","A person catches a ball","A person is surprised by a red bouncing ball","A 2D person is surprised by a bouncing ball","A hat falls onto a car","A hat falls onto a person holding a gun"];
  return {contract:sirenaToonContract(opts),negative:negatives.map(idea=>sirenaToonContract({...opts,idea})),long:sirenaToonContract({...opts,duration:"30 секунд"}),ref:sirenaToonContract({...opts,references:["x"]}),attachment:sirenaToonContract({...opts,sculptureTextOnly:false}),wrong:parse({objects:[{...spec,event:"hatFall"}]}),bad:parse({objects:[{...spec,script:"alert()"}]}),contrast:parse({objects:[{...spec,propColor:spec.stage[0]}]}),other:parse({objects:[spec]},{...opts,style:"3D Explainer"}),legacy:parse({layers:[{type:"circle",x:.5,y:.5,r:.2,color:"#fff"}]},{...opts,idea:"Original elaborate cartoon"}, "2d")};
 },cases[0]);
 expect(r.contract).toEqual({event:"ballBounce"});expect(r.negative.every(x=>x===null)).toBe(true);expect(r.long).toBeNull();expect(r.ref).toBeNull();expect(r.attachment).toBeNull();expect(r.legacy).toBe("2d");for(const k of ["wrong","bad","contrast","other"])expect(r[k]).toContain("SIRENA_TOON_PLAN");
});
for(const c of cases)test("mock planner and actual 3D toon gag frames: "+c.spec.event,async({page},info)=>{
 test.skip(!three,"Requires local exact Three.js");
 const r=await page.evaluate(async({idea,spec})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const out=document.createElement("section");document.body.appendChild(out);let drawn=null;
  const requests=[],reply=JSON.stringify({scenes:[{objects:[spec]}],continuity:"same hero"});
  window.requestSirenaChatApi=async p=>{requests.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});return {reply,provider:"qwen"};};
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),THREE=await loadSirenaThree(),s=scene.objects[0],root=createSirenaToonBeat(THREE,s),d=root.userData.toon,samples=[];
   for(const t of [0,.15,.35,.42,.53,.65,.82,1]){
    updateSirenaToonBeat(THREE,root,s,t,scene.duration);
    const sole=d.actor.userData.actor.legs.map(l=>new THREE.Box3().setFromObject(l.ankle,true).min.y);
    const head=d.actor.userData.actor.head.localToWorld(new THREE.Vector3(0,.575,0)),pos=d.prop.position;
    samples.push({t,prop:pos.toArray(),head:head.toArray(),reaction:root.userData.toonReaction,anticipation:root.userData.toonAnticipation,sole,actor:d.actor.position.toArray()});
   }
   let meshes=0,triangles=0;root.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.getAttribute("position").count)/3;}});disposeSirenaThreeTree(root);
   const gate=await checkSirenaToonFraming(scene,360,640),frames=[];
   await renderSirenaThreeSceneFrames([scene],360,640,1,async(i,b)=>{const bytes=new Uint8Array(await b.arrayBuffer());frames.push(btoa(String.fromCharCode(...bytes)));});
   drawn={samples,frames,gate,meshes,triangles,actor:s};throw Error("test-only codec interception");
  };
  const job=createSirenaVideoJob({style:"Toon Stories",idea,duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:false},out,document.createElement("div"),new AbortController().signal);
  try{await job.run({attachmentData:[]});}catch(e){if(!drawn)throw e;}
  return {drawn,requests,status:out.textContent};
 },c);
 expect(r.drawn,r.status).toBeTruthy();expect(r.requests).toHaveLength(1);expect(r.requests[0]).toMatchObject({compact:true,provider:"auto"});expect(r.requests[0].message).toContain(c.idea);
 const d=r.drawn;expect(d.actor).toEqual(c.spec);expect(d.gate).toHaveLength(8);expect(d.samples.every(s=>s.sole.every(y=>Math.abs(y)<.018))).toBe(true);expect(d.samples[0].reaction).toBe(0);expect(Math.max(...d.samples.map(s=>s.reaction))).toBeGreaterThan(.7);expect(d.samples.at(-1).reaction).toBeLessThan(.1);expect(Math.max(...d.samples.map(s=>s.anticipation))).toBeGreaterThan(.2);expect(d.samples.every(s=>s.actor[1]===0)).toBe(true);
 if(c.spec.event==="ballBounce"){expect(d.samples.find(s=>s.t===.42).prop[1]).toBeCloseTo(.27,6);expect(d.samples.find(s=>s.t===.65).prop[1]).toBeCloseTo(.27,6);expect(d.samples.at(-1).prop[1]).toBeCloseTo(.27,6);expect(d.samples.every(s=>Math.abs(s.prop[0])>=1.08-1e-6)).toBe(true);}
 else {expect(d.samples[0].prop[1]).toBeGreaterThan(d.samples.at(-1).prop[1]);for(const s of d.samples.filter(s=>s.t>=.53))expect(s.prop.every((v,i)=>Math.abs(v-s.head[i])<1e-6)).toBe(true);}
 expect(new Set(d.frames).size).toBeGreaterThan(3);expect(d.meshes).toBeLessThan(64);expect(d.triangles).toBeLessThan(34000);
 for(const i of [0,2,3,4]){const b=Buffer.from(d.frames[i],"base64");await info.attach("actual-toon-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_TOON_QA_DIR){fs.mkdirSync(process.env.SIRENA_TOON_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_TOON_QA_DIR,c.spec.event+"-"+i+".jpg"),b);}}
});
test("real Toon Stories style card routes exact gag to compact planner and 3D renderer",async({page})=>{
 test.skip(!three,"Requires local Three.js");
 await page.evaluate(c=>{
   sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
   window.toonPlans=[];window.toonRendered=null;
   window.requestSirenaChatApi=async p=>{window.toonPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});return {reply:JSON.stringify({scenes:[{objects:[c.spec]}]}),provider:"qwen"};};
   window.runSirenaVideoRender=async args=>{window.toonRendered=args.scenes[0].objects.map(o=>o.type);throw Error("only test interruption");};
 },cases[0]);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill("Toon Stories");await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(cases[0].idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.toonRendered||document.getElementById("cfStatus").textContent.includes("Не удалось"));
 const r=await page.evaluate(()=>({render:window.toonRendered,plans:window.toonPlans,status:document.getElementById("cfStatus").textContent}));
 expect(r.render,r.status).toEqual(["toonBeat"]);expect(r.plans).toHaveLength(1);expect(r.plans[0]).toMatchObject({compact:true,provider:"auto"});
});
