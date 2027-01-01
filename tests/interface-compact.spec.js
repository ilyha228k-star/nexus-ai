const {test,expect}=require("@playwright/test");
const cases=[
 {style:"SaaS / Keynote Motion",idea:'Show a task dashboard, click "Approve" to show "Approved".',spec:{type:"interfaceDesign",v:1,title:"Review queue",rows:["Draft", "Approve","Archive"],select:1,result:"Approved",palette:["#17242c","#f6f3ed","#24323b","#135a58"],layout:"split",motion:"tap"}},
 {style:"App Promos",idea:'Покажи экран приложения, нажми «Сохранить» и покажи «Сохранено».',spec:{type:"interfaceDesign",v:1,title:"Мои заметки",rows:["Сегодня","Сохранить"],select:1,result:"Сохранено",palette:["#b9d8cd","#1e342d","#fff9e4","#b7ec83"],layout:"phone",motion:"reveal"}},
 {style:"SaaS / Keynote Motion",idea:'Show a simple interface; select "Focus" to show "Focus on".',spec:{type:"interfaceDesign",title:"Workspace",rows:["Notifications","Focus"],select:1,result:"Focus on",palette:["#dce8ee","#24354c","#eef8ff","#ffd990"],layout:"panel",motion:"tap"}}
];
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
for(const c of cases)test("model-selected compact interface, actual UI and renderer: "+c.spec.layout,async({page},info)=>{
 const reply=JSON.stringify({scenes:[{layers:[c.spec]}],continuity:"same palette"});
 expect(Buffer.byteLength(reply)).toBeLessThan(480);
 await page.evaluate(reply=>{
  window.plans=[];window.drawn=null;
  window.requestSirenaChatApi=async p=>{window.plans.push({message:p.requestMessage,compact:p.compactVideoPlan,provider:p.requestOptions.provider,retry:p.videoPlanRetry});return {reply,provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.runSirenaVideoRender=async args=>{
   const scene=args.scenes[0],canvas=document.createElement("canvas");canvas.width=args.width;canvas.height=args.height;const ctx=canvas.getContext("2d",{alpha:false});
   const frames=[.10,.40,.51,.85].map(t=>{drawSirenaSceneBackground(ctx,scene,args.width,args.height);for(const l of scene.layers)drawSirena2DLayer(ctx,l,t,args.width,args.height,t*scene.duration);return canvas.toDataURL("image/png");});
   window.drawn={frames,compiled:scene.interfaceDesignCompiled,unique:new Set(frames).size,texts:scene.layers.filter(l=>l.type==="text").map(l=>l.text),layers:scene.layers.length};
   throw Error("test-only codec interception");
  };
 },reply);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.drawn||document.getElementById("cfStatus").textContent.includes("Не удалось"));
 const r=await page.evaluate(()=>({plans:window.plans,drawn:window.drawn,status:document.getElementById("cfStatus").textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.plans).toHaveLength(1);expect(r.plans[0]).toMatchObject({compact:true,provider:"auto",retry:false});
 expect(r.plans[0].message).toContain(c.idea);expect(r.plans[0].message).toContain("interfaceDesign");expect(r.drawn.compiled).toBe(true);
 expect(r.drawn.unique).toBe(4);expect([...new Set(r.drawn.texts)]).toEqual([c.spec.title,...c.spec.rows.slice(0,c.spec.select+1),c.spec.result,...c.spec.rows.slice(c.spec.select+1)]);
 for(const i of [0,3]){const buffer=Buffer.from(r.drawn.frames[i].split(",")[1],"base64");await info.attach("actual-render-"+i,{body:buffer,contentType:"image/png"});if(process.env.SIRENA_INTERFACE_QA_DIR){const fs=require("node:fs/promises");await fs.mkdir(process.env.SIRENA_INTERFACE_QA_DIR,{recursive:true});await fs.writeFile(require("node:path").join(process.env.SIRENA_INTERFACE_QA_DIR,c.spec.layout+"-"+i+".png"),buffer);}}
});
test("strict descriptor rejects missing copy, arbitrary code, blank/low-contrast UI and mismatched styles",async({page})=>{
 const r=await page.evaluate(({style,idea,spec})=>{
 const parse=(s,opts={},extra=[])=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[s,...extra]}]}),[5],{style,idea,duration:"5 секунд",...opts},"2d",540,960).scenes[0].interfaceDesignCompiled||"raw";}catch(e){return e.message;}};
 return {valid:parse(spec),copy:parse({...spec,result:"Done"}),bad:parse({...spec,script:"fetch()"}),url:parse({...spec,title:"https://evil.example"}),markup:parse({...spec,title:"<svg>"}),contrast:parse({...spec,palette:["#17242c","#f6f3ed","#f6f3ed","#135a58"]}),select:parse({...spec,select:8}),same:parse({...spec,result:"Approve"}),other:parse(spec,{style:"App Promos"}),mixed:parse(spec,{},[{type:"rect",w:.1,h:.1}]),refs:parse(spec,{references:["my reference"]}),complex:parse(spec,{idea:"Select an app option, show a chart and photo."})};
 },cases[0]);expect(r.valid).toBe(true);for(const key of Object.keys(r).filter(k=>k!=="valid"))expect(r[key],key).toContain("SIRENA_MOTION_LAYOUT");
});
test("legacy and reference requests stay ordinary; actual compiled mobile and split text fits portrait, square and landscape",async({page})=>{
 const r=await page.evaluate(cases=>{
 const frames=cases.flatMap(c=>[[540,960],[540,540],[960,540]].map(([w,h])=>{const scene=parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[c.spec]}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд"},"2d",w,h).scenes[0];const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");return {fit:scene.layers.filter(l=>l.type==="text").every(l=>layoutSirenaMotionText(ctx,l,w,h).fits),compiled:scene.interfaceDesignCompiled};}));
 const opts={style:"App Promos",idea:"Show an app screen and tap a setting."};
 const raw=[{type:"rect",x:.5,y:.5,w:.6,h:.7,color:"#222"},{type:"circle",x:.3,y:.3,r:.03,color:"#fff"},{type:"rect",x:.5,y:.7,w:.2,h:.1,color:"#fff"},{type:"text",text:"A real app",x:.5,y:.5,w:.5,h:.2,fontSize:.07,fromX:.45,toX:.5,color:"#fff"}];
 return {frames,raw:parseSirenaShotPlan(JSON.stringify({scenes:[{layers:raw}]}),[5],opts,"2d",540,960).scenes[0].layers.length,normal:sirenaInterfaceCompactEligible(opts,5),long:sirenaInterfaceCompactEligible(opts,30),attachment:sirenaInterfaceCompactEligible(opts,5,{attachmentData:[{}]}),reference:sirenaInterfaceCompactEligible({...opts,references:["original screen"]},5),logo:sirenaInterfaceCompactEligible({...opts,style:"Logo Reveals"},5),static:sirenaInterfaceCompactEligible({...opts,idea:"Static app screen, select."},5)};
 },cases);
 expect(r.frames.every(f=>f.fit&&f.compiled)).toBe(true);expect(r.raw).toBe(4);expect(r.normal).toBe(true);for(const k of ["long","attachment","reference","logo","static"])expect(r[k],k).toBe(false);
});
