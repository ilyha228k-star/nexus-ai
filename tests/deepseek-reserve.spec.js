const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
let workerPromise;
const worker=()=>workerPromise||=import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(x=>x.default);
const KEY='fake-orca-key-not-real',MODEL='deepseek/deepseek-v4.1-flash-1214-free';
const env={SIRENA_ORCA_GLM_FLASH_ENABLED:'true',ORCAROUTER_API_KEY:KEY,sirenaapi:'fake-nim',OPENROUTER_API_KEY:'fake-router',GROQ_API_KEY:'fake-groq',SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const req=(data,endpoint='/chat')=>new Request('https://worker.invalid'+endpoint,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://sirena-ai.pages.dev'},body:JSON.stringify({message:'JSON plan',...data})});
const plan=JSON.stringify({scenes:[{layers:[{type:'circle',r:.12}]}],continuity:'test'});
const reply=(content,model=MODEL,finish_reason='stop')=>new Response(JSON.stringify({model,choices:[{finish_reason,message:{content,reasoning_content:'PRIVATE_REASONING'}}]}),{headers:{'Content-Type':'application/json'}});
test('DeepSeek stays hidden, unconfigured when key absent, and not automatic even with a key',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  global.fetch=async()=>{throw Error('No upstream expected');};
  const providers=new Request('https://worker.invalid/providers',{headers:{Origin:'https://sirena-ai.pages.dev'}});
  for(const configured of [false,true]){
   const d=await (await w.fetch(providers,{...env,ORCAROUTER_API_KEY:configured?KEY:undefined})).json();
   expect(d.providers.map(p=>p.id)).toEqual(['qwen','kimi-k31','glm53-flash','glm53-free']);
   expect(d.video_reserve).toEqual({id:'deepseek-reserve',model:MODEL,configured,availability:'unverified',free_only:true,automatic:false});
  }
  expect((await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1}),{...env,ORCAROUTER_API_KEY:undefined})).status).toBe(500);
  for(const endpoint of ['/chat','/chat-stream','/multi-chat','/multi-chat-stream']){
   expect((await w.fetch(req({provider:'deepseek-reserve'},endpoint),env)).status).toBe(400);
  }
  expect((await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1,attachments:[{name:'ref.png',mime_type:'image/png',data:'aGVsbG8='}]}),env)).status).toBe(400);
 }finally{global.fetch=old;}
});
test('explicit text video-plan uses only Orca exact zero-price alias and no tools or fallback',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 try{
  global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body),auth:opts.headers.Authorization,redirect:opts.redirect});return reply(plan);};
  const r=await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1,model:'paid',models:['paid'],tools:[{}]}),env),d=await r.json();
  expect(r.status).toBe(200);expect(d.provider).toBe('deepseek-reserve');expect(d.model).toBe(MODEL);expect(d.fallback_from).toBeUndefined();expect(d.reply).not.toContain('PRIVATE_REASONING');
  expect(calls).toHaveLength(1);expect(calls[0]).toMatchObject({url:'https://api.orcarouter.ai/v1/chat/completions',auth:'Bearer '+KEY,redirect:'manual',body:{model:MODEL,response_format:{type:'json_object'},max_tokens:3000,reasoning_effort:'low',stream:false}});
  for(const field of ['tools','models','route','extra_body','provider'])expect(calls[0].body[field]).toBeUndefined();
 }finally{global.fetch=old;}
});
test('model mismatch, truncated answer, non-numeric API errors and quota fail closed without provider substitution',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  for(const [response,status] of [[new Response(null,{status:302,headers:{Location:'https://external.invalid'}}),502],[reply(plan,'deepseek/deepseek-v4.1-flash-1214'),502],[reply(plan,MODEL,'length'),502],[new Response(JSON.stringify({error:{message:'quota',code:'free_rate_limited'}}),{status:429}),429],[new Response(JSON.stringify({error:{message:'unavailable',code:'model_not_found'}}),{status:503}),502]]){
   let count=0;global.fetch=async()=>{count++;return response;};
   const r=await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1}),env);
   expect(r.status).toBe(status);expect(count).toBe(1);
  }
 }finally{global.fetch=old;}
});
test('existing Auto Qwen chat, Kimi direct and GPT-OSS rescue never implicitly call DeepSeek yet',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 try{
  global.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b.model);return reply(plan,b.model);};
  for(const payload of [{provider:'auto'},{provider:'kimi-k31',video_plan:true,video_scene_count:1},{provider:'groq',video_plan:true,video_scene_count:1}])
   expect((await w.fetch(req(payload),env)).status).toBe(200);
  expect(calls).toEqual(['qwen/qwen3.8-27b','moonshotai/kimi-k3.1-pro','openai/gpt-oss-120b']);
 }finally{global.fetch=old;}
});
const GLM_ORCA='z-ai/glm-5.3-flash-free';
test('GLM Flash chooses exact Orca free alias when configured and otherwise retains NVIDIA',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 try{
  global.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({url:String(url),body});return reply(body.response_format?plan:'answer',body.model);};
  const providerReq=new Request('https://worker.invalid/providers',{headers:{Origin:'https://sirena-ai.pages.dev'}});
  let d=await (await w.fetch(providerReq,env)).json();
  expect(d.providers.find(x=>x.id==='glm53-flash')).toMatchObject({id:'glm53-flash',model:GLM_ORCA,configured:true,availability:'unverified',free_only:true});
  d=await (await w.fetch(providerReq,{...env,ORCAROUTER_API_KEY:undefined})).json();
  expect(d.providers.find(x=>x.id==='glm53-flash')).toMatchObject({model:'z-ai/glm-5.3-flash',configured:true});
  for(const [endpoint,payload] of [['/chat',{}],['/chat',{video_plan:true,video_scene_count:1}],['/chat-stream',{}]]){
   calls.length=0;const r=await w.fetch(req({provider:'glm53-flash',...payload,model:'paid',models:['paid'],tools:[{}]},endpoint),env);
   expect(r.status).toBe(200);
   if(endpoint==='/chat'){const value=await r.json();expect(value).toMatchObject({provider:'glm53-flash',model:GLM_ORCA,requested_model:GLM_ORCA});expect(value.reply).not.toContain('PRIVATE_REASONING');}
   else expect(await r.text()).toContain(GLM_ORCA);
   expect(calls).toHaveLength(1);expect(calls[0]).toMatchObject({url:'https://api.orcarouter.ai/v1/chat/completions',body:{model:GLM_ORCA,stream:false}});
   for(const f of ['tools','models','route','extra_body','provider'])expect(calls[0].body[f]).toBeUndefined();
   expect(calls[0].body.response_format).toEqual(payload.video_plan?{type:'json_object'}:undefined);
  }
 }finally{global.fetch=old;}
});
test('Orca GLM quota failure and incorrect model fail closed; no automatic paid/NVIDIA retry',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  for(const [response,status] of [[reply('hi','z-ai/glm-5.3-flash'),502],[reply('hi',GLM_ORCA,'length'),502],[new Response(JSON.stringify({error:{message:'quota',code:'free_rate_limited'}}),{status:429}),429]]){
   let count=0;global.fetch=async()=>{count++;return response;};
   const r=await w.fetch(req({provider:'glm53-flash'}),env);
   expect(r.status).toBe(status);expect(count).toBe(1);
  }
  global.fetch=async()=>{throw Error('Unexpected call')};
  expect((await w.fetch(req({provider:'glm53-flash',attachments:[{name:'ref.png',mime_type:'image/png',data:'aGVsbG8='}]}),env)).status).toBe(400);
 }finally{global.fetch=old;}
});
test('SandBase only exact free DeepSeek alias, chosen ahead of Orca even with both keys',async()=>{
 const w=await worker(),old=global.fetch,calls=[],sandboxEnv={...env,SANDBASE_API_KEY:'FAKE_SANDBASE_SECRET'},sandModel='deepseek/deepseek-v4.1-flash-1214:free';
 try{
  global.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({url:String(url),body,auth:opts.headers.Authorization,redirect:opts.redirect});return reply(plan,body.model);};
  const metadata=await (await w.fetch(new Request('https://worker.invalid/providers',{headers:{Origin:'https://sirena-ai.pages.dev'}}),sandboxEnv)).json();
  expect(metadata.video_reserve).toMatchObject({id:'deepseek-reserve',model:sandModel,configured:true,free_only:true,automatic:true});
  const r=await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1,model:'paid',models:['paid']}),sandboxEnv),d=await r.json();
  expect(r.status).toBe(200);expect(d.provider).toBe('deepseek-reserve');expect(d.model).toBe(sandModel);expect(d.reply).not.toContain('PRIVATE_REASONING');expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({url:'https://api.sandbase.ai/v1/chat/completions',auth:'Bearer FAKE_SANDBASE_SECRET',redirect:'manual',body:{model:sandModel,stream:false,response_format:{type:'json_object'}}});
  expect(calls[0].body.models).toBeUndefined();expect(calls[0].body.tools).toBeUndefined();
  calls.length=0;global.fetch=async()=>{calls.push(1);return reply(plan,sandModel.replace(':free',''));};
  expect((await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1}),sandboxEnv)).status).toBe(502);expect(calls).toHaveLength(1);
  global.fetch=async()=>new Response(JSON.stringify({error:{message:'FAKE_SANDBASE_SECRET denied'}}),{status:429});
  const blocked=await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1}),sandboxEnv);expect(blocked.status).toBe(429);expect(await blocked.text()).not.toContain('FAKE_SANDBASE_SECRET');
 }finally{global.fetch=old;}
});
test('known unavailable Orca GLM is not selected just because key exists',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  global.fetch=async()=>{throw Error('No inference expected')};
  const d=await (await w.fetch(new Request('https://worker.invalid/providers',{headers:{Origin:'https://sirena-ai.pages.dev'}}),{...env,SIRENA_ORCA_GLM_FLASH_ENABLED:undefined})).json();
  expect(d.providers.find(x=>x.id==='glm53-flash')).toMatchObject({model:'z-ai/glm-5.3-flash'});
 }finally{global.fetch=old;}
});
const vm=require('node:vm');
function createClientRoute(options){
 const ctx=vm.createContext({AbortSignal,Error,Number,String});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/content-flow-video-job.js'),'utf8'),ctx);
 return ctx.createSirenaVideoPlanRoute(options);
}
test('Kimi plan reserve switches exactly once, retains request and uses SandBase for next scene',async()=>{
 const ac=new AbortController(),calls=[],notices=[];
 const route=createClientRoute({primary:'kimi-k31',reserveAvailable:true,signal:ac.signal,onSwitch:e=>notices.push(e.message),
 request:async args=>{calls.push([args.requestOptions.provider,args.requestMessage]);if(args.requestOptions.provider==='kimi-k31')throw Object.assign(Error('Timeout'),{status:502});return {provider:'deepseek-reserve',model:'deepseek/deepseek-v4.1-flash-1214:free',reply:plan};}});
 const payload={requestOptions:{provider:'kimi-k31'},requestMessage:'scene 1',videoPlan:true};
 expect((await route.run(payload)).provider).toBe('deepseek-reserve');expect((await route.run({...payload,requestMessage:'scene 2'})).provider).toBe('deepseek-reserve');
 expect(calls).toEqual([['kimi-k31','scene 1'],['deepseek-reserve','scene 1'],['deepseek-reserve','scene 2']]);expect(notices).toHaveLength(1);
});
test('reserve prevents paid or wrong response; no switch for invalid input, missing reserve, other provider, or cancellation',async()=>{
 const reject=async promise=>{try{await promise;}catch(e){return String(e.message||e);}throw Error('Expected rejection');};
 const cases=[['kimi-k31',true,400,'bad input'],['kimi-k31',false,429,'quota'],['glm53-flash',true,429,'quota']];
 for(const [primary,reserveAvailable,status,msg] of cases){
  let calls=0;const route=createClientRoute({primary,reserveAvailable,signal:new AbortController().signal,request:async()=>{calls++;throw Object.assign(Error(msg),{status});}});
  expect(await reject(route.run({requestOptions:{provider:primary}}))).toContain(msg);expect(calls).toBe(1);
 }
 const ac=new AbortController();let calls=0;let route=createClientRoute({primary:'kimi-k31',reserveAvailable:true,signal:ac.signal,request:async()=>{calls++;ac.abort();throw Error('Timeout');}});
 expect(await reject(route.run({requestOptions:{provider:'kimi-k31'}}))).toBeTruthy();expect(calls).toBe(1);
 calls=0;route=createClientRoute({primary:'kimi-k31',reserveAvailable:true,signal:new AbortController().signal,request:async args=>{calls++;if(calls===1)throw Object.assign(Error('quota'),{status:429});return {provider:'deepseek-reserve',model:'deepseek/deepseek-v4.1-flash-1214'};}});
 expect(await reject(route.run({requestOptions:{provider:'kimi-k31'}}))).toContain('Бесплатный DeepSeek не подтверждён');expect(calls).toBe(2);
});
test('only SandBase reserve receives 75s deadline and cancellation immediately stops its request',async()=>{
 const w=await worker(),oldFetch=global.fetch,oldTimeout=global.setTimeout,seen=[];
 const sandboxEnv={...env,SANDBASE_API_KEY:'FAKE_SANDBASE_SECRET'};
 try{
  global.setTimeout=(fn,ms,...args)=>{seen.push(ms);return oldTimeout(fn,ms,...args);};
  global.fetch=async(url,opts)=>reply(plan,JSON.parse(opts.body).model);
  const r=await w.fetch(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1}),sandboxEnv);
  expect(r.status).toBe(200);expect(seen).toContain(75000);expect(seen).not.toContain(35000);
  seen.length=0;const ac=new AbortController();let calls=0,aborted=false;
  global.fetch=async(url,opts)=>{calls++;return new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>{aborted=true;reject(Error('stop'));},{once:true});queueMicrotask(()=>ac.abort());});};
  const stopped=await w.fetch(new Request(req({provider:'deepseek-reserve',video_plan:true,video_scene_count:1}),{signal:ac.signal}),sandboxEnv);
  expect(stopped.status).toBe(499);expect(aborted).toBe(true);expect(calls).toBe(1);
 }finally{global.fetch=oldFetch;global.setTimeout=oldTimeout;}
});
test('provider overload uses hidden video reserve once, keeps subsequent scenes on successful model',async()=>{
 const ac=new AbortController(),calls=[],changes=[];
 const route=createClientRoute({primary:'kimi-k31',reserveAvailable:true,signal:ac.signal,onSwitch:(_,next)=>changes.push(next),request:async a=>{
  const p=a.requestOptions.provider;calls.push([p,a.requestMessage]);
  if(p==='kimi-k31')throw Object.assign(Error('Timeout'),{status:502});
  if(p==='deepseek-reserve')throw Object.assign(Error('The server is overloaded'),{status:503});
  return {provider:'groq',model:'openai/gpt-oss-120b',reply:plan};
 }});
 const args={requestOptions:{provider:'kimi-k31'},requestMessage:'artist',videoPlan:true};
 expect((await route.run(args)).provider).toBe('groq');expect((await route.run({...args,requestMessage:'scene'})).provider).toBe('groq');
 expect(calls).toEqual([['kimi-k31','artist'],['deepseek-reserve','artist'],['groq','artist'],['groq','scene']]);
 expect(changes).toEqual(['deepseek-reserve','groq']);
});
test('exhausted video providers stop rather than retry and declared Qwen fallback is visible',async()=>{
 const args={requestOptions:{provider:'kimi-k31'},videoPlan:true};
 let calls=[];
 let route=createClientRoute({primary:'kimi-k31',reserveAvailable:true,signal:new AbortController().signal,request:async a=>{
  calls.push(a.requestOptions.provider);throw Object.assign(Error('server overloaded'),{status:503});
 }});
 let err;try{await route.run(args);}catch(e){err=e;}
 expect(err.sirenaProviderUnavailable).toBe(true);expect(calls).toEqual(['kimi-k31','deepseek-reserve','groq']);
 let changes=[];calls=[];
 route=createClientRoute({primary:'kimi-k31',reserveAvailable:true,signal:new AbortController().signal,onSwitch:(_,next)=>changes.push(next),request:async a=>{
  const p=a.requestOptions.provider;calls.push(p);
  if(p==='kimi-k31'||p==='deepseek-reserve')throw Object.assign(Error('overload'),{status:503});
  return {provider:'qwen',model:'qwen/qwen3.8-27b',...(p==='groq'?{fallback_from:'groq'}:{}),reply:plan};
 }});
 expect((await route.run(args)).provider).toBe('qwen');expect((await route.run(args)).provider).toBe('qwen');
 expect(calls).toEqual(['kimi-k31','deepseek-reserve','groq','qwen']);expect(changes).toEqual(['deepseek-reserve','groq','qwen']);
});
