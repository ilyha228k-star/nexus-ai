const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
let promise;
const worker=()=>promise ||= import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(m=>m.default);
const env={GROQ_API_KEY:'fake-test-groq-key',sirenaapi:'fake-test-nvidia-key',OPENROUTER_API_KEY:'fake-test-openrouter-key',ORCAROUTER_API_KEY:'fake-test-orca-key',SANDBASE_API_KEY:'fake-test-sand-key',SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const req=(provider,extra={},endpoint='/chat')=>new Request('https://sirena.invalid'+endpoint,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://sirena-ai.pages.dev'},body:JSON.stringify({message:'Test',provider,...extra})});
const response=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...headers}});
test('billing/auth/route rejection does not repeat the shared Groq request, HTTP 502 remains gateway error',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  for(const code of [401,402,403,404]){
   let calls=0;global.fetch=async()=>{calls++;return response({error:{message:'denied fake-test-groq-key'}},code)};
   const res=await w.fetch(req('groq',{video_plan:true,video_scene_count:1}),env),d=await res.json();
   expect(res.status).toBe(502);expect(d.upstream_status).toBe(code);expect(d.attempts).toHaveLength(1);expect(calls).toBe(1);expect(JSON.stringify(d)).not.toContain('fake-test-groq-key');
  }
 }finally{global.fetch=old}
});
test('rate-limited JSON envelopes and retry metadata are honored even after HTTP 200',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  for(const id of ['kimi-k31','glm53-flash','glm53-free','qwen','deepseek-reserve']){
   let calls=0;global.fetch=async()=>{calls++;return response({error:{message:'quota',code:429}},200,{'Retry-After':'31'})};
   const res=await w.fetch(req(id,id==='deepseek-reserve'?{video_plan:true,video_scene_count:1}:{}),env),data=await res.json();
   expect(res.status).toBe(429);expect(data.upstream_status).toBe(429);expect(data.retry_after_seconds).toBe(31);expect(calls).toBe(1);
  }
 }finally{global.fetch=old}
});
test('SSE embedded provider quota is not exposed as success and retry delay is bounded',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  let calls=0;global.fetch=async()=>{calls++;return new Response('data: {"error":{"code":429,"message":"quota"}}\n\n',{headers:{'Content-Type':'text/event-stream','Retry-After':'999999'}})};
  const res=await w.fetch(req('kimi-k31',{},'/chat-stream'),env),body=await res.text();
  expect(body).toContain('"upstream_status":429');expect(body).toContain('"retry_after_seconds":86400');expect(body).not.toContain('"done":true');expect(calls).toBe(1);
 }finally{global.fetch=old}
});
test('all active generation URLs reject redirects and keep pinned zero-priced model ID for OpenRouter',async()=>{
 const w=await worker(),old=global.fetch,seen=[];
 try{
  global.fetch=async(url,opts)=>{seen.push([String(url),opts.redirect,JSON.parse(opts.body)]);return response({error:{message:'quota'}},429)};
  for(const id of ['qwen','kimi-k31','glm53-flash','glm53-free','deepseek-reserve']){
   await w.fetch(req(id,id==='deepseek-reserve'?{video_plan:true,video_scene_count:1}:{}),env);
  }
  expect(seen.map(x=>x[1])).toEqual(['error','error','error','error','manual']);
  expect(seen[3][2].model).toBe('z-ai/glm-5.3:free');expect(seen[3][2].provider).toEqual({allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0}});
 }finally{global.fetch=old}
});
test('a Groq response with failure finish reason cannot become a successful reply',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  global.fetch=async()=>response({choices:[{finish_reason:'error',message:{content:'partial'}}]});
  const result=await w.fetch(req('qwen'),env),d=await result.json();expect(result.status).toBe(502);expect(d.reply).toBeUndefined();
 }finally{global.fetch=old}
});
test('Orca Flash timeout does not falsely state NVIDIA timed out in 75 seconds',async()=>{
 const w=await worker(),old=global.fetch,oldTimer=global.setTimeout;
 try{
  global.setTimeout=(fn,ms,...args)=>oldTimer(fn,ms===35000?5:ms,...args);
  global.fetch=async(url,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
  const res=await w.fetch(req('glm53-flash'),{...env,SIRENA_ORCA_GLM_FLASH_ENABLED:'true'}),d=await res.json();
  expect(res.status).toBe(502);expect(d.attempts[0].model).toBe('z-ai/glm-5.3-flash-free');expect(d.error).not.toContain('NVIDIA');expect(d.error).toContain('35 секунд');
 }finally{global.fetch=old;global.setTimeout=oldTimer}
});
test('client preserves app HTTP status while preventing reserve after billing or blocked model',async()=>{
 const vm=require('node:vm');
 const src=fs.readFileSync(path.join(__dirname,'../js/chat-api-request.js'),'utf8');
 const requestOptions={thinkingLevel:'medium',provider:'kimi-k31'};
 const context={API_BASE:'https://sirena.invalid',fetch:async()=>{},console};
 vm.createContext(context);vm.runInContext(src+'\nthis.request=requestSirenaChatApi',context);
 for(const [http,data,status] of [
  [502,{error:'billing denied',upstream_status:402},402],
  [502,{error:'unauthorized provider',upstream_status:401},401],
  [502,{error:'wrong model',provider_blocked:true},422],
  [502,{error:'bad metadata',upstream_status:'402'},502],
  [502,{error:'bad metadata',upstream_status:799},502],
  [401,{error:'SIRENA sign-in',upstream_status:503},401],
  [429,{error:'quota',retry_after_seconds:60},429]
 ]){
  context.fetch=async()=>response(data,http);
  try{await context.request({requestMessage:'test',requestOptions});throw Error('unexpected success')}
  catch(e){expect(e.status).toBe(status);expect(e.httpStatus).toBe(http);if(http===429)expect(e.retryAfterSeconds).toBe(60)}
 }
});
test('mismatched free model output is a blocked route and filtered output never retries another model',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  global.fetch=async()=>response({model:'paid/model',choices:[{message:{content:'text'},finish_reason:'stop'}]});
  let result=await w.fetch(req('glm53-free'),env),d=await result.json();expect(result.status).toBe(502);expect(d.provider_blocked).toBe(true);
  let calls=0;global.fetch=async()=>{calls++;return response({choices:[{message:{content:'partial'},finish_reason:'content_filter'}]})};
  result=await w.fetch(req('groq',{video_plan:true,video_scene_count:1}),env);d=await result.json();expect(result.status).toBe(502);expect(d.provider_blocked).toBe(true);expect(calls).toBe(1);
 }finally{global.fetch=old}
});
