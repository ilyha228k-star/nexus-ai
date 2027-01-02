const {test,expect}=require("@playwright/test");
const fs=require("node:fs");
const cases=[
 {slug:"kinetic",style:"Kinetic Typography",idea:'Show exactly "Make room." then "Think further." in a bold typography animation.',spec:{type:"motionDesign",v:1,phrases:["Make room.","Think further."],palette:["#14252d","#f8faf9","#c8ef69"],align:"left",layout:"poster",motion:"rise",accent:[1]}},
 {slug:"keynote",style:"SaaS / Keynote Motion",idea:'Show a task dashboard, click "Approve" to show "Approved".',spec:{type:"interfaceDesign",v:1,title:"Review queue",rows:["Draft","Approve","Archive"],select:1,result:"Approved",palette:["#17242c","#f6f3ed","#24323b","#135a58"],layout:"split",motion:"tap"}}
];
for(const c of cases)test("mock model plan through real native UI H264: "+c.slug,async({page},info)=>{
 test.setTimeout(240_000);
 const inference=[],ffmpeg=[],errors=[];
 await page.route("https://**",r=>{const url=r.request().url();if(/\/(chat|multi-chat)(-stream)?(\?|$)/.test(url))inference.push(url);if(/ffmpeg/.test(url))ffmpeg.push(url);return r.abort();});
 await page.setViewportSize({width:390,height:844});page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/");
 const usable=await page.evaluate(async()=>Boolean(await sirenaNativePrepare({width:540,height:960,fps:20,frameCount:100,highQuality:false},[{mode:"2d"}])));
 test.skip(!usable,"Browser AVC encoder unavailable");
 await page.evaluate(c=>{
  const reply=JSON.stringify({scenes:[{layers:[c.spec]}],continuity:"selected style"});
  window.nativePlanCalls=[];window.nativeResult=null;
  window.requestSirenaChatApi=async p=>{window.nativePlanCalls.push({message:p.requestMessage,compact:p.compactVideoPlan,provider:p.requestOptions.provider,retry:p.videoPlanRetry});return {reply,provider:"qwen",model:"qwen/qwen3.8-27b"}};
  const real=window.runSirenaVideoRender;
  window.runSirenaVideoRender=async(...args)=>{
   const result=await real(...args);window.nativeResult={encoder:result.encoder,frames:result.frames,duration:result.duration,bytes:result.bytes,preferNative:args[3]?.preferNative};
   return result;
  };
 },c);
 await page.locator("#menuBtn").click();await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();
 await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.selectOption("#cfDuration","5 секунд");await page.selectOption("#cfQuality","auto");await page.uncheck("#cfVoice");await page.uncheck("#cfCaptions");
 await page.fill("#cfPrompt",c.idea);await page.locator("#cfCreate").click({timeout:30000});
 const artifact=page.locator("#cfSessionOutput video").last();
 await expect(artifact).toBeVisible({timeout:190000});
 const actual=await page.evaluate(()=>({plan:window.nativePlanCalls,result:window.nativeResult,status:document.getElementById("cfStatus").textContent}));
 expect(actual.plan).toHaveLength(1);expect(actual.plan[0]).toMatchObject({compact:true,provider:"auto",retry:false});
 expect(actual.plan[0].message).toContain(c.idea);
 expect(actual.result).toMatchObject({encoder:"webcodecs",frames:100,duration:5,preferNative:true});
 expect(actual.result.bytes).toBeGreaterThan(1000);
 const meta=await artifact.evaluate(v=>new Promise((resolve,reject)=>{const read=()=>resolve({duration:v.duration,width:v.videoWidth,height:v.videoHeight});if(v.readyState>=1)read();else{v.addEventListener("loadedmetadata",read,{once:true});v.addEventListener("error",reject,{once:true});}}));
 expect(meta).toEqual({duration:5,width:540,height:960});
 const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#cfSessionOutput a[download]").last().click()]);
 expect(download.suggestedFilename()).toBe("sirena.mp4");
 await download.saveAs(info.outputPath(c.slug+".mp4"));
 expect(fs.readFileSync(info.outputPath(c.slug+".mp4")).toString("ascii",4,8)).toBe("ftyp");
 await info.attach(c.slug+"-actual-UI-codec",{path:info.outputPath(c.slug+".mp4"),contentType:"video/mp4"});
 expect(inference).toEqual([]);expect(ffmpeg).toEqual([]);expect(errors).toEqual([]);
});
