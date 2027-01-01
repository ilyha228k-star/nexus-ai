const {test,expect}=require("@playwright/test");
const cases=[
 {idea:"Пеликан едет на велосипеде по набережной",style:"2D Cartoon Animation",environment:{preset:"waterfront",palette:"dusk",groundY:.79,parallax:.64},actor:{id:"rider",family:"bicycle",rider:"pelican",motion:"ride",size:.76,x:.44,toX:.55,cadence:1.2}},
 {idea:"A duck walks through a forest",style:"2D Cartoon Animation",environment:{preset:"forest",palette:"mint",groundY:.79,parallax:.45},actor:{id:"walker",family:"bird",variant:"duck",motion:"walk",size:.73,x:.42,toX:.54,cadence:.9}},
 {idea:"A cyclist rides a bicycle on a city street",style:"2D Cartoon Animation",environment:{preset:"street",palette:"daylight",groundY:.79,parallax:.65},actor:{id:"cyclist",family:"bicycle",rider:"human",motion:"ride",size:.76,x:.44,toX:.55,cadence:1.3}},
 {idea:"A parked bicycle in a studio",style:"",environment:{preset:"studio",palette:"storybook",groundY:.79,parallax:0},actor:{id:"parked",family:"bicycle",rider:"none",motion:"park",size:.76,x:.5,toX:.5}}
];
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
test("conservative eligibility preserves unsupported subjects, quoted text, styles and assets for general route",async({page})=>{
 const result=await page.evaluate(()=>{
  const supported=["Пеликан едет на велосипеде по набережной","Утка гуляет по лесу","A cyclist rides a bicycle on a city street","A parked bicycle in a studio","A gull flies over the sea","Птица летит"];
  const unsupported=["A pelican and dog ride a bicycle","A bird walks beside a bicycle","A duck and a pelican fly","A bird rides a red bicycle","A pelican rides a bicycle, then falls into the sea","Human walks through a forest","A boy rides a bicycle","Пеликан едет на велосипеде с надписью «Привет»","A bird rides a bicycle with a logo","A bird flies left through a forest","A bird and bike stand","A bird rides without a bicycle","A bird flies in a forest and city","A bird stands beside a bicycle"];
  return {supported:supported.map(idea=>sirenaKitEligible({idea,style:"2D Cartoon Animation"},{})),unsupported:unsupported.map(idea=>sirenaKitEligible({idea,style:"2D Cartoon Animation"},{})),reference:sirenaKitEligible({idea:supported[0],style:"2D Cartoon Animation"},{attachmentData:[{mime_type:"image/png"}]}),large:sirenaKitEligible({idea:supported[0]}, {largeAttachmentRefs:[{name:"file.png"}]}),story:sirenaKitEligible({idea:supported[0],style:"POV Story Shorts"},{}),motion:sirenaKitEligible({idea:supported[0],style:"Kinetic Typography"}, {})};
 });
 expect(result.supported).toEqual([true,true,true,true,true,true]);
 expect(result.unsupported.every(x=>x===false)).toBe(true);
 expect(result).toMatchObject({reference:false,large:false,story:false,motion:false});
});
for(const c of cases)test("compact actual job, one model plan + existing review, real Canvas: "+c.actor.id,async({page})=>{
 const result=await page.evaluate(async c=>{
  const spec={version:1,duration:5,environment:c.environment,actors:[c.actor]},plan={scenes:[{layers:[{type:"kit",spec}]}],continuity:"short"};
  const out=document.createElement("section"),status=document.createElement("div");document.body.appendChild(out);let requests=[],drawn=null;
  window.requestSirenaChatApi=async r=>{requests.push({review:!!r.videoReview,compact:r.compactVideoPlan===true,provider:r.requestOptions?.provider,message:r.requestMessage||""});return r.videoReview?{reply:JSON.stringify({verdict:"pass",issue:""})}:{reply:JSON.stringify(plan),provider:"qwen",model:"qwen/qwen3.8-27b"};};
  window.handleMultiAiToolRequest=async(event,ctx)=>{
   const args=event.arguments,scene=args.scenes[0],canvas=document.createElement("canvas");canvas.width=args.width;canvas.height=args.height;
   const g=canvas.getContext("2d",{alpha:false});await prepareSirenaVectorArt(scene);
   const frames=[.12,.49,.87].map(t=>{drawSirenaSceneBackground(g,scene,args.width,args.height);for(const layer of scene.layers)drawSirena2DLayer(g,layer,t,args.width,args.height,t*scene.duration);return canvas.toDataURL("image/png");});
   const rig=scene.layers.find(x=>x.rigId===c.actor.id),bounds=measureSirenaRigBounds(rig,.5,2.5,args.width,args.height);
   drawn={rig:rig.rigId,parts:rig.layers.length,visible:bounds.visible,bottom:bounds.bottom,unique:new Set(frames).size,minBytes:Math.min(...frames.map(f=>f.length)),planBytes:JSON.stringify(plan).length};
   throw Error("Test deliberately stops before codec, after actual sampled frames");
  };
  const job=createSirenaVideoJob({idea:c.idea,style:c.style,duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:false},out,status,new AbortController().signal);
  const failure=await job.run({attachmentData:[],largeAttachmentRefs:[]}).catch(e=>e.message);
  return{requests,drawn,review:job.reviewState,template:job.templateDraft,failure};
 },c);
 expect(result.requests).toHaveLength(2);
 expect(result.requests[0]).toMatchObject({review:false,compact:true,provider:"auto"});
 expect(result.requests[0].message).toContain(c.idea);
 expect(result.requests[0].message).toContain("compact 2D kit selector");
 expect(result.requests[0].message).not.toContain("Draw one complete");
 expect(result.requests[1].review).toBe(true);
 expect(result.drawn).toMatchObject({rig:c.actor.id,visible:true,unique:c.actor.motion==="park"?1:3});
 expect(result.drawn.bottom).toBeCloseTo(c.environment.groundY,2);
 expect(result.drawn.minBytes).toBeGreaterThan(15000);
 expect(result.drawn.planBytes).toBeLessThan(550);
 expect(result.review).toBe("pass");expect(result.template).toBe(true);
 expect(result.failure).toContain("Test deliberately stops");
});
test("strict compact descriptor rejects extra, wrong identity/action/location, unsafe data or backwards travel",async({page})=>{
 const result=await page.evaluate(c=>{
  const spec={version:1,duration:5,environment:c.environment,actors:[c.actor]},options={idea:c.idea,style:c.style};
  const check=spec=>{try{parseSirenaKitResponse(JSON.stringify({scenes:[{layers:[{type:"kit",spec}]}]}),options,540,960,20,"auto");return true;}catch(_){return false;}};
  const a=c.actor;
  return {valid:check(spec),extra:check({...spec,actors:[a,{...a,id:"extra"}]}),wrong:check({...spec,actors:[{...a,rider:"duck"}]}),noRider:check({...spec,actors:[{...a,rider:"none"}]}),wrongAction:check({...spec,actors:[{...a,motion:"park",toX:a.x}]}),wrongEnv:check({...spec,environment:{...spec.environment,preset:"forest"}}),backwards:check({...spec,actors:[{...a,x:.55,toX:.44}]}),badGround:check({...spec,actors:[{...a,groundY:.85}]}),script:check({...spec,actors:[{...a,script:"fetch('https://example.com')"}]})};
 },cases[0]);
 expect(result.valid).toBe(true);expect(Object.entries(result).filter(([k])=>k!=="valid").every(([,v])=>!v)).toBe(true);
});
test("legacy complex or quoted 2D request uses existing SVG artist, not compact descriptor",async({page})=>{
 const result=await page.evaluate(async()=>{
  const out=document.createElement("section");document.body.appendChild(out);let requests=[];
  window.requestSirenaChatApi=async r=>{requests.push({message:r.requestMessage,compact:r.compactVideoPlan===true,provider:r.requestOptions.provider});throw Object.assign(Error("test stop"),{status:400});};
  const job=createSirenaVideoJob({idea:'Пеликан едет на велосипеде по набережной с надписью "Привет" и собакой',style:"2D Cartoon Animation",duration:"5 секунд",format:"9:16",voice:false,captions:false},out,document.createElement("div"),new AbortController().signal);
  await job.run({attachmentData:[]}).catch(()=>{});return requests;
 });
 expect(result).toHaveLength(1);expect(result[0]).toMatchObject({compact:false,provider:"groq"});
 expect(result[0].message).toContain("Draw one complete");expect(result[0].message).toContain('"Привет"');
});
