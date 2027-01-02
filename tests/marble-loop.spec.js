const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),cases=require("./fixtures/marble-loop.json"),pinned=process.env.SIRENA_TEST_THREE_DIR;
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 if(pinned)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);if(/^[\w.-]+\.js$/.test(n)&&fs.existsSync(path.join(pinned,n)))return r.fulfill({path:path.join(pinned,n),contentType:"application/javascript"});return r.abort();});
 await page.goto("/");
});
test("strict marble loop parser preserves count, single geometry, original existing sculpture route",async({page})=>{
 const r=await page.evaluate(cases=>{
  const c=cases[0],s=c.spec,parse=(x,o={},extra={})=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[x],...extra}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд",...o},"3d",360,640).scenes[0];}catch(e){return e.message;}};
  const bad=[parse({...s,count:3}),parse(s,{idea:"A spiral ribbon"}),parse(s,{duration:"15 секунд"}),parse(s,{references:["x"]}),parse(s,{marbleTextOnly:false}),parse(s,{}, {camera:{}}),parse(s,{}, {objects:[s,s]}),parse({...s,extra:"1"}),parse({type:"sphere",position:[0,1,0]})];
  const good=parse(s),normalized=normalizeSirenaThreeScene(good),again=normalizeSirenaThreeScene(normalized);
  return {bad,good:good.objects[0],studio:again.environment.studioPreset,camera:again.camera,caption:again.captions.length,legacy:parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[{type:"box",position:[0,1,0]}]}]}),[5],{style:c.style,idea:"simple rotating product box",duration:"5 секунд"},"3d",360,640).scenes[0].objects[0].type};
 },cases);
 expect(r.bad.every(x=>typeof x==="string"&&x.includes("SIRENA_MARBLE_LOOP"))).toBe(true);expect(r.good).toEqual(cases[0].spec);expect(r.studio).toBe("product");expect(r.camera).toBe(null);expect(r.caption).toBe(0);expect(r.legacy).toBe("box");
});
test("actual WebGL pixel seam and visible painted bands, 3D studio geometry and cleanup",async({page},info)=>{
 test.skip(!pinned,"Pinned Three.js required");test.setTimeout(90000);
 const r=await page.evaluate(async cases=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");const THREE=await loadSirenaThree(),res=[];
  for(const c of cases){
   const w=360,h=640,renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(w,h,false);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.outputColorSpace=THREE.SRGBColorSpace;
   const scene=new THREE.Scene();scene.background=new THREE.Color("#26333b");scene.fog=new THREE.Fog("#26333b",25,90);
   const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:"#26333b",roughness:.88,metalness:.02}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
   const studio=createSirenaStudioKit(THREE,renderer,scene,{preset:"product",quality:"draft",radius:4.5,center:[0,1,0]});
   const root=createSirenaMarbleLoop(THREE,c.spec);scene.add(root);const {layout,balls}=root.userData.marbleLoop,camera=new THREE.PerspectiveCamera(39,w/h,.1,1000),canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const g=canvas.getContext("2d",{willReadFrequently:true}),frames=[];
   const capture=t=>{updateSirenaMarbleLoop(THREE,root,t);applySirenaMarbleLoopCamera(THREE,camera,c.spec,layout,t);renderer.render(scene,camera);g.drawImage(renderer.domElement,0,0);return {pix:g.getImageData(0,0,w,h).data,png:canvas.toDataURL("image/png").split(",")[1]};};
   try{
    const a=capture(0),mid=capture(.25),b=capture(1);let seam=0,delta=0;for(let i=0;i<a.pix.length;i+=4){for(let j=0;j<3;j++){seam+=Math.abs(a.pix[i+j]-b.pix[i+j]);delta+=Math.abs(a.pix[i+j]-mid.pix[i+j]);}}
    // Same sphere relative camera and centre, with actual mesh orientations
    // from two real loop phases, isolates painted-band visual rotation.
    const isolated=balls[0].clone(),q0=sirenaMarbleLoopPose(THREE,c.spec,layout,0,0).orientation,q1=sirenaMarbleLoopPose(THREE,c.spec,layout,.125,0).orientation;
    root.visible=false;isolated.position.set(0,.85,0);scene.add(isolated);const cc=new THREE.PerspectiveCamera(34,w/h,.1,100);cc.position.set(0,1.30,1.5);cc.lookAt(isolated.position);
    const close=q=>{isolated.quaternion.copy(q);renderer.render(scene,cc);g.drawImage(renderer.domElement,0,0);return {pix:g.getImageData(0,0,w,h).data,png:canvas.toDataURL("image/png").split(",")[1]};};
    const x=close(q0),y=close(q1);let bands=0,n=0;for(let yy=260;yy<380;yy++)for(let xx=120;xx<240;xx++){const k=(yy*w+xx)*4;for(let j=0;j<3;j++){bands+=Math.abs(x.pix[k+j]-y.pix[k+j]);n++;}}
    isolated.removeFromParent();root.visible=true;
    res.push({count:c.spec.count,environment:studio.environmentReady,seam:seam/(w*h*3),delta:delta/(w*h*3),bands:bands/n,frames:[a.png,mid.png,b.png,x.png,y.png]});
   }finally{canvas.width=canvas.height=1;studio.dispose();disposeSirenaThreeTree(scene);renderer.dispose();renderer.forceContextLoss();}
  }
  return res;
 },cases);
 for(const c of r){expect(c.environment).toBe(true);expect(c.seam).toBeLessThan(.02);expect(c.delta).toBeGreaterThan(.5);expect(c.bands).toBeGreaterThan(3);expect(c.frames[0]).toEqual(c.frames[2]);for(let i=0;i<c.frames.length;i++){const b=Buffer.from(c.frames[i],"base64");await info.attach("marble-seam-"+c.count+"-"+i,{body:b,contentType:"image/png"});if(process.env.SIRENA_MARBLE_QA_DIR)fs.writeFileSync(path.join(process.env.SIRENA_MARBLE_QA_DIR,"seam-"+c.count+"-"+i+".png"),b);}}
 if(process.env.SIRENA_MARBLE_QA_DIR)fs.writeFileSync(path.join(process.env.SIRENA_MARBLE_QA_DIR,"seam-metrics.json"),JSON.stringify(r.map(({frames,...rest})=>rest),null,2));
});
for(const c of cases)test("real style card, mock model, actual WebGL frame path: "+c.spec.count,async({page},info)=>{
 test.skip(!pinned,"Pinned Three.js required");test.setTimeout(120000);
 await page.evaluate(c=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");window.marblePlans=[];window.marbleDrawn=null;
  window.requestSirenaChatApi=async p=>{window.marblePlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage,review:p.videoReview});const wrong=c.spec.count===4&&window.marblePlans.length===1;return {reply:JSON.stringify({scenes:[{objects:[wrong?{...c.spec,count:3}:c.spec]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),frames=[],toBase64=b=>new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result.split(",")[1]);f.onerror=j;f.readAsDataURL(b);});
   await renderSirenaThreeSceneFrames([scene],360,640,1,async(i,b)=>{frames.push(await toBase64(b));},null,new AbortController().signal);
   window.marbleDrawn={frames,object:scene.objects[0],filename:args.filename,captions:scene.captions.length};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.marbleDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.marbleDrawn,plans:window.marblePlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.plans).toHaveLength(c.spec.count===4?2:1);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&!p.review&&p.message.includes("marbleLoop"))).toBe(true);expect(r.drawn.object).toEqual(c.spec);expect(r.drawn.captions).toBe(0);expect(r.drawn.filename).toContain("draft");expect(r.text).toContain("Цикл проверен");expect(new Set(r.drawn.frames).size).toBe(5);
 for(let i=0;i<r.drawn.frames.length;i++){const b=Buffer.from(r.drawn.frames[i],"base64");await info.attach("marble-loop-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_MARBLE_QA_DIR)fs.writeFileSync(path.join(process.env.SIRENA_MARBLE_QA_DIR,"loop-"+c.spec.count+"-"+i+".jpg"),b);}
});
test("bad count cannot become arbitrary sculpture; bounded retry and cancellation",async({page})=>{
 const r=await page.evaluate(async c=>{
  let calls=0,renders=0;async function run(mode){const controller=new AbortController(),output=document.createElement("div"),status=document.createElement("div");document.body.append(output,status);window.requestSirenaChatApi=async()=>{calls++;if(mode==="cancel")controller.abort();return {reply:JSON.stringify({scenes:[{objects:[{...c.spec,count:3}]}]}),provider:"qwen"};};window.runSirenaVideoRender=async()=>{renders++;throw Error("unexpected render");};const job=createSirenaVideoJob({style:c.style,idea:c.idea,duration:"5 секунд",quality:"auto",format:"9:16",voice:false,captions:false},output,status,controller.signal);try{await job.run({attachmentData:[]});return "unexpected success";}catch(e){return String(e.message);}}
  const a=await run("invalid"),afterA=calls,b=await run("cancel");return{a,b,afterA,calls,renders};
 },cases[0]);expect(r.a).toContain("SIRENA_MARBLE_LOOP");expect(r.afterA).toBe(2);expect(r.calls).toBe(3);expect(r.renders).toBe(0);expect(r.b).not.toBe("unexpected success");
});
