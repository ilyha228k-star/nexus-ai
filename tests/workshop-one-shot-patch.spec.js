const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const worker=()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(m=>m.default);
const env={GROQ_API_KEY:'fixture-key',sirenaapi:'fixture-other',OPENROUTER_API_KEY:'fixture-or',SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const payload={workspace_patch:true,provider:'auto',task:'Change x to 3',selection:'const x=1;\r\nconst y="Привет 🚲";'};
const req=(body,route='/chat',signal)=>new Request('https://worker.invalid'+route,{method:'POST',signal,headers:{Origin:'https://sirena-ai.pages.dev','Content-Type':'application/json'},body:JSON.stringify(body)});
const model='qwen/qwen3.8-27b';
const completion=(patch,extras={})=>new Response(JSON.stringify({model,choices:[{message:{content:typeof patch==='string'?patch:JSON.stringify(patch)},finish_reason:'stop'}],...extras}),{headers:{'Content-Type':'application/json'}});
const valid={old:'const x=1;',new:'const x=3;'};

test('exact one Qwen JSON-mode request, 512 completion cap, no tools/history/path or fallback',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,options)=>{calls.push({url,options,body:JSON.parse(options.body)});return completion(valid);};
 try{
  const r=await w.fetch(req(payload),env);expect(r.status).toBe(200);expect(await r.json()).toEqual({success:true,provider:'qwen',model,patch:valid});
  expect(calls).toHaveLength(1);const {body,options}=calls[0];expect(body).toMatchObject({model,max_completion_tokens:512,reasoning_effort:'none',response_format:{type:'json_object'},stream:false});
  expect(options.redirect).toBe('error');expect(body.tools).toBeUndefined();expect(body.messages).toHaveLength(2);
  const user=body.messages.find(m=>m.role==='user').content;
  expect(JSON.parse(typeof user==='string'?user:user[0].text)).toEqual({task:payload.task,selection:payload.selection});
  expect(JSON.stringify(body)).not.toContain('fixture-other');
 }finally{global.fetch=old;}
});
test('invalid routes, unrelated flags, credentials, ranges and oversized requests fail before inference',async()=>{
 const w=await worker(),old=global.fetch;let calls=0;
 global.fetch=async()=>{calls++;return completion(valid);};
 try{
  for(const extra of [{provider:'kimi-k31'},{provider:'glm53-flash'},{provider:'groq'},{history:[]},{attachments:[]},{video_plan:true},{multi_ai_mode:true},{path:'private/file.js'},{workspace_patch:false},{selection:' '},{selection:'x'.repeat(3001)},{task:''},{task:'x'.repeat(1001)},{selection:"const apiKey='fixture-secret-value-123456';"},{task:'Bearer fixture-token-1234567890'},{selection:'\u0000'}]){
   expect((await w.fetch(req({...payload,...extra}),env)).status,JSON.stringify(extra).slice(0,100)).toBe(400);
  }
  expect((await w.fetch(req(payload,'/chat-stream'),env)).status).toBe(400);
  expect((await w.fetch(req(payload,'/multi-chat'),env)).status).toBe(400);
  expect(calls).toBe(0);
 }finally{global.fetch=old;}
});
test('malformed, ambiguous, out-of-span, wrong model, cutoff and tool calls never return a proposal or retry',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 const fixtures=[
  [payload,()=>completion('{bad')],
  [payload,()=>completion({old:'missing',new:'replacement'})],
  [{...payload,selection:'aa aa'},()=>completion({old:'aa',new:'bb'})],
  [payload,()=>completion({old:'const x=1;',new:''})],
  [payload,()=>completion({old:'const x=1;',new:'const x=1;'})],
  [payload,()=>completion({...valid,path:'another.js'})],
  [payload,()=>completion(valid,{model:'wrong-model'})],
  [payload,()=>completion(valid,{model:undefined})],
  [payload,()=>completion(valid,{choices:[{message:{content:JSON.stringify(valid)},finish_reason:'length'}]})],
  [payload,()=>completion(valid,{choices:[{message:{content:JSON.stringify(valid),tool_calls:[{function:{name:'calculate',arguments:'{}'}}]},finish_reason:'stop'}]})],
  [payload,()=>completion({old:'const x=1;',new:"const password='fixture-private-secret';"})]
 ];
 try{
  for(const [input,response] of fixtures){
   global.fetch=async()=>{calls.push(1);return response();};
   const r=await w.fetch(req(input),env);expect(r.status).toBe(502);const out=await r.json();expect(out.patch).toBeUndefined();expect(out.error).not.toContain('fixture-private-secret');
  }
  expect(calls).toHaveLength(fixtures.length);
  global.fetch=async()=>completion({unsupported:true});const u=await w.fetch(req(payload),env);expect((await u.json()).patch).toEqual({unsupported:true});
 }finally{global.fetch=old;}
});
test('429 and explicit cancellation return no proposal, no model switch or retries',async()=>{
 const w=await worker(),old=global.fetch;let calls=0;
 try{
  global.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:'fixture-secret-value'}}),{status:429});};
  const limited=await w.fetch(req(payload),env);expect(limited.status).toBe(429);expect(await limited.text()).not.toContain('fixture-secret');expect(calls).toBe(1);
  const ac=new AbortController();
  global.fetch=async()=>{calls++;ac.abort();return completion(valid);};
  const stopped=await w.fetch(req(payload,'/chat',ac.signal),env);expect(stopped.status).toBe(499);expect((await stopped.json()).patch).toBeUndefined();expect(calls).toBe(2);
 }finally{global.fetch=old;}
});
