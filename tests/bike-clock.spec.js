const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),cases=require("./fixtures/bike-clock.json");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
test("actual Canvas contact plane wraps exactly, preserves real wheel and actor bounds",async({page})=>{
 const r=await page.evaluate(async cases=>{
  const results=[];
  for(const c of cases)for(const [w,h] of [[540,960],[960,540],[540,540]]){
   const parsed=parseSirenaKitResponse(JSON.stringify({scenes:[{layers:[{type:"kit",spec:c.spec}]}]}),{idea:c.idea,style:c.style},w,h,20,"auto"),scene=parsed.scene,q=checkSirenaKitBikeClock(scene,w,h);
   await prepareSirenaVectorArt(scene);checkSirenaRigPreview(scene,w,h,{strict:true});checkSirenaKitComponents(scene,w,h);
   const rig=scene.layers.find(l=>l.rigId),tiles=scene.layers.filter(l=>l.bikeContactPlane),cycle=tiles[0].cycle;
   const cv=document.createElement("canvas");cv.width=w;cv.height=h;const g=cv.getContext("2d",{willReadFrequently:true});
   const sample=seconds=>{g.clearRect(0,0,w,h);for(const l of tiles)drawSirena2DLayer(g,l,seconds/5,w,h,seconds);const data=g.getImageData(0,0,w,h).data;return {hash:cv.toDataURL("image/png"),data};};
   const a=sample(0),b=sample(cycle),before=sample(cycle-1e-5),middle=sample(cycle*.26);let alpha=0,different=0,seam=0;for(let i=3;i<a.data.length;i+=4){if(a.data[i]>0)alpha++;if(Math.abs(a.data[i]-middle.data[i])>10)different++;seam+=Math.abs(a.data[i]-before.data[i]);}
   const bounds=measureSirenaRigBounds(rig,.5,2.5,w,h);
   results.push({env:c.spec.environment.preset,w,h,exact:a.hash===b.hash,alpha,different,seam:seam/(w*h),bounds,q,cycle});
  }
  return results;
 },cases);
 expect(r).toHaveLength(6);
 for(const q of r){expect(q.exact).toBe(true);expect(q.alpha).toBeGreaterThan(300);expect(q.different).toBeGreaterThan(200);expect(q.seam).toBeLessThan(.1);expect(q.bounds.visible).toBe(true);expect(q.bounds.bottom).toBeCloseTo(.79,2);expect(q.q.maxError).toBeLessThan(.003);expect(q.q.maxGap).toBeLessThan(1e-6);}
});
for(const [i,c] of cases.entries())test("actual style card and original model-shaped bike, real Canvas samples: "+c.spec.environment.preset,async({page},info)=>{
 await page.evaluate(c=>{
  window.bikePlans=[];window.bikeDrawn=null;
  window.requestSirenaChatApi=async p=>{window.bikePlans.push({compact:p.compactVideoPlan===true,review:p.videoReview===true,provider:p.requestOptions.provider,message:p.requestMessage||""});return p.videoReview?{reply:JSON.stringify({verdict:"pass",issue:""})}:{reply:JSON.stringify({scenes:[{layers:[{type:"kit",spec:c.spec}]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.runSirenaVideoRender=async args=>{const scene=args.scenes[0],cv=document.createElement("canvas");cv.width=args.width;cv.height=args.height;const g=cv.getContext("2d",{alpha:false}),frames=[],times=[0,.25,.5,.75,.99];await prepareSirenaVectorArt(scene);
   for(const t of times){drawSirenaSceneBackground(g,scene,args.width,args.height);for(const l of scene.layers)drawSirena2DLayer(g,l,t,args.width,args.height,t*scene.duration);frames.push(cv.toDataURL("image/png").split(",")[1]);}
   window.bikeDrawn={frames,times,clock:scene.bikeClock,q:checkSirenaKitBikeClock(scene,args.width,args.height),captions:scene.captions.length};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfFormat").selectOption(c.format);await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.bikeDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.bikeDrawn,plans:window.bikePlans,status:document.getElementById("cfStatus").textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.plans).toHaveLength(2);expect(r.plans[0]).toMatchObject({compact:true,review:false,provider:"auto"});expect(r.plans[1].review).toBe(true);expect(r.plans[0].message).toContain("compact 2D kit selector");expect(r.drawn.captions).toBe(0);expect(r.drawn.q.maxError).toBeLessThan(.003);expect(new Set(r.drawn.frames).size).toBe(5);
 for(let j=0;j<r.drawn.frames.length;j++){const b=Buffer.from(r.drawn.frames[j],"base64");await info.attach("bike-clock-"+j,{body:b,contentType:"image/png"});if(process.env.SIRENA_BIKE_QA_DIR)fs.writeFileSync(path.join(process.env.SIRENA_BIKE_QA_DIR,"new-"+i+"-"+j+".png"),b);}
});
