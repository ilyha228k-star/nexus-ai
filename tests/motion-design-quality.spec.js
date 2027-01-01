const {test,expect}=require("@playwright/test");
const crypto=require("node:crypto");
const fs=require("node:fs/promises");
const path=require("node:path");
const {makeMotionDemo}=require("./fixtures/motion-design-authored.cjs");
test.beforeEach(async({page})=>{await page.route("https://**",r=>r.abort());await page.goto("/");});
test("motion styles are explicitly 2D, other catalog routing remains unchanged",async({page})=>{
 const modes=await page.evaluate(()=>["Kinetic Typography","SaaS / Keynote Motion","App Promos","Logo Reveals","3D Explainer","Ricks Clips Style","2D Cartoon Animation"].map(style=>sirenaContentMode({style,idea:"A product introduction"})));
 expect(modes).toEqual(["2d","2d","2d","2d","3d","mixed","2d"]);
});
test("measured text boxes preserve long words and hard line breaks with no silent truncation",async({page})=>{
 const result=await page.evaluate(()=>{
  const testText="СУПЕРСЛОВОБЕЗПРОБЕЛОВ\nВторая строка";
  const raw={duration:4,layers:[{type:"text",x:.5,y:.5,w:.75,h:.35,text:testText,fontSize:.22,color:"#fff",keys:[{t:0,opacity:0},{t:.2,opacity:1},{t:1,opacity:1}],easing:"smooth"}]};
  const read=(w,h,quality)=>{const scene=parseSirenaShotPlan(JSON.stringify({scenes:[raw]}),[4],{style:"Kinetic Typography",idea:testText,quality},"2d",w,h).scenes[0];const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d"),layout=layoutSirenaMotionText(ctx,scene.layers[0],w,h);return {lines:layout.lines,fit:layout.fits,size:layout.size,mark:scene.layers[0].motionDesign,w:layout.paintWidth,limit:layout.boxWidth};};
  return {auto:read(540,960,"auto"),fhd:read(1080,1920,"fullhd30")};
 });
 for(const mode of [result.auto,result.fhd]){
  expect(mode.fit).toBe(true);expect(mode.mark).toBe(true);expect(mode.w).toBeLessThanOrEqual(mode.limit+.2);
  expect(mode.lines.join("").replace(/\s/g,"")).toBe("СУПЕРСЛОВОБЕЗПРОБЕЛОВВтораястрока");
 }
 expect(result.fhd.size/result.auto.size).toBeGreaterThan(1.8);
});
test("quality gate rejects impossible text, entirely cropped text, static motion and meaningless UI",async({page})=>{
 const result=await page.evaluate(()=>{
  const text={type:"text",text:"A readable heading",x:.5,y:.5,w:.80,h:.15,fontSize:.12,color:"#fff",keys:[{t:0,opacity:0},{t:.2,opacity:1},{t:1,opacity:1}]};
  const parse=(layers,style,idea="Motion")=>{try{parseSirenaShotPlan(JSON.stringify({scenes:[{duration:4,layers}]}),[4],{style,idea,quality:"auto"},"2d",540,960);return "ok";}catch(e){return e.message;}};
  return {tiny:parse([{...text,w:.02,h:.02}],"Kinetic Typography"),cropped:parse([{...text,x:1.5}],"Kinetic Typography"),static:parse([{...text,keys:undefined}],"Kinetic Typography"),ui:parse([text],"App Promos"),still:parse([{...text,keys:undefined}],"Kinetic Typography","Static title"),logo:parse([{type:"rect",x:.5,y:.5,w:.2,h:.12,color:"#fff",fromRotation:0,toRotation:20}],"SaaS / Keynote Motion","Reveal my logo"),other:parse([{...text,x:1.5,keys:undefined}],"2D Cartoon Animation")};
 });
 expect(result.tiny).toContain("SIRENA_MOTION_LAYOUT");expect(result.cropped).toContain("SIRENA_MOTION_LAYOUT");expect(result.static).toContain("SIRENA_MOTION_LAYOUT");expect(result.ui).toContain("SIRENA_MOTION_LAYOUT");
 expect(result.still).toBe("ok");expect(result.logo).toBe("ok");expect(result.other).toBe("ok");
});
for(const style of ["Kinetic Typography","SaaS / Keynote Motion","App Promos"]){
 test("authored original motion study parses and draws distinct real frames: "+style,async({page},testInfo)=>{
  const data=await page.evaluate(({scene,style})=>{
   const w=540,h=960,parsed=parseSirenaShotPlan(JSON.stringify({scenes:[scene]}),[4],{style,idea:"Original authored design study",quality:"auto"},"2d",w,h).scenes[0];
   const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d",{alpha:false});
   const frames=[];
   for(const t of [.22,.48,.86]){
    drawSirenaSceneBackground(ctx,parsed,w,h);
    for(const layer of parsed.layers)drawSirena2DLayer(ctx,layer,t,w,h,t*parsed.duration);
    frames.push(canvas.toDataURL("image/png").split(",")[1]);
   }
   return {frames,layerCount:parsed.layers.length,allTextBoxes:parsed.layers.filter(x=>x.type==="text").every(x=>x.motionDesign)};
  },{scene:makeMotionDemo(style),style});
  expect(data.allTextBoxes).toBe(true);
  expect(new Set(data.frames.map(x=>crypto.createHash("sha256").update(x).digest("hex"))).size).toBe(3);
  const slug=style.toLowerCase().replace(/[^a-z]+/g,"-").replace(/-$/,"");
  for(let i=0;i<data.frames.length;i++){
   const buffer=Buffer.from(data.frames[i],"base64");
   expect(buffer.length).toBeGreaterThan(10000);
   const output=process.env.SIRENA_MOTION_PREVIEW_DIR;
   if(output){await fs.mkdir(output,{recursive:true});await fs.writeFile(path.join(output,slug+"-"+i+".png"),buffer);}
   await testInfo.attach(slug+"-"+i,{body:buffer,contentType:"image/png"});
  }
 });
}
