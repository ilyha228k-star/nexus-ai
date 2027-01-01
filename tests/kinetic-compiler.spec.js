const {test,expect}=require("@playwright/test");
const cases=[
 {idea:'Show exactly "Make room." then "Think further." in a bold typography animation.',spec:{type:"motionDesign",v:1,phrases:["Make room.","Think further."],palette:["#14252d","#f8faf9","#c8ef69"],align:"left",layout:"poster",motion:"rise",accent:[1]}},
 {idea:'Покажи дословно «Сначала слушай.» затем «Потом говори.»',spec:{type:"motionDesign",phrases:["Сначала слушай.","Потом говори."],palette:["#f3f0e8","#263740","#00634f"],align:"right",layout:"replace",motion:"pop",accent:[0]}},
 {idea:'Static poster: use exactly "Pause." and "Breathe."',spec:{type:"motionDesign",phrases:["Pause.","Breathe."],palette:["#24203b","#fff8ec","#ffc59a"],align:"center",layout:"stack",motion:"none",accent:[1]}}
];
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
for(const [index,c] of cases.entries())test("real UI compact plan and actual Canvas frames, mock provider "+(index+1),async({page},testInfo)=>{
 const reply=JSON.stringify({scenes:[{layers:[c.spec]}],continuity:"selected palette"});
 expect(Buffer.byteLength(reply)).toBeLessThan(450);
 await page.evaluate(reply=>{
  window.plans=[];window.drawn=null;
  window.requestSirenaChatApi=async payload=>{window.plans.push({message:payload.requestMessage,compact:payload.compactVideoPlan,videoPlan:payload.videoPlan,count:payload.videoSceneCount,retry:payload.videoPlanRetry,provider:payload.requestOptions.provider});return {reply,provider:"qwen",model:"qwen/qwen3.8-27b"};};
  // Only the media transport is intercepted. The exact parsed/compiled scene
  // reaches the actual Canvas renderer; no placeholder MP4 is sent to the UI.
  window.runSirenaVideoRender=async args=>{
   const scene=args.scenes[0],canvas=document.createElement("canvas");canvas.width=args.width;canvas.height=args.height;const ctx=canvas.getContext("2d",{alpha:false});
   const frames=[.17,.43,.77,.96].map(t=>{drawSirenaSceneBackground(ctx,scene,args.width,args.height);for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,t,args.width,args.height,t*scene.duration);return canvas.toDataURL("image/png");});
   window.testFrames=frames;
   window.drawn={compiled:scene.motionDesignCompiled,texts:scene.layers.filter(x=>x.type==="text").map(x=>x.text),colors:scene.layers.filter(x=>x.type==="text").map(x=>x.color),layers:scene.layers.length,align:scene.layers.filter(x=>x.type==="text").map(x=>x.textAlign),frames:frames.map(f=>({length:f.length,tail:f.slice(-60)})),unique:new Set(frames).size};
   throw Error("Test-only codec interception after real frame sampling");
  };
 },reply);
 await page.locator('[data-view="animationsView"]').click();
 await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill("Kinetic Typography");await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();
 await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.drawn||document.getElementById("cfStatus").textContent.includes("Не удалось"));
 expect(await page.evaluate(()=>({drawn:!!window.drawn,status:document.getElementById("cfStatus").textContent})), "actual job should reach renderer").toMatchObject({drawn:true});
 const result=await page.evaluate(()=>({plans:window.plans,drawn:window.drawn}));
 expect(result.plans).toHaveLength(1);expect(result.plans[0]).toMatchObject({compact:true,videoPlan:true,count:1,retry:false,provider:"auto"});
 expect(result.plans[0].message).toContain("motionDesign");expect(result.plans[0].message).toContain(c.idea);
 expect(result.plans[0].message).not.toContain("layers 10–18");expect(result.plans[0].message.length).toBeLessThan(1700);
 expect(result.drawn.compiled).toBe(true);expect(result.drawn.texts).toEqual(c.spec.phrases);expect(result.drawn.align.every(a=>a===c.spec.align)).toBe(true);
 expect(result.drawn.colors).toEqual(c.spec.phrases.map((_,i)=>c.spec.palette[c.spec.accent.includes(i)?2:1]));
 expect(result.drawn.layers).toBe(c.spec.phrases.length+3);expect(result.drawn.frames.every(f=>f.length>20000)).toBe(true);
 if(c.spec.motion==="none")expect(result.drawn.unique).toBe(1);else expect(result.drawn.unique).toBeGreaterThan(1);
 const sampled=await page.evaluate(()=>window.testFrames);
 for(const i of [0,3])await testInfo.attach("actual-compiled-frame-"+i,{body:Buffer.from(sampled[i].split(",")[1],"base64"),contentType:"image/png"});
});
test("compact descriptor guards malformed or malicious data and preserves explicit text",async({page})=>{
 const result=await page.evaluate(base=>{
  const options={style:"Kinetic Typography",idea:'Use exactly "Make room." then "Think further."',duration:"5 секунд",quality:"auto"};
  const tryParse=(spec,opts=options,extra=[])=>{try{const scene=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec,...extra]}]}),[5],opts,"2d",540,960).scenes[0];return {ok:true,texts:scene.layers.filter(l=>l.type==="text").map(l=>l.text)};}catch(error){return {ok:false,error:error.message};}};
  return {
   valid:tryParse(base),
   unknown:tryParse({...base,script:"fetch('example')"}),
   url:tryParse({...base,phrases:["https://example.com","Think further."]}),
   markup:tryParse({...base,phrases:["<script>bad</script>","Think further."]}),
   contrast:tryParse({...base,palette:["#ffffff","#ffffff","#ffc59a"]}),
   accent:tryParse({...base,accent:[1,1]}),
   copy:tryParse({...base,phrases:["Make some room.","Think further."]}),
   none:tryParse({...base,motion:"none"}),
   staticWrong:tryParse(base,{...options,idea:"Static title"}),
   other:tryParse(base,{...options,style:"App Promos"}),
   mixed:tryParse(base,options,[{type:"circle",r:.1}]),
   regular:tryParse({type:"text",text:"Normal text",x:.5,y:.5,w:.7,h:.2,fontSize:.12,color:"#fff",fromX:.4,toX:.5}, {...options,idea:"Original text motion"})
  };
 },cases[0].spec);
 expect(result.valid).toEqual({ok:true,texts:cases[0].spec.phrases});
 for(const key of ["unknown","url","markup","contrast","accent","copy","none","staticWrong","other","mixed"])expect(result[key].error,key).toContain("SIRENA_MOTION_LAYOUT");
 expect(result.regular.ok).toBe(true);
});
test("descriptor works in landscape and square without synthetic words or layout clipping",async({page})=>{
 const result=await page.evaluate(spec=>[[960,540],[540,540],[540,960]].map(([width,height])=>{
  const scene=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec]}]}),[5],{style:"Kinetic Typography",idea:"Original typography",duration:"5 секунд",quality:"auto"},"2d",width,height).scenes[0];
  return {text:scene.layers.filter(l=>l.type==="text").map(l=>l.text),compiled:scene.motionDesignCompiled};
 }),cases[0].spec);
 expect(result.every(x=>x.compiled&&JSON.stringify(x.text)===JSON.stringify(cases[0].spec.phrases))).toBe(true);
});
