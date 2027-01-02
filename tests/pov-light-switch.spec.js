const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),three=process.env.SIRENA_TEST_THREE_DIR,cases=require("./fixtures/pov-light-switch.json");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());if(three)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);return /^[a-zA-Z0-9._]+\.js$/.test(n)&&fs.existsSync(path.join(three,n))?r.fulfill({path:path.join(three,n),contentType:"application/javascript"}):r.abort();});await page.goto("/");});
test("only exact authored first-person light action accepted, wrong room and extra scene fields rejected",async({page})=>{
 const r=await page.evaluate(c=>{
 const o={style:"POV Story Shorts",idea:c.idea,duration:"5 секунд"},s=c.spec,p=(scene,opts=o,mode="3d")=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[5],opts,mode,540,960).scenes[0].objects[0].type;}catch(e){return e.message;}};
 return {good:p({objects:[s]}),bad:[p({objects:[{...s,setting:"office"}]}),p({objects:[s],camera:{}}),p({objects:[s],caption:"extra"}),p({objects:[s]},{...o,idea:"3D POV: open a door"}),p({objects:[{type:"box"}]}),p({objects:[s]},{...o,sculptureTextOnly:false})],raw:p({objects:[{type:"box"}]},{...o,idea:"3D POV: a city"})};
 },cases[0]);expect(r.good).toBe("povLightSwitch");expect(r.bad.every(x=>x.includes("SIRENA_POV_LIGHT"))).toBe(true);expect(r.raw).toBe("box");
});
for(const c of cases)test("actual POV style card mock compact model -> actual first-person light change: "+c.spec.setting,async({page},info)=>{
 test.skip(!three,"Pinned Three.js required");
 await page.evaluate(c=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");window.lightPlans=[];window.lightDrawn=null;
  window.requestSirenaChatApi=async p=>{window.lightPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});const wrong=c.spec.setting==="home"&&window.lightPlans.length===1;return {reply:JSON.stringify({scenes:[{objects:[wrong?{...c.spec,setting:"office"}:c.spec]}]}),provider:"qwen"};};
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),gate=await checkSirenaPovLightFraming(scene,360,640),frames=[];
   await renderSirenaThreeSceneFrames([scene],360,640,3,async(i,b)=>{frames.push(btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer()))));});
   // Controlled illumination QA, same final camera and geometry for both
   // samples. This is test evidence only, never a generated clip.
   const THREE=await loadSirenaThree(),spec=scene.objects[0],world=new THREE.Scene(),object=createSirenaPovLight(THREE,spec),camera=createSirenaPovLightCamera(THREE,spec,360,640);
   world.add(object);world.background=new THREE.Color("#ddd9d0");
   const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(360,640,false);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.outputColorSpace=THREE.SRGBColorSpace;
   let lightProof;
   try{
    updateSirenaPovLight(THREE,object,camera,spec,1,scene.duration);
    const a=object.userData.povSwitch,canvas=document.createElement("canvas");canvas.width=360;canvas.height=640;const ctx=canvas.getContext("2d",{willReadFrequently:true});
    const points=[];
    for(const x of [-1.55,-1.40,-1.25,-1.10,-.95,-.80,-.65])for(const y of [1.10,1.20,1.38,1.49,1.58,1.68]){
      const q=new THREE.Vector3(x,y,-2.94),v=q.clone().project(camera),px=Math.round((v.x*.5+.5)*360),py=Math.round((.5-v.y*.5)*640);
      if(px<10||px>350||py<10||py>630)continue;
      const ray=new THREE.Raycaster(camera.position,q.clone().sub(camera.position).normalize(),.055,camera.position.distanceTo(q)+.02),hit=ray.intersectObject(object,true).find(h=>{for(let p=h.object;p;p=p.parent)if(!p.visible)return false;return true;});
      if(hit?.object?.name==="front plaster wall")points.push({x,y,px,py});
    }
    const read=()=>{renderer.render(world,camera);ctx.drawImage(renderer.domElement,0,0);const values=points.map(p=>{const bytes=ctx.getImageData(p.px-3,p.py-3,7,7).data;let sum=0;for(let i=0;i<bytes.length;i+=4)sum+=.2126*bytes[i]+.7152*bytes[i+1]+.0722*bytes[i+2];return sum/49;});return {values,image:canvas.toDataURL("image/jpeg",.90).split(",")[1]};};
    a.light.intensity=0;a.wallLight.intensity=0;a.globeMaterial.emissiveIntensity=0;const off=read();
    a.light.intensity=SIRENA_POV_LIGHT_POWER.main;a.wallLight.intensity=SIRENA_POV_LIGHT_POWER.wall;a.globeMaterial.emissiveIntensity=SIRENA_POV_LIGHT_POWER.emissive;const on=read();
    lightProof={points,off,on,delta:on.values.map((v,i)=>v-off.values[i])};
   }finally{disposeSirenaPovCorridor(object);renderer.dispose();renderer.forceContextLoss();}
   window.lightDrawn={gate,frames,spec:scene.objects[0],lightProof};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill("POV Story Shorts");await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.lightDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.lightDrawn,plans:window.lightPlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.drawn.spec).toEqual(c.spec);expect(r.plans).toHaveLength(c.spec.setting==="home"?2:1);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&p.message.includes(c.idea))).toBe(true);expect(r.text).toContain("включение лампы");
 expect(r.drawn.gate[0].light).toBe(0);expect(r.drawn.gate.at(-1).light).toBeGreaterThan(1.74);expect(r.drawn.gate.some(a=>a.pressed>.99&&a.contact)).toBe(true);expect(new Set(r.drawn.frames).size).toBeGreaterThan(9);
 expect(r.drawn.lightProof.points.length).toBeGreaterThan(2);expect(r.drawn.lightProof.delta.filter(d=>d>8).length).toBeGreaterThan(2);
 for(const state of ["off","on"]){const b=Buffer.from(r.drawn.lightProof[state].image,"base64");await info.attach("same-camera-"+state,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_LIGHT_QA_DIR){fs.mkdirSync(process.env.SIRENA_LIGHT_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_LIGHT_QA_DIR,c.spec.setting+"-controlled-"+state+".jpg"),b);}}
 if(process.env.SIRENA_LIGHT_QA_DIR)fs.writeFileSync(path.join(process.env.SIRENA_LIGHT_QA_DIR,c.spec.setting+"-luminance.json"),JSON.stringify({points:r.drawn.lightProof.points,delta:r.drawn.lightProof.delta},null,2));
 for(const i of [0,3,6,7,9,10,12,14]){const b=Buffer.from(r.drawn.frames[i],"base64");await info.attach("pov-light-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_LIGHT_QA_DIR){fs.mkdirSync(process.env.SIRENA_LIGHT_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_LIGHT_QA_DIR,c.spec.setting+"-"+i+".jpg"),b);}}
});
