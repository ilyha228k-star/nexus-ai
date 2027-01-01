const {test,expect}=require("@playwright/test");
const path=require("node:path");
const scripts=["sirena-video-quality.js","sirena-video-rig.js","sirena-video-2d-layers.js","sirena-video-render-validation.js","sirena-stick-style.js"];
test.beforeEach(async({page})=>{
 await page.setContent("<!doctype html><canvas></canvas>");
 for(const file of scripts)await page.addScriptTag({path:path.join(__dirname,"../js",file)});
});
test("real scene schema compiles original example in portrait, square and landscape; visible actors and no over-budget nodes",async({page})=>{
 const results=await page.evaluate(()=>{
  return [[540,960],[720,720],[960,540]].map(([w,h])=>{
   const scene=createSirenaStickProgressExample(w,h);
   const normalized=normalizeSirenaVideoRenderArgs({scenes:[scene],width:w,height:h,fps:20,filename:"stick.mp4"});
   checkSirenaRigPreview(normalized.scenes[0],w,h,{strict:true});
   const canvas=document.querySelector("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");
   drawSirenaSceneBackground(ctx,scene,w,h);
   for(const layer of scene.layers)drawSirena2DLayer(ctx,layer,.5,w,h,2.5);
   return {w,h,frames:normalized.frameCount,actors:scene.layers.filter(l=>l.rigId).map(l=>l.rigId),top:scene.layers.length,pixels:ctx.getImageData(0,0,w,h).data.length};
  });
 });
 expect(results).toHaveLength(3);
 for(const r of results){expect(r.frames).toBe(100);expect(r.actors).toEqual(["waiting","doing"]);expect(r.top).toBeLessThan(80);expect(r.pixels).toBe(r.w*r.h*4);}
});
test("all parametric actions keep fixed bones and grounded IK feet across keys and interpolated frames",async({page})=>{
 const stats=await page.evaluate(()=>{
  const results=[];
  for(const [w,h] of [[540,960],[720,720],[960,540]])for(const action of SIRENA_STICK_ACTIONS)for(const face of [-1,1]){
   const ground=.82*h,size=.36,H=size*Math.min(w,h),stroke=.026*H;
   const actor=buildSirenaStickActor({id:"test",x:.5,groundY:.82,size,action,face,steps:3},w,h);
   // Reconstruct transforms with the actual renderer interpolation. Validate
   // joint-to-joint geometry and distance to sole across 101 sample positions.
   let maxBoneError=0,maxFloorGap=0,maxPenetration=0;
   function visit(n,t,parent,out,local=false){
    const p=sirenaRigPose(n,t,t*5,local);if(!p)return;
    const rad=parent.r,dx=p.x*w,dy=p.y*h;
    const world={x:parent.x+Math.cos(rad)*dx-Math.sin(rad)*dy,y:parent.y+Math.sin(rad)*dx+Math.cos(rad)*dy,r:rad+p.rotation*Math.PI/180};
    out[n.name]=world;
    for(const c of n.layers||[])visit(c,t,world,out,true);
   }
   for(let j=0;j<=100;j++){
    const t=j/100,pts={};visit(actor,t,{x:0,y:0,r:0},pts);
    const d=(a,b)=>Math.hypot(pts[a].x-pts[b].x,pts[a].y-pts[b].y);
    for(const prefix of ["far-leg","near-leg"]){
      maxBoneError=Math.max(maxBoneError,Math.abs(d(prefix,prefix+"-knee")-.23*H),Math.abs(d(prefix+"-knee",prefix+"-ankle")-.22*H));
    }
    for(const prefix of ["far-arm","near-arm"]){
      maxBoneError=Math.max(maxBoneError,Math.abs(d(prefix,prefix+"-elbow")-.16*H),Math.abs(d(prefix+"-elbow",prefix+"-hand")-.155*H));
    }
    const lowest=Math.max(pts["far-leg-ankle"].y,pts["near-leg-ankle"].y)+stroke*.5;
    maxFloorGap=Math.max(maxFloorGap,ground-lowest);maxPenetration=Math.max(maxPenetration,lowest-ground);
   }
   results.push({action,face,w,h,maxBoneError,maxFloorGap,maxPenetration,H});
  }
  return results;
 });
 expect(stats).toHaveLength(30);
 console.log("joint/floor max",Math.max(...stats.map(s=>s.maxBoneError)),Math.max(...stats.map(s=>s.maxFloorGap)),Math.max(...stats.map(s=>s.maxPenetration)));
 for(const s of stats){expect(s.maxBoneError).toBeLessThan(.00001);expect(s.maxFloorGap).toBeLessThan(s.H*.035);expect(s.maxPenetration).toBeLessThan(s.H*.035);}
});
test("invalid parametric input fails closed and independent story actors are not forced into the example",async({page})=>{
 const result=await page.evaluate(()=>{
  let rejected=0;
  for(const spec of [{id:"x",x:.5,groundY:.7,action:"evil()"},{id:"<script>",x:.5,groundY:.7},{id:"x",x:.5,groundY:.7,color:"url(https://bad)"},{id:"x",x:.5,groundY:.7,steps:4}]){
   try{buildSirenaStickActor(spec,540,960);}catch{rejected++}
  }
  const independent=buildSirenaStickActor({id:"runner",x:.4,groundY:.85,face:-1,action:"reach",color:"#343434"},540,960);
  const scene={duration:4,background:"#F9F9F9",layers:[independent,sirenaStickTitle("A different idea",540,.5,.18)]};
  return {rejected,frameCount:normalizeSirenaVideoRenderArgs({scenes:[scene],width:540,height:960,fps:20}).frameCount,title:scene.layers[1].text,actors:scene.layers.filter(l=>l.rigId).map(l=>l.rigId)};
 });
 expect(result).toEqual({rejected:4,frameCount:80,title:"A different idea",actors:["runner"]});
});

test("proposed planner adapter reuses stick identity across distinct actions and rejects visual identity drift",async({page})=>{
 const result=await page.evaluate(()=>{
  const base={type:"stickActor",rigId:"hero",x:.25,groundY:.75,size:.34,color:"#343434",action:"hesitate"};
  const one=compileSirenaStickLayers([base],new Map(),540,960);
  const shot1=resolveSirenaRigLayers(one.layers,one.registry,0);
  const two=compileSirenaStickLayers([{type:"stickActor",rigId:"hero",x:.55,groundY:.75,action:"walk",face:-1}],shot1.registry,540,960);
  const shot2=resolveSirenaRigLayers(two.layers,two.registry,4);
  const scene={duration:5,background:"#F7F3EB",layers:shot2.layers};
  normalizeSirenaVideoRenderArgs({scenes:[scene],width:540,height:960,fps:20});
  let drift=false,duplicate=false;
  try{compileSirenaStickLayers([{...base,color:"#D28C34"}],shot2.registry,540,960)}catch{drift=true}
  try{compileSirenaStickLayers([base,base],new Map(),540,960)}catch{duplicate=true}
  return {ids:[shot1.layers[0].rigId,shot2.layers[0].rigId],identity:shot1.layers[0].stickIdentity===shot2.layers[0].stickIdentity,changedPose:JSON.stringify(shot1.layers[0].layers)!==JSON.stringify(shot2.layers[0].layers),registrySize:shot2.registry.size,drift,duplicate};
 });
 expect(result).toEqual({ids:["hero","hero"],identity:true,changedPose:true,registrySize:1,drift:true,duplicate:true});
});
