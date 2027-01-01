const {test,expect}=require('@playwright/test');
const model={'qwen':'qwen/qwen3.8-27b','kimi-k31':'moonshotai/kimi-k3.1-pro','glm53-flash':'z-ai/glm-5.3-flash','glm53-free':'z-ai/glm-5.3:free'};
function installMock(model){
 const original=fetch.bind(window);
 let stream=[],json=[],seen=[],pending=null;
 const reply=(provider,extra={})=>({provider,model:model[provider],requested_model:model[provider],...extra});
 const eventText=events=>events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('');
 window.fetch=(url,options={})=>{
  const path=String(url);
  if(path.endsWith('/providers'))return Promise.resolve(new Response(JSON.stringify({providers:Object.keys(model).map(id=>({id,configured:true,experimental:id!=='qwen'}))})));
  if(!path.endsWith('/chat-stream')&&!path.endsWith('/chat'))return original(url,options);
  const provider=JSON.parse(options.body).provider;
  const isStream=path.endsWith('/chat-stream');seen.push([isStream?'sse':'json',provider]); const result=(isStream?stream:json).shift()||'success';
  const make=()=>{
   if(result==='network')throw new TypeError('private network error');
   if(result==='http429')return new Response('{}',{status:429});
   if(result==='fallback')return new Response('{}',{status:503});
   if(result==='timeout')return isStream?new Response(eventText([{error:'private note',attempts:[{provider,model:model[provider],error:'Timeout'}]}])):new Response(JSON.stringify({error:'private note',attempts:[{provider,model:model[provider],error:'Timeout'}]}),{status:502});
   if(result==='auth')return new Response(JSON.stringify({error:'private note',upstream_status:401}),{status:502});
   if(result==='rate')return new Response(eventText([{error:'private note',status:429,attempts:[{provider,model:model[provider],status:429}]}]));
   const meta=reply(provider,result==='wrong'?{model:'invented-model'}:result==='fallback-meta'?{fallback_from:'other'}:result==='orca'?{model:'z-ai/glm-5.3-flash-free',requested_model:'z-ai/glm-5.3-flash-free'}:result==='alias'?{model:'z-ai/glm-5.3'}:{});
   if(isStream)return new Response(eventText([{meta},{t:result==='empty'?' ': 'test response'},...(result==='partial'?[]:[{done:true}])]));
   return new Response(JSON.stringify({success:true,reply:'test response',...meta}));
  };
  if(result==='defer')return new Promise(resolve=>pending=()=>resolve(new Response(eventText([{meta:reply(provider)},{t:'late response'},{done:true}]))));
  try{return Promise.resolve(make())}catch(error){return Promise.reject(error)}
 };
 window.inferenceMock={set(s,j=[]){stream=s;json=j},seen:()=>seen.slice(),waiting:()=>!!pending,release(){pending?.();pending=null}};
}
test.beforeEach(async({page})=>{
 await page.addInitScript(installMock,model);
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="kimi-k31"]').disabled);
});
async function choose(page,id){
 await page.evaluate(id=>{const s=$('providerSelect');s.value=id;s.dispatchEvent(new Event('change'));},id);
}
async function send(page,stream,json=[]){
 await page.evaluate(([stream,json])=>inferenceMock.set(stream,json),[stream,json]);
 await page.locator('#prompt').fill('private prompt');
 await page.locator('#sendBtn').click();
 await page.waitForFunction(()=>!busy&&currentController===null);
}
async function get(page,id){return page.evaluate(id=>sirenaInferenceResults.get(id)?.category||null,id)}
test('metadata never counts; explicit exact completed SSE records category/time only',async({page})=>{
 expect(await get(page,'kimi-k31')).toBeNull();
 await choose(page,'kimi-k31');await send(page,['success']);
 expect(await get(page,'kimi-k31')).toBe('success');
 const result=await page.evaluate(()=>sirenaInferenceResults.get('kimi-k31'));
 expect(Object.keys(result).sort()).toEqual(['at','category']);expect(result.at).toBeGreaterThan(0);
 await page.locator('#providerTrigger').click();
 await expect(page.locator('[data-provider="kimi-k31"]')).toContainText('ответ получен');
 await page.locator('#providerTrigger').click();
 await page.evaluate(()=>showView('settingsView'));await page.locator('[data-settings-tab="models"]').click();
 await expect(page.locator('#settingsProviderInferenceResults')).toContainText('ответ получен');
 await expect(page.locator('#settingsProviderInferenceResults')).not.toContainText('test response');
 await page.reload();await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="kimi-k31"]').disabled);
 expect(await get(page,'kimi-k31')).toBeNull();
});
test('wrong model, fallback metadata, partial and empty SSE never count as successful',async({page})=>{
 await choose(page,'glm53-flash');
 for(const outcome of ['wrong','fallback-meta','partial','empty']){
  await send(page,[outcome]);expect(await get(page,'glm53-flash')).toBe('unverified');
 }
});
test('actual SSE timeout and limits, JSON auth and network fail classifications without raw error',async({page})=>{
 await choose(page,'kimi-k31');
 await send(page,['timeout']);expect(await get(page,'kimi-k31')).toBe('timeout');
 await send(page,['rate']);expect(await get(page,'kimi-k31')).toBe('rate');
 await send(page,['http429']);expect(await get(page,'kimi-k31')).toBe('rate');
 await send(page,['fallback'],['auth']);expect(await get(page,'kimi-k31')).toBe('access');
 await send(page,['network'],['network']);expect(await get(page,'kimi-k31')).toBe('network');
 expect(await page.evaluate(()=>JSON.stringify([...sirenaInferenceResults]))).not.toContain('private');
});
test('final JSON fallback can report exact completed result, no intermediate stream failure',async({page})=>{
 await choose(page,'glm53-free');
 await send(page,['fallback'],['success']);expect(await get(page,'glm53-free')).toBe('success');
 expect(await page.evaluate(()=>inferenceMock.seen())).toEqual([['sse','glm53-free'],['json','glm53-free']]);
});
test('Auto and video plan/review cannot record explicit result',async({page})=>{
 await choose(page,'auto');await send(page,['success']);expect(await page.evaluate(()=>sirenaInferenceResults.size)).toBe(0);
 await page.evaluate(async()=>{
  await requestSirenaChatApi({requestMessage:'private',history:[],attachmentData:[],signal:new AbortController().signal,requestOptions:{provider:'kimi-k31'},videoPlan:true});
  await requestSirenaChatApi({requestMessage:'private',history:[],attachmentData:[],signal:new AbortController().signal,requestOptions:{provider:'kimi-k31'},videoReview:true});
 });
 expect(await page.evaluate(()=>sirenaInferenceResults.size)).toBe(0);
});
test('Stop and account-change invalidate late in-flight results; same provider newest result wins',async({page})=>{
 await choose(page,'kimi-k31');
 await send(page,['success']);expect(await get(page,'kimi-k31')).toBe('success');
 await page.evaluate(()=>inferenceMock.set(['defer']));
 await page.locator('#prompt').fill('private');await page.locator('#sendBtn').click();
 await page.waitForFunction(()=>inferenceMock.waiting());
 await page.locator('#sendBtn').click();
 await page.evaluate(()=>inferenceMock.release());await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await get(page,'kimi-k31')).toBe('success'); // old recorded success, no Stop failure
 await page.evaluate(()=>{
  window.late=beginSirenaInferenceObservation('kimi-k31',new AbortController().signal);
  clearSirenaPrivateUI(); // actual account-transition cleanup entry
  finishSirenaInferenceObservation(late,'success');
 });
 expect(await get(page,'kimi-k31')).toBeNull();
 await page.evaluate(()=>{
  const old=beginSirenaInferenceObservation('kimi-k31',new AbortController().signal);
  const recent=beginSirenaInferenceObservation('kimi-k31',new AbortController().signal);
  finishSirenaInferenceObservation(recent,'rate');
  finishSirenaInferenceObservation(old,'success');
 });
 expect(await get(page,'kimi-k31')).toBe('rate');
});

test('the current Orca Flash pin and explicitly permitted OpenRouter free alias are accepted, not other aliases',async({page})=>{
 await choose(page,'glm53-flash');await send(page,['orca']);expect(await get(page,'glm53-flash')).toBe('success');
 await choose(page,'glm53-free');await send(page,['alias']);expect(await get(page,'glm53-free')).toBe('success');
 await send(page,['orca']);expect(await get(page,'glm53-free')).toBe('unverified');
});
