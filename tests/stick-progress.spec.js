const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),cases=require("./fixtures/stick-progress.json");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
test("strict task contract and actual Canvas result on both responsive layouts",async({page})=>{
 const result=await page.evaluate(cases=>{
  const c=cases[0],s=c.spec,parse=(spec,o={},w=540,h=960,extra={})=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec],...extra}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд",...o},"2d",w,h).scenes[0];}catch(e){return e.message;}};
  const bad=[parse({...s,task:"stackThreeBlocks"}),parse(s,{idea:"A stick figure walks"}),parse(s,{duration:"15 секунд"}),parse(s,{references:["x"]}),parse(s,{stickProgressTextOnly:false}),parse(s,{},540,960,{caption:"extra"}),parse({...s,script:"1"}),parse({type:"rect",w:.3,h:.3})];
  const checks=[];
  for(const c of cases)for(const [w,h] of [[540,960],[540,540],[960,540]])for(const tempo of ["balanced","steady"]){
   const spec={...c.spec,tempo},scene=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec]}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд"},"2d",w,h).scenes[0];
   checkSirenaRigPreview(scene,w,h,{strict:true});const proof=scene.stickProgressProof,[waiting,active]=proof.panels,canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:true}),color=[1,3,5].map(i=>parseInt(spec.palette[2].slice(i,i+2),16));
   function render(t){drawSirenaSceneBackground(ctx,scene,w,h);for(const l of scene.layers)drawSirena2DLayer(ctx,l,t,w,h,t*5);}
   function filled(x,y){const a=ctx.getImageData(Math.round(x),Math.round(y),1,1).data;return Math.abs(a[0]-color[0])+Math.abs(a[1]-color[1])+Math.abs(a[2]-color[2])<12;}
   function state(){return {waiting:waiting.source.map(x=>filled(x,waiting.tableY-waiting.b*.5)),source:active.source.map(x=>filled(x,active.tableY-active.b*.5)),target:[0,1].map(i=>filled(active.target,active.tableY-active.b*(.5+i)))};}
   render(0);const initial=state();render(proof.timing[1]+.02);const middle=state();render(.99);const final=state();checks.push({initial,middle,final,stacked:proof.stacked,layers:scene.layers.length});
  }
  return {bad,checks};
 },cases);
 expect(result.bad.every(x=>typeof x==="string"&&x.includes("SIRENA_STICK_PROGRESS"))).toBe(true);expect(result.checks).toHaveLength(12);
 for(const r of result.checks){expect(r.initial).toEqual({waiting:[true,true],source:[true,true],target:[false,false]});expect(r.middle).toEqual({waiting:[true,true],source:[false,true],target:[true,false]});expect(r.final).toEqual({waiting:[true,true],source:[false,false],target:[true,true]});}
});
for(const [i,c] of cases.entries())test("real style UI, exact mock descriptor, actual Canvas physical progress: "+i,async({page},info)=>{
 await page.evaluate(({c,i})=>{
  window.stickPlans=[];window.stickDrawn=null;
  window.requestSirenaChatApi=async p=>{window.stickPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage,review:p.videoReview});const wrong=i===0&&window.stickPlans.length===1;return {reply:JSON.stringify({scenes:[{layers:[wrong?{...c.spec,task:"stackThreeBlocks"}:c.spec]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.runSirenaVideoRender=async args=>{
   const scene=args.scenes[0],proof=scene.stickProgressProof,canvas=document.createElement("canvas");canvas.width=args.width;canvas.height=args.height;const ctx=canvas.getContext("2d",{alpha:false});
   const [g1,e1,g2,e2]=proof.timing,times=[0,g1+.07,e1+.015,g2+.07,e2+.015,.99],frames=[];
   for(const t of times){drawSirenaSceneBackground(ctx,scene,args.width,args.height);for(const l of scene.layers)drawSirena2DLayer(ctx,l,t,args.width,args.height,t*scene.duration);frames.push(canvas.toDataURL("image/png").split(",")[1]);}
   window.stickDrawn={frames,times,proof,filename:args.filename,captions:scene.captions.length};throw Error("test-only codec interruption");
  };
 },{c,i});
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfFormat").selectOption(i?"16:9":"9:16");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.stickDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.stickDrawn,plans:window.stickPlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.plans).toHaveLength(i?1:2);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&!p.review&&p.message.includes("stickProgress"))).toBe(true);expect(r.drawn.captions).toBe(0);expect(r.drawn.filename).toContain("draft");expect(r.text).toContain("Результат сравнения проверен");expect(new Set(r.drawn.frames).size).toBeGreaterThanOrEqual(5);
 for(let j=0;j<r.drawn.frames.length;j++){const b=Buffer.from(r.drawn.frames[j],"base64");await info.attach("stick-progress-"+j,{body:b,contentType:"image/png"});if(process.env.SIRENA_STICK_PROGRESS_QA_DIR)fs.writeFileSync(path.join(process.env.SIRENA_STICK_PROGRESS_QA_DIR,"case-"+i+"-"+j+".png"),b);}
});
test("wrong task cannot become arbitrary stick sample; invalid retry and cancellation bounded",async({page})=>{
 const r=await page.evaluate(async c=>{
  let calls=0,renders=0;async function run(mode){const controller=new AbortController(),output=document.createElement("div"),status=document.createElement("div");document.body.append(output,status);window.requestSirenaChatApi=async()=>{calls++;if(mode==="cancel")controller.abort();return {reply:JSON.stringify({scenes:[{layers:[{...c.spec,task:"stackThreeBlocks"}]}]}),provider:"qwen"};};window.runSirenaVideoRender=async()=>{renders++;throw Error("unexpected render");};const job=createSirenaVideoJob({style:c.style,idea:c.idea,duration:"5 секунд",quality:"auto",format:"9:16",voice:false,captions:false},output,status,controller.signal);try{await job.run({attachmentData:[]});return "unexpected success";}catch(e){return String(e.message);}}
  const a=await run("invalid"),afterA=calls,b=await run("cancel");return{a,b,afterA,calls,renders};
 },cases[0]);expect(r.a).toContain("SIRENA_STICK_PROGRESS");expect(r.afterA).toBe(2);expect(r.calls).toBe(3);expect(r.renders).toBe(0);expect(r.b).not.toBe("unexpected success");
});
