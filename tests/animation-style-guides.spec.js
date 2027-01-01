const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});
test('every catalog style has an original distinct compact art guide without changing Auto',async({page})=>{
 const r=await page.evaluate(()=>{const names=SIRENA_CONTENT_FLOW_STYLES.map(x=>x[0]),guides=names.map(sirenaContentStyleGuide);return {count:names.length,guideCount:guides.filter(Boolean).length,distinct:new Set(guides).size,compact:guides.every(g=>g.length<450),auto:sirenaContentStyleGuide('Auto'),unknown:sirenaContentStyleGuide('__proto__'),prompt:buildSirenaContentFlowPrompt({idea:'Идея автора',style:'2D Cartoon Animation',format:'9:16',duration:'15 секунд',voice:false,captions:false})};});
 expect(r).toMatchObject({count:12,guideCount:12,distinct:12,compact:true,auto:'',unknown:''});expect(r.prompt).toContain('Идея автора');expect(r.prompt).toContain('ВИЗУАЛЬНАЯ ИНСТРУКЦИЯ SIRENA');expect(r.prompt).toContain('SVG-контур');
});
test('inert SVG comments are removed but declarations, active markup and image URLs remain forbidden',async({page})=>{
 const r=await page.evaluate(()=>{const content="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><!-- body --><circle cx='50' cy='50' r='20' fill='#fff'/></svg>";const sanitized=sanitizeSirenaVectorArt(content);const rejected=['<!DOCTYPE svg [<!ENTITY a SYSTEM "https://example.com">]>'+content,content.replace('<!-- body -->','<script>alert(1)</script>'),content.replace('<!-- body -->',"<image href='https://example.com/test.png'/>")].every(x=>{try{sanitizeSirenaVectorArt(x);return false;}catch(_){return true;}});return {comment:!sanitized.includes('<!--'),rejected};});expect(r).toEqual({comment:true,rejected:true});
});

test("legacy aliases resolve safely, removed styles are hidden but direct legacy guides and render modes still work",async({page})=>{
 const r=await page.evaluate(()=>{
  const removed=["Hand-drawn Story","Flat Vector Motion","Cutout Animation","Cartoon Town","Aesthetic Mannequin","Race Lab","3D World","Short Film","Cinematic Blocks","Blender Cinematic","Homeboy Animation","Miniatures","Surreal","Found Footage","Viral Effects","Transformations"];
  const modes=Object.fromEntries([["POV: 2D","POV Story Shorts","2D история"],["POV: 3D","POV Story Shorts","3D история"],["POV: auto","POV Story Shorts","история"],["Ricks","Ricks Clips Style","факт"],["Toon","Toon Stories","простая шутка"],["Toon explicit","Toon Stories","3D шутка"],["Legacy mixed","2D Meets 3D","факт"],["Legacy vector","Flat Vector Motion","абстракция"],["Legacy cinema","Blender Cinematic","шот"]].map(([key,style,idea])=>[key,sirenaContentMode({style,idea})]));
  return {aliases:Object.keys(SIRENA_STYLE_ALIASES).every(k=>sirenaContentCanonicalStyle(k)===SIRENA_STYLE_ALIASES[k]&&sirenaContentStyleGuide(k)===sirenaContentStyleGuide(SIRENA_STYLE_ALIASES[k])),removed:removed.every(k=>sirenaContentCanonicalStyle(k)===null&&!!sirenaContentStyleGuide(k)),unknown:[null,"Auto","__proto__","constructor"].every(k=>sirenaContentCanonicalStyle(k)===null),modes};
 });
 expect(r).toEqual({aliases:true,removed:true,unknown:true,modes:{"POV: 2D":"2d","POV: 3D":"3d","POV: auto":"auto",Ricks:"mixed",Toon:"2d","Toon explicit":"3d","Legacy mixed":"mixed","Legacy vector":"2d","Legacy cinema":"3d"}});
});
test('all 12 chosen technical guides reach actual planner for five seconds and normal duration without extra calls; compact rescue keeps guide',async({page})=>{
 const r=await page.evaluate(async()=>{
  const names=SIRENA_CONTENT_FLOW_STYLES.map(row=>row[0]),results=[];
  const makeJob=(style,duration,idea,requests,fail)=>{
   const out=document.createElement('section');document.body.appendChild(out);
   const status=document.createElement('div');
   window.requestSirenaChatApi=async req=>{requests.push(req);throw Object.assign(Error(fail===429?'rate limited':'returned an empty response'),{status:fail});};
   const job=createSirenaVideoJob({idea,style,duration,format:'9:16',voice:false,captions:false},out,status,new AbortController().signal);
   return job.run({attachmentData:[]}).catch(()=>{}).finally(()=>out.remove());
  };
  for(const name of names){
   const guide=sirenaContentStyleGuide(name);
   for(const duration of ['5 секунд','30 секунд']){
    const requests=[];await makeJob(name,duration,'Персонаж идёт к цели',requests,429);
    results.push({name,duration,calls:requests.length,guide:requests.every(x=>x.compactVideoPlan===true&&name==="Kinetic Typography"?x.requestMessage.includes("KINETIC TYPOGRAPHY compact schema")&&x.requestMessage.includes("motionDesign")&&x.requestMessage.includes("readable contrasting HEX colors")&&x.requestMessage.includes("actual requested words verbatim"):x.requestMessage.includes(guide)),technical:guide.includes('Код:')});
   }
  }
  const retry=[];await makeJob('2D Cartoon Animation','5 секунд','Мультфильм: пеликан едет на велосипеде',retry,502);
  return {results,rescue:retry.map(x=>({artist:x.requestMessage.includes('ARTIST PASS'),rescue:x.requestMessage.includes('RESCUE PLAN'),guide:x.requestMessage.includes(sirenaContentStyleGuide('2D Cartoon Animation'))}))};
 });
 expect(r.results).toHaveLength(24);expect(r.results.every(x=>x.calls===1&&x.guide&&x.technical)).toBe(true);
 expect(r.rescue).toEqual([{artist:true,rescue:false,guide:true},{artist:false,rescue:false,guide:true},{artist:false,rescue:false,guide:true},{artist:false,rescue:true,guide:true}]);
});
