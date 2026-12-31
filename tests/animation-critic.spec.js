const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});
test('visual reviewer receives actual compact three-frame contact sheet and supplies explicit verdict',async({page})=>{
 const r=await page.evaluate(async()=>{
  const scene={duration:5,layers:[{type:'circle',r:.12,color:'#ff0000',fromX:.15,toX:.85}]};
  let payload;window.requestSirenaChatApi=async a=>{payload=a;return {reply:JSON.stringify({verdict:'revise',issue:'Нет персонажа'}),provider:'qwen'};};
  const v=await reviewSirenaPilotScene(scene,{idea:'Пеликан едет на велосипеде',style:'2D Cartoon Animation'},540,960,new AbortController().signal);
  const img=new Image();img.src='data:image/jpeg;base64,'+payload.attachmentData[0].data;await img.decode();
  return {v,flag:payload.videoReview,provider:payload.requestOptions.provider,width:img.width,height:img.height,bytes:payload.attachmentData[0].data.length,idea:payload.requestMessage.includes('Пеликан едет на велосипеде')};
 });expect(r).toMatchObject({v:{verdict:'revise',issue:'Нет персонажа',provider:'qwen'},flag:true,provider:'auto',width:1004,height:615,idea:true});expect(r.bytes).toBeLessThan(682000);
});
test('invalid critic result must not count as accepted',async({page})=>{
 const r=await page.evaluate(async()=>{window.requestSirenaChatApi=async()=>({reply:'{"verdict":"pass"}'});try{await reviewSirenaPilotScene({duration:5,layers:[{type:'circle',r:.1}]},{idea:'test'},540,960,new AbortController().signal);return false;}catch(_){return true;}});expect(r).toBe(true);
});

test('critic contact sheet preserves export-size pixel text instead of relayout at thumbnail size',async({page})=>{
 const r=await page.evaluate(async()=>{
  const scene={duration:5,background:'#101010',layers:[{type:'text',text:'TEST',x:.5,y:.5,fontSize:54,color:'#ffffff'}]};
  const contact=await buildSirenaReviewContactSheet(scene,1080,1920);
  const img=new Image();img.src='data:image/jpeg;base64,'+contact.data;await img.decode();
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
  // First panel: export-size 54px letters must be downscaled to about 16px,
  // not painted at a 54px font in the 576px thumbnail.
  let min=999,max=-1;
  for(let y=200;y<400;y++)for(let x=30;x<310;x++){
   const p=ctx.getImageData(x,y,1,1).data;if(p[0]>200&&p[1]>200&&p[2]>200){min=Math.min(min,y);max=Math.max(max,y);}
  }
  return {height:max-min+1,bytes:contact.data.length};
 });
 expect(r.height).toBeGreaterThan(4);expect(r.height).toBeLessThan(22);expect(r.bytes).toBeLessThan(682000);
});
