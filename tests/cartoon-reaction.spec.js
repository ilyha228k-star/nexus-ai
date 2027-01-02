const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path"),cases=require("./fixtures/cartoon-reaction.json");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
test("strict exact event route, raster component checks in three aspect ratios",async({page})=>{
 const r=await page.evaluate(async cases=>{
  const parse=(spec,c,w=540,h=960,extra={},opts={})=>{try{return parseSirenaShotPlan(JSON.stringify({scenes:[{layers:[spec],...extra}]}),[5],{style:c.style,idea:c.idea,duration:"5 секунд",...opts},"2d",w,h).scenes[0];}catch(e){return e.message;}};
  const c=cases[0],s=c.spec,bad=[parse({...s,bird:"gull"},c),parse({...s,reaction:"delight"},c),parse({...s,script:"1"},c),parse(s,c,540,960,{caption:"extra"}),parse(s,c,540,960,{}, {references:["x"]}),parse(s,c,540,960,{}, {idea:"A duck walks through a forest"}),parse({type:"rect",w:.2,h:.2},c)];
  const checks=[];
  for(const c of cases)for(const [w,h] of [[540,960],[540,540],[960,540]])for(const framing of ["medium","wide"]){
   const scene=parse({...c.spec,framing},c,w,h);
   if(typeof scene==="string")throw Error(scene);
   await prepareSirenaVectorArt(scene);
   const p=scene.cartoonReactionProof,canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d",{willReadFrequently:true});
   const mask=(roles,t)=>{ctx.clearRect(0,0,w,h);for(const l of scene.layers.filter(l=>roles.includes(l.reactionRole)))drawSirena2DLayer(ctx,l,t,w,h,t*5);const data=ctx.getImageData(0,0,w,h).data,b={left:w,right:-1,top:h,bottom:-1,count:0};for(let i=0;i<data.length;i+=4)if(data[i+3]>128){const x=(i/4)%w,y=Math.floor(i/4/w);b.left=Math.min(x,b.left);b.right=Math.max(x,b.right);b.top=Math.min(y,b.top);b.bottom=Math.max(y,b.bottom);b.count++;}return {b,data};};
   const feet=mask(["feet"],0),base=mask(["neutralFace"],p.first-.02),emote=mask(["reactionFace"],p.reactPeak),before=mask(["reactionFace"],p.first),after=mask(["reactionFace"],p.settle);
   let faceDelta=0;for(let i=0;i<base.data.length;i+=4)if(base.data[i+3]>128||emote.data[i+3]>128){if(Math.abs(base.data[i+3]-emote.data[i+3])>60||Math.abs(base.data[i]-emote.data[i])>30||Math.abs(base.data[i+1]-emote.data[i+1])>30)faceDelta++;}
   const body=mask(["body"],p.reactPeak),head=mask(["headBase"],p.reactPeak);
   let joined=0;for(let i=3;i<body.data.length;i+=4)if(body.data[i]>128&&head.data[i]>128)joined++;
   const balls=p.contacts.map(t=>mask(["ball"],t).b),air=mask(["ball"],(p.contacts[0]+p.contacts[1])/2).b;
   const floor=p.G/p.H*h;
   checks.push({floor,feet:feet.b.bottom,ball:balls.map(b=>b.bottom),air:air.bottom,joined,faceDelta,before:before.b.count,after:after.b.count,faceCount:emote.b.count,visible:[feet.b,base.b,emote.b,head.b,body.b,...balls,air].every(b=>b.left>0&&b.right<w-1&&b.top>0&&b.bottom<h-1),separated:balls.every(b=>b.left>emote.b.right+2)});
  }
  return {bad,checks};
 },cases);
 expect(r.bad.every(x=>typeof x==="string"&&x.includes("SIRENA_CARTOON_REACTION"))).toBe(true);expect(r.checks).toHaveLength(12);
 for(const c of r.checks){expect(c.visible).toBe(true);expect(c.separated).toBe(true);expect(Math.abs(c.feet-c.floor)).toBeLessThan(5);expect(c.ball.every(b=>Math.abs(b-c.floor)<4)).toBe(true);expect(c.air).toBeLessThan(c.floor-30);expect(c.joined).toBeGreaterThan(30);expect(c.faceDelta).toBeGreaterThan(100);expect(c.before).toBe(0);expect(c.after).toBe(0);expect(c.faceCount).toBeGreaterThan(600);}
});
for(const c of cases)test("actual style card, mock one event, real Canvas: "+c.spec.bird,async({page},info)=>{
 await page.evaluate(c=>{
  window.reactionPlans=[];window.reactionDrawn=null;
  window.requestSirenaChatApi=async p=>{window.reactionPlans.push({compact:p.compactVideoPlan,provider:p.requestOptions.provider,message:p.requestMessage,review:p.videoReview});const wrong=c.spec.bird==="duck"&&window.reactionPlans.length===1;return {reply:JSON.stringify({scenes:[{layers:[wrong?{...c.spec,reaction:"delight"}:c.spec]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.runSirenaVideoRender=async args=>{
   const scene=args.scenes[0],p=scene.cartoonReactionProof,canvas=document.createElement("canvas");canvas.width=args.width;canvas.height=args.height;const ctx=canvas.getContext("2d",{alpha:false});await prepareSirenaVectorArt(scene);
   const times=[.08,p.first,p.reactPeak,(p.contacts[0]+p.contacts[1])/2,p.contacts[2],.94],frames=[];
   for(const t of times){drawSirenaSceneBackground(ctx,scene,args.width,args.height);for(const l of scene.layers)drawSirena2DLayer(ctx,l,t,args.width,args.height,t*scene.duration);frames.push(canvas.toDataURL("image/png").split(",")[1]);}
   window.reactionDrawn={frames,times,proof:p,layers:scene.layers.length,captions:scene.captions.length};throw Error("test-only codec interruption");
  };
 },c);
 await page.locator('[data-view="animationsView"]').click();await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(c.style);await page.locator("#cfStyleGrid .cf-style-card").click();
 await page.locator("#cfDuration").selectOption("5 секунд");await page.locator("#cfQuality").selectOption("auto");await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();await page.locator("#cfPrompt").fill(c.idea);await page.locator("#cfCreate").click();
 await page.waitForFunction(()=>!!window.reactionDrawn||document.getElementById("cfStatus").textContent.includes("Не удалось"),{},{timeout:90000});
 const r=await page.evaluate(()=>({drawn:window.reactionDrawn,plans:window.reactionPlans,status:document.getElementById("cfStatus").textContent,text:document.body.textContent}));
 expect(r.drawn,r.status).toBeTruthy();expect(r.plans).toHaveLength(c.spec.bird==="duck"?2:1);expect(r.plans.every(p=>p.compact&&p.provider==="auto"&&!p.review&&p.message.includes("cartoonReaction"))).toBe(true);expect(r.drawn.proof.bird).toBe(c.spec.bird);expect(r.drawn.proof.expression).toBe(c.spec.reaction);expect(r.drawn.captions).toBe(0);expect(r.text).toContain("Реакция проверена");expect(new Set(r.drawn.frames).size).toBeGreaterThanOrEqual(5);
 for(let i=0;i<r.drawn.frames.length;i++){const b=Buffer.from(r.drawn.frames[i],"base64");await info.attach("cartoon-reaction-"+i,{body:b,contentType:"image/png"});if(process.env.SIRENA_REACTION_QA_DIR){fs.mkdirSync(process.env.SIRENA_REACTION_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.SIRENA_REACTION_QA_DIR,c.spec.bird+"-"+i+".png"),b);}}
});
test("invalid response bounded, cancellation never reaches renderer",async({page})=>{
 const r=await page.evaluate(async c=>{
  let calls=0,renders=0;
  async function run(mode){const controller=new AbortController(),out=document.createElement("div"),status=document.createElement("div");document.body.append(out,status);
   window.requestSirenaChatApi=async()=>{calls++;if(mode==="cancel")controller.abort();return {reply:JSON.stringify({scenes:[{layers:[{...c.spec,reaction:"delight"}]}]}),provider:"qwen",model:"qwen/qwen3.8-27b"};};
   window.runSirenaVideoRender=async()=>{renders++;throw Error("unexpected render");};
   const job=createSirenaVideoJob({style:c.style,idea:c.idea,duration:"5 секунд",quality:"auto",format:"9:16",voice:false,captions:false},out,status,controller.signal);
   try{await job.run({attachmentData:[]});return "unexpected success";}catch(e){return String(e.message);}
  }
  const a=await run("invalid"),afterA=calls,b=await run("cancel");return{a,b,afterA,calls,renders};
 },cases[0]);expect(r.a).toContain("SIRENA_CARTOON_REACTION");expect(r.afterA).toBe(2);expect(r.calls).toBe(3);expect(r.renders).toBe(0);expect(r.b).not.toBe("unexpected success");
});
