const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),three=process.env.SIRENA_TEST_THREE_DIR,cases=require("./fixtures/water-pump.json");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());if(three)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);return /^[a-zA-Z0-9._-]+\.js$/.test(n)&&fs.existsSync(path.join(three,n))?r.fulfill({path:path.join(three,n),contentType:"application/javascript"}):r.abort();});await page.goto("/");});
test("water pump exact intent, cycle/locale and no unsupported substitution or external geometry",async({page})=>{
 const r=await page.evaluate(c=>{
 const o={style:"3D Explainer",idea:c.idea,duration:"5 секунд"},s=c.spec,p=(scene,opts=o)=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[5],opts,"3d",540,960).scenes[0].objects[0].family||"raw";}catch(e){return e.message;}};
 return {good:p({objects:[s]}),bad:[p({objects:[{...s,cycles:2}]}),p({objects:[{...s,labels:"ru"}]}),p({objects:[s],camera:{}}),p({objects:[s],caption:"pressure"}),p({objects:[s]},{...o,idea:"Explain a petrol pump"}),p({objects:[{type:"sphere"}]}),p({objects:[s]},{...o,sculptureTextOnly:false})],raw:p({objects:[{type:"box"}]},{...o,idea:"Explain a chair"})};
 },cases[0]);expect(r.good).toBe("waterPump");expect(r.bad.every(x=>x.includes("SIRENA_PUMP"))).toBe(true);expect(r.raw).toBe("raw");
});
for(const c of cases)test("actual style card and mock bounded model -> real labeled water pump WebGL: "+c.spec.labels,async({page},info)=>{
 test.skip(!three,"Pinned Three.js required");
 await page.evaluate(c=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");window.pumpPlans=[];window.pumpDrawn=null;
  window.requestSirenaChatApi=async p=>{window.pumpPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});const wrong=c.spec.labels==="en"&&window.pumpPlans.length===1;return {reply:JSON.stringify({scenes:[{objects:[wrong?{...c.spec,cycles:2}:c.spec]}]}),provider:"qwen"};};
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),gate=await checkSirenaMechanismFraming(scene,360,640),frames=[];
   await renderSirenaThreeSceneFrames([scene],360,640,2,async(i,b)=>{frames.push(btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer()))));});
   window.pumpDrawn={gate,frames,spec:scene.objects[0]};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill("3D Explainer");await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.pumpDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.pumpDrawn,plans:window.pumpPlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.drawn.spec).toEqual(c.spec);expect(r.plans).toHaveLength(c.spec.labels==="en"?2:1);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&p.message.includes(c.idea))).toBe(true);
 expect(r.drawn.gate.some(a=>a.pumpState.stroke==="suction")).toBe(true);expect(r.drawn.gate.some(a=>a.pumpState.stroke==="discharge")).toBe(true);expect(new Set(r.drawn.frames).size).toBeGreaterThan(6);expect(r.text).toContain("ручного водяного насоса");
 for(const i of [0,2,4,6,8,9]){const b=Buffer.from(r.drawn.frames[i],"base64");await info.attach("water-pump-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_PUMP_QA_DIR){fs.mkdirSync(process.env.SIRENA_PUMP_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_PUMP_QA_DIR,c.spec.labels+"-"+i+".jpg"),b);}}
});
