const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),cases=require("./fixtures/interface-flow.json");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
test("strict exact role copy, actual measured viewport and legacy routing",async({page})=>{
 const r=await page.evaluate(cases=>{
  const parse=(spec,c,extra={},opts={})=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec],...extra}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд",...opts},"2d",540,960).scenes[0];}catch(e){return e.message;}};
  const c=cases[0],s=c.spec;
  const bad=[parse({...s,copy:s.copy.slice().reverse()},c),parse({...s,copy:[...s.copy.slice(0,4),"Added"]},c),parse({...s,script:"1"},c),parse(s,c,{caption:"extra"}),parse(s,c,{}, {references:["x"]}),parse(s,c,{}, {idea:"Show an app, tap an option"}),parse({type:"rect",w:.2,h:.2},c),parse({...s,layout:"split"},c)];
  const checks=[];
  for(const c of cases)for(const [w,h] of [[540,960],[540,540],[960,540]])for(const composition of ["card","stack"])for(const motion of ["slide","rise"])for(const layout of c.style==="App Promos"?["phone"]:["panel","split"]){
   const spec={...c.spec,layout,composition,motion},scene=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec]}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд"},"2d",w,h).scenes[0],ctx=document.createElement("canvas").getContext("2d");
   checks.push({compiled:scene.interfaceFlowCompiled,fit:scene.layers.filter(l=>l.type==="text").every(l=>layoutSirenaMotionText(ctx,l,w,h).fits&&layoutSirenaMotionText(ctx,l,w,h).lines.join(" ")===l.text)});
  }
  return {good:parse(s,c).interfaceFlowCompiled,checks,bad};
 },cases);expect(r.good).toBe(true);expect(r.bad.every(x=>typeof x==="string"&&x.includes("SIRENA_INTERFACE_FLOW"))).toBe(true);expect(r.checks).toHaveLength(36);expect(r.checks.every(x=>x.compiled&&x.fit)).toBe(true);
});
for(const c of cases)test("real style card, mock exact flow, real Canvas three states: "+c.spec.layout,async({page},info)=>{
 await page.evaluate(c=>{
  window.flowPlans=[];window.flowDrawn=null;
  window.requestSirenaChatApi=async p=>{window.flowPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage});const wrong=c.spec.layout==="phone"&&window.flowPlans.length===1;return {reply:JSON.stringify({scenes:[{layers:[wrong?{...c.spec,copy:c.spec.copy.slice().reverse()}:c.spec]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.runSirenaVideoRender=async args=>{
   const scene=args.scenes[0],p=scene.interfaceFlowProof,canvas=document.createElement("canvas");canvas.width=args.width;canvas.height=args.height;const ctx=canvas.getContext("2d",{alpha:false});
   const times=[(p.stages[0].entry+p.taps[0])/2,p.taps[0],(p.stages[1].entry+p.taps[1])/2,p.taps[1],(p.stages[2].entry+scene.duration)/2,scene.duration-.01],frames=[],visible=[];
   for(const t of times){drawSirenaSceneBackground(ctx,scene,args.width,args.height);for(const l of scene.layers)drawSirena2DLayer(ctx,l,t/scene.duration,args.width,args.height,t);frames.push(canvas.toDataURL("image/png").split(",")[1]);
    visible.push(scene.layers.filter(l=>l.type==="text"&&sirenaRigPose(l,t/scene.duration,t)?.opacity>.99).map(l=>l.text));
   }
   window.flowDrawn={frames,visible,times,proof:p,compiled:scene.interfaceFlowCompiled,labels:scene.layers.filter(l=>l.type==="text").map(l=>({text:l.text,size:layoutSirenaMotionText(ctx,l,args.width,args.height).size,lines:layoutSirenaMotionText(ctx,l,args.width,args.height).lines})),layers:scene.layers.length};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.flowDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.flowDrawn,plans:window.flowPlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.plans).toHaveLength(c.spec.layout==="phone"?2:1);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&p.message.includes(JSON.stringify(c.spec.copy)))).toBe(true);expect(r.drawn.compiled).toBe(true);expect(r.text).toContain("Два действия проверены");
 const copy=c.spec.copy;expect(r.drawn.visible).toEqual([copy.slice(0,2),copy.slice(0,2),copy.slice(2,4),copy.slice(2,4),[copy[4]],[copy[4]]]);expect(r.drawn.labels.map(l=>l.lines.join(" "))).toEqual(copy);expect(new Set(r.drawn.frames).size).toBeGreaterThanOrEqual(5);
 for(let i=0;i<r.drawn.frames.length;i++){const b=Buffer.from(r.drawn.frames[i],"base64");await info.attach("interface-flow-"+i,{body:b,contentType:"image/png"});if(process.env.SIRENA_FLOW_QA_DIR){fs.mkdirSync(process.env.SIRENA_FLOW_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_FLOW_QA_DIR,c.spec.layout+"-"+i+".png"),b);}}
});
test("impossible reading zero calls, invalid response bounded and cancellation never reaches renderer",async({page})=>{
 const r=await page.evaluate(async c=>{
  let calls=0,renders=0,controller;const run=async(idea,mode)=>{
   controller=new AbortController();const out=document.createElement("div"),status=document.createElement("div");document.body.append(out,status);
   window.requestSirenaChatApi=async()=>{calls++;if(mode==="cancel")controller.abort();return {reply:JSON.stringify({scenes:[{layers:[mode==="invalid"?{...c.spec,copy:c.spec.copy.slice().reverse()}:c.spec]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
   window.runSirenaVideoRender=async()=>{renders++;throw Error("should not render");};
   const job=createSirenaVideoJob({style:c.style,idea,duration:"5 секунд",quality:"auto",format:"9:16",voice:false,captions:false},out,status,controller.signal);
   try{await job.run({attachmentData:[]});return "unexpected success";}catch(e){return String(e.message);}
  };
  const long='Screen "This is an unusually lengthy initial heading", tap "Long first action", screen "This is an equally long second heading", tap "Second action", result "Another rather long message".';
  const a=await run(long,"invalid"),afterA=calls,b=await run(c.idea,"invalid"),afterB=calls,cancel=await run(c.idea,"cancel");
  return {a,afterA,b,afterB,cancel,calls,renders};
 },cases[1]);expect(r.a).toContain("не успевает читаться");expect(r.afterA).toBe(0);expect(r.b).toContain("SIRENA_INTERFACE_FLOW");expect(r.afterB).toBe(2);expect(r.calls).toBe(3);expect(r.renders).toBe(0);expect(r.cancel).not.toBe("unexpected success");
});
