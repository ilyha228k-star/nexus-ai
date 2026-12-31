const {test,expect}=require('@playwright/test');
test.beforeEach(async({page})=>{await page.route('https://**',route=>route.abort());await page.goto('/');});
test('visual reviewer receives actual compact three-frame contact sheet and supplies explicit verdict',async({page})=>{
 const r=await page.evaluate(async()=>{
  const scene={duration:5,layers:[{type:'circle',r:.12,color:'#ff0000',fromX:.15,toX:.85}]};
  let payload;window.requestSirenaChatApi=async a=>{payload=a;return {reply:JSON.stringify({verdict:'revise',issue:'Нет персонажа'}),provider:'qwen'};};
  const v=await reviewSirenaPilotScene(scene,{idea:'Пеликан едет на велосипеде',style:'2D Cartoon Animation'},540,960,new AbortController().signal);
  const img=new Image();img.src='data:image/jpeg;base64,'+payload.attachmentData[0].data;await img.decode();
  return {v,flag:payload.videoReview,provider:payload.requestOptions.provider,width:img.width,height:img.height,bytes:payload.attachmentData[0].data.length,idea:payload.requestMessage.includes('Пеликан едет на велосипеде')};
 });expect(r).toMatchObject({v:{verdict:'revise',issue:'Нет персонажа',provider:'qwen'},flag:true,provider:'auto',width:540,height:320,idea:true});expect(r.bytes).toBeLessThan(682000);
});
test('invalid critic result must not count as accepted',async({page})=>{
 const r=await page.evaluate(async()=>{window.requestSirenaChatApi=async()=>({reply:'{"verdict":"pass"}'});try{await reviewSirenaPilotScene({duration:5,layers:[{type:'circle',r:.1}]},{idea:'test'},540,960,new AbortController().signal);return false;}catch(_){return true;}});expect(r).toBe(true);
});
