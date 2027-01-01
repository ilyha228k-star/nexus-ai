const {test,expect}=require('@playwright/test');
test('selected motivational style compiles optional stick descriptors through the real director parser',async({page})=>{
 await page.route('https://**',route=>route.abort());await page.goto('/');
 const result=await page.evaluate(()=>{
  const opts={style:'Motivational Stick Figures',idea:'A stick figure takes two small steps and celebrates.'};
  const actor={type:'stickActor',rigId:'lead',x:.26,groundY:.78,size:.36,action:'walk',steps:2,face:1,color:'#24303A'};
  const first={background:'#F7F3EB',layers:[actor,{type:'text',text:'One step',x:.5,y:.16,fontSize:48,color:'#24303A'}]};
  const second={background:'#F7F3EB',layers:[{type:'stickActor',rigId:'lead',x:.46,groundY:.78,action:'celebrate'}]};
  const p=parseSirenaShotPlan(JSON.stringify({scenes:[first]}),[3],opts,'2d',540,960);
  const q=parseSirenaShotPlan(JSON.stringify({scenes:[second]}),[2],opts,'2d',540,960,p.registry,3);
  checkSirenaRigPreview(p.scenes[0],540,960,{strict:true});
  checkSirenaRigPreview(q.scenes[0],540,960,{strict:true});
  let unsupported=false;
  try{parseSirenaShotPlan(JSON.stringify({scenes:[first]}),[3],{style:'2D Cartoon Animation'},'2d',540,960)}catch(_){unsupported=true}
  return {first:p.scenes[0].layers[0].type,second:q.scenes[0].layers[0].type,same:p.registry.get('lead').stickIdentity===q.registry.get('lead').stickIdentity,unsupported};
 });
 expect(result).toEqual({first:'rig',second:'rig',same:true,unsupported:true});
});
