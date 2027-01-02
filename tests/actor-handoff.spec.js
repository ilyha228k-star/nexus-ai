const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path");
const three=process.env.SIRENA_TEST_THREE_DIR,cases=require("./fixtures/actor-handoff.json");
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 if(three)await page.route("**/__sirena_test_three/*",r=>{const n=r.request().url().split("/").at(-1);return /^[a-zA-Z0-9._-]+\.js$/.test(n)&&fs.existsSync(path.join(three,n))?r.fulfill({path:path.join(three,n),contentType:"application/javascript"}):r.abort();});
 await page.goto("/");
});
test("handoff strict plan gate cannot use wrong prop, model-generated external scene, or replace unrelated stories",async({page})=>{
 const r=await page.evaluate(c=>{
  const o={style:c.style,idea:c.idea,duration:"5 секунд"},p=(scene,opts=o,mode="3d")=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[5],opts,mode,540,960).scenes[0].objects[0].type;}catch(e){return e.message;}};
  const s=c.spec;
  return {good:p({objects:[s]}),bad:[p({objects:[{...s,prop:"ball"}]}),p({objects:[{...s,place:"office"}]}),p({objects:[{...s,look:"soft"}]}),p({objects:[{type:"box"}]}),p({objects:[s],camera:{}}),p({objects:[s],caption:"extra"}),p({objects:[s]},{...o,idea:"A player waves"}),p({objects:[s]},{...o,sculptureTextOnly:false})]};
 },cases[0]);expect(r.good).toBe("handoff");expect(r.bad.every(s=>s.includes("SIRENA_HANDOFF"))).toBe(true);
});
for(const c of cases)test("real style card, mock compact model, actual spatial transfer frames: "+c.spec.prop,async({page},info)=>{
 test.skip(!three,"Requires exact local Three.js");
 await page.evaluate(c=>{
  sirenaThreeModulePromise=import("/__sirena_test_three/three.module.js");
  window.handoffPlans=[];window.handoffRendered=null;
  window.requestSirenaChatApi=async p=>{
   window.handoffPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});
   const wrong=c.spec.prop==="book"&&window.handoffPlans.length===1;
   return {reply:JSON.stringify({scenes:[{objects:[wrong?{...c.spec,prop:"ball"}:c.spec]}]}),provider:"qwen"};
  };
  window.runSirenaVideoRender=async args=>{
   const scene=normalizeSirenaThreeScene(args.scenes[0]),gate=await checkSirenaHandoffFraming(scene,360,640),frames=[];
   await renderSirenaThreeSceneFrames([scene],360,640,2,async(i,b)=>{const bytes=new Uint8Array(await b.arrayBuffer());frames.push(btoa(String.fromCharCode(...bytes)));});
   window.handoffRendered={frames,gate,spec:scene.objects[0]};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.handoffRendered||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({render:window.handoffRendered,plans:window.handoffPlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.render,r.status).toBeTruthy();expect(r.render.spec).toEqual(c.spec);expect(r.plans).toHaveLength(c.spec.prop==="book"?2:1);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&p.message.includes(c.idea))).toBe(true);expect(r.text).toContain("Передача предмета");
 expect(r.render.gate[0].owner).toBe(c.spec.giver);expect(r.render.gate.at(-1).owner).not.toBe(c.spec.giver);expect(r.render.gate.every(s=>s.contact<.015)).toBe(true);expect(new Set(r.render.frames).size).toBeGreaterThan(6);
 for(const i of [0,2,4,6,8,9]){const b=Buffer.from(r.render.frames[i],"base64");await info.attach("actual-handoff-"+i,{body:b,contentType:"image/jpeg"});if(process.env.SIRENA_HANDOFF_QA_DIR){fs.mkdirSync(process.env.SIRENA_HANDOFF_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_HANDOFF_QA_DIR,c.spec.prop+"-"+i+".jpg"),b);}}
});
