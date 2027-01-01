const {test,expect}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
const three=process.env.SIRENA_TEST_THREE_DIR;
const cases=[
 {idea:"Show how two gears mesh and turn in opposite directions.",spec:{type:"mechanism",family:"gearTrain",mechanismId:"gears",teeth:[12,24],palette:["#d6a653","#398ca3","#314553"],drive:"cw",speed:.4,view:"oblique",labels:"en"}},
 {idea:"Покажи как работают три шестерёнки.",spec:{type:"mechanism",family:"gearTrain",mechanismId:"train",teeth:[20,12,16],palette:["#e77955","#6f9e9a","#536474"],drive:"ccw",speed:.3,view:"front",labels:"ru"}},
 {idea:"Explain how a simple gear train works.",spec:{type:"mechanism",family:"gearTrain",mechanismId:"demo",teeth:[16,20],palette:["#9bc4de","#d6804f","#607b87"],drive:"ccw",speed:.6,view:"front",labels:"none"}}
];
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 if(three)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);return /^[a-zA-Z0-9._-]+\.js$/.test(n)&&fs.existsSync(path.join(three,n))?r.fulfill({path:path.join(three,n),contentType:"application/javascript"}):r.abort();});
 await page.goto("/");
});
test("only narrow generic gear concepts use the kit; other topics and unsafe or exact requests stay legacy",async({page})=>{
 const r=await page.evaluate(({idea,spec})=>{
  const opts={style:"3D Explainer",idea,duration:"5 секунд"},parse=(o,s=spec)=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[s]}]}),[5],o,"3d",540,960).scenes[0].objects[0].family||"raw";}catch(e){return e.message;}};
  const negatives=["Explain a pump","Show gears in a blender","Show three gears for a rifle","Explain two gears using exact 24 teeth","Show two gears and a belt","Show two gears with a red casing","Show a clock gear train","Show two gears with a ratio of 1:2"];
  return {positive:sirenaGearMechanismEligible(opts),negative:negatives.map(idea=>sirenaGearMechanismEligible({...opts,idea})),wrong:parse({...opts,idea:"Explain a pump"}),extra:parse(opts,{...spec,script:"alert(1)"}),bad:parse(opts,{...spec,teeth:[13,24]}),number:parse(opts,{...spec,teeth:[12,16,20]}),palette:parse(opts,{...spec,palette:["#fff111","#fff111","#333333"]}),long:sirenaGearMechanismEligible({...opts,duration:"30 секунд"}),reference:sirenaGearMechanismEligible({...opts,references:["real image"]}),raw:parse({...opts,idea:"Explain a pump"},{type:"box"})};
 },cases[0]);
 expect(r.positive).toBe(true);expect(r.negative.every(x=>!x)).toBe(true);expect(r.long).toBe(false);expect(r.reference).toBe(false);expect(r.raw).toBe("raw");
 for(const k of ["wrong","extra","bad","number","palette"])expect(r[k],k).not.toBe("gearTrain");
});
for(const c of cases)test("mock actual planner -> real Three.js rendered frames: "+c.spec.mechanismId,async({page},info)=>{
 test.skip(!three,"Requires exact local Three.js package");
 const result=await page.evaluate(async({idea,spec})=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  const requests=[],reply=JSON.stringify({scenes:[{objects:[spec]}],continuity:"same gear train"}),out=document.createElement("section");
  document.body.appendChild(out);
  let drawn=null;
  window.requestSirenaChatApi=async p=>{requests.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});return {reply,provider:"qwen"};};
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),THREE=await loadSirenaThree(),m=scene.objects[0],root=createSirenaMechanicalObject(THREE,m),a=root.userData.mechanism,angles=[],positions=[];
   for(const t of [0,.23,.71]){updateSirenaMechanism(root,m,t,scene.duration);angles.push(a.rotors.map(o=>o.rotation.z));positions.push(a.rotors.map(o=>o.position.toArray()));}
   const expected=angles[1].map((v,i)=>(v-angles[0][i])/(angles[1][0]-angles[0][0]));
   const g=sirenaGearLayout(m.teeth),centered=g.centers.slice(1).every((x,i)=>Math.abs(x-g.centers[i]-(g.radii[i]+g.radii[i+1]))<1e-8);
   let meshes=0,triangles=0,valid=true;root.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.getAttribute("position").count)/3;valid&&=[...o.geometry.getAttribute("position").array].every(Number.isFinite);}});
   disposeSirenaThreeTree(root);
   // Actual production Three.js renderer, sampled at one frame per second;
   // no MP4/codec pass. Full engine ground/shadows/studio/callouts.
   const frames=[];await renderSirenaThreeSceneFrames([scene],360,640,1,async(i,b)=>{const bytes=new Uint8Array(await b.arrayBuffer());frames.push(btoa(String.fromCharCode(...bytes)));});
   drawn={frames,expected,centered,positions,meshes,triangles,valid,teeth:m.teeth};
   throw Error("test-only codec interception");
  };
  const job=createSirenaVideoJob({style:"3D Explainer",idea,duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:false},out,document.createElement("div"),new AbortController().signal);
  try{await job.run({attachmentData:[]});}catch(error){if(!drawn)throw error;}
  return {drawn,requests,status:out.textContent};
 },c);
 expect(result.drawn,result.status).toBeTruthy();expect(result.requests).toHaveLength(1);expect(result.requests[0]).toMatchObject({compact:true,provider:"auto"});expect(result.requests[0].message).toContain(c.idea);expect(result.requests[0].message).toContain("gearTrain");
 const d=result.drawn;expect(d.centered&&d.valid).toBe(true);expect(d.teeth).toEqual(c.spec.teeth);expect(d.positions.every(x=>JSON.stringify(x)===JSON.stringify(d.positions[0]))).toBe(true);
 d.expected.forEach((r,i)=>expect(r).toBeCloseTo((i%2?-1:1)*d.teeth[0]/d.teeth[i],6));
 expect(d.meshes).toBeLessThan(28);expect(d.triangles).toBeLessThan(14000);expect(new Set(d.frames).size).toBeGreaterThan(2);
 for(const i of [0,2,4]){const b=Buffer.from(d.frames[i],"base64");await info.attach("actual-gear-frame-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_GEAR_QA_DIR){fs.mkdirSync(process.env.SIRENA_GEAR_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_GEAR_QA_DIR,c.spec.mechanismId+"-"+i+".jpg"),b);}}
});
