const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
let workerPromise;
const worker=()=>workerPromise||=import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(x=>x.default);
const env={sirenaapi:'fake-nim',OPENROUTER_API_KEY:'fake-router',GROQ_API_KEY:'fake-groq',GEMINI_API_KEY:'fake-gemini',SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const routes={
 'kimi-k31':{model:'moonshotai/kimi-k3.1-pro',url:'https://integrate.api.nvidia.com/v1/chat/completions'},
 'glm53-flash':{model:'z-ai/glm-5.3-flash',url:'https://integrate.api.nvidia.com/v1/chat/completions'},
 'glm53-free':{model:'z-ai/glm-5.3:free',url:'https://openrouter.ai/api/v1/chat/completions'}
};
const req=(data,endpoint='/chat')=>new Request('https://worker.invalid'+endpoint,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://sirena-ai.pages.dev'},body:JSON.stringify({message:'JSON plan',...data})});
const plan=JSON.stringify({scenes:[{layers:[{type:'circle',r:.12}]}],continuity:'test'});
const reply=(content,model)=>new Response(JSON.stringify({model,choices:[{message:{content,reasoning_content:'PRIVATE_REASONING'}}]}),{headers:{'Content-Type':'application/json'}});
test('provider metadata advertises only configured experimental options, not successful availability',async()=>{
 const w=await worker(),old=global.fetch;let calls=0;global.fetch=async()=>{calls++;throw Error('never expected');};
 try{
  const res=await w.fetch(new Request('https://worker.invalid/providers',{headers:{Origin:'https://sirena-ai.pages.dev'}}),env),data=await res.json();
  expect(res.status).toBe(200);expect(calls).toBe(0);expect(data.build).toBe('sirena-owner-reserve-mcp-v30');expect(data.default).toBe('auto');
  for(const [id,{model}] of Object.entries(routes))expect(data.providers.find(x=>x.id===id)).toMatchObject({id,model,configured:true,experimental:true,availability:'unverified',free_only:true,text_only:true});
  expect(data.providers.map(x=>x.id)).toEqual(['qwen','kimi-k31','glm53-flash','glm53-free']);
 }finally{global.fetch=old;}
});
test('all experimental provider IDs pin exact free upstream model, safe body, no secret or reasoning exposed',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({url:String(url),body});return reply('<think>PRIVATE_REASONING</think>'+plan,body.model);};
 try{
  for(const [id,route] of Object.entries(routes)){
   for(const retry of [false,true]){
    calls.length=0;
    const r=await w.fetch(req({provider:id,video_plan:true,video_scene_count:1,video_plan_retry:retry,model:'arbitrary/paid',models:['paid'],route:'fallback',plugins:[{id:'web'}]}),env),d=await r.json();
    expect(r.status).toBe(200);expect(d.provider).toBe(id);expect(d.requested_model).toBe(route.model);expect(d.model).toBe(route.model);expect(d.fallback_from).toBeUndefined();expect(d.reply).not.toContain('PRIVATE_REASONING');expect(JSON.parse(d.reply).scenes).toHaveLength(1);expect(calls).toHaveLength(1);
    const {url,body}=calls[0];expect(url).toBe(route.url);expect(body.model).toBe(route.model);expect(body.tools).toBeUndefined();expect(body.models).toBeUndefined();expect(body.route).toBeUndefined();expect(body.plugins).toBeUndefined();expect(body.chat_template_kwargs).toBeUndefined();expect(body.stream).toBe(id!=='glm53-free');
    if(id==='glm53-free')expect(body.provider).toEqual({allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0}});
    else expect(body.provider).toBeUndefined();
    if(id==='kimi-k31')expect(body.reasoning_effort).toBe('low');else expect(body.reasoning_effort).toBeUndefined();
   }
  }
 }finally{global.fetch=old;}
});
test('experimental quota, malformed plans, model mismatch, missing binding, visual reference and arbitrary upstream IDs fail closed',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 try{
  for(const [id,route] of Object.entries(routes)){
   for(const [status,content,model,expected] of [[429,'','',429],[200,'incorrect json',route.model,502],[200,plan,'other/paid-model',502],[200,plan,undefined,502]]){
    calls.length=0;
    global.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return status===429?new Response(JSON.stringify({error:{message:'rate limited'}}),{status}):reply(content,model);};
    const r=await w.fetch(req({provider:id,video_plan:true,video_scene_count:1}),env),d=await r.json();expect(r.status).toBe(expected);expect(calls).toHaveLength(1);expect(calls[0].model).toBe(route.model);expect(d.attempts).toHaveLength(1);
   }
   calls.length=0;
   const noKey={...env,sirenaapi:undefined,OPENROUTER_API_KEY:undefined};
   expect((await w.fetch(req({provider:id,video_plan:true,video_scene_count:1}),noKey)).status).toBe(500);
   expect((await w.fetch(req({provider:id,video_plan:true,video_scene_count:1,attachments:[{name:'ref.png',mime_type:'image/png',data:'aGVsbG8='}]}),env)).status).toBe(400);
   expect(calls).toHaveLength(0);
  }
  expect((await w.fetch(req({provider:'z-ai/glm-5.3'}),env)).status).toBe(400);
  for(const endpoint of ['/multi-chat','/multi-chat-stream'])expect((await w.fetch(req({provider:'kimi-k31'},endpoint),env)).status).toBe(400);
  expect((await w.fetch(req({provider:'kimi-k31',multi_ai_mode:true}),env)).status).toBe(400);
  expect(calls).toHaveLength(0);
 }finally{global.fetch=old;}
});
test('normal explicit experimental text chat and SSE preserve exact route; Auto unchanged, OpenRouter alias reported',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return reply('answer',b.model==='z-ai/glm-5.3:free'?'z-ai/glm-5.3':b.model);};
 try{
  for(const id of Object.keys(routes)){
   calls.length=0;let r=await w.fetch(req({provider:id}),env),d=await r.json();expect(r.status).toBe(200);expect(d.provider).toBe(id);expect(d.requested_model).toBe(routes[id].model);expect(d.fallback_from).toBeUndefined();expect(calls).toHaveLength(1);expect(calls[0].tools).toBeUndefined();
   if(id==='glm53-free')expect(d.model).toBe('z-ai/glm-5.3');
   calls.length=0;r=await w.fetch(req({provider:id},'/chat-stream'),env);const stream=await r.text();expect(stream).toContain('"provider":"'+id+'"');expect(calls).toHaveLength(1);
  }
  calls.length=0;const r=await w.fetch(req({provider:'auto'}),env);expect(r.status).toBe(200);expect(calls[0].model).toBe('qwen/qwen3.8-27b');
  calls.length=0;global.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return new Response(JSON.stringify({error:{message:'rate limited'}}),{status:429});};
  const stream=await (await w.fetch(req({provider:'glm53-free'},'/chat-stream'),env)).text();expect(stream).toContain('"status":429');expect(calls).toHaveLength(1);
 }finally{global.fetch=old;}
});
test('user picker pins one experimental route, and supported Auto cartoon uses the compact planner',async({page})=>{
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(ids=>{
  const original=window.fetch;
  window.fetch=(url,...args)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:[...ids.map(id=>({id,configured:true,experimental:true})),{id:'nemotron',configured:true}]}),{headers:{'Content-Type':'application/json'}})):original(url,...args);
 },Object.keys(routes));
 await page.goto('/');
 await page.evaluate(()=>loadProviders());
 await page.waitForFunction(()=>!document.querySelector('[value="kimi-k31"]').disabled);
 await page.locator('#providerTrigger').click();
 await page.locator('[data-provider="kimi-k31"]').click();
 await expect(page.locator('#providerCurrent')).toContainText('Kimi K3.1 Pro');
 await page.evaluate(()=>{window.requestSirenaChatApi=async request=>{(window._seen||=[]).push({provider:request.requestOptions.provider,compact:request.compactVideoPlan===true});throw Object.assign(Error('rate limited'),{status:429});}});
 await page.evaluate(()=>showView('animationsView'));
 await page.selectOption('#cfDuration','5 секунд');
 await page.uncheck('#cfVoice');await page.uncheck('#cfCaptions');await page.fill('#cfPrompt','Пеликан едет на велосипеде');await page.click('#cfCreate');
 await expect(page.locator('#cfStatus')).toContainText('Лимит');
 expect(await page.evaluate(()=>window._seen)).toEqual([{provider:'kimi-k31',compact:false}]);
 await page.evaluate(()=>{const el=document.querySelector('#providerSelect');el.value='auto';el.dispatchEvent(new Event('change'));window._seen=[];});
 await page.fill('#cfPrompt','Пеликан едет на велосипеде');await page.click('#cfCreate');
 await expect(page.locator('#cfStatus')).toContainText('Лимит');
 expect(await page.evaluate(()=>window._seen)).toEqual([{provider:'auto',compact:true}]);
});
test('expanded provider picker is scrollable and lower experimental rows are clickable at desktop and phone widths',async({page})=>{
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(ids=>{
  const original=window.fetch;
  window.fetch=(url,...args)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:ids.map(id=>({id,configured:true,experimental:true}))}),{headers:{'Content-Type':'application/json'}})):original(url,...args);
 },Object.keys(routes));
 await page.goto('/');
 await page.evaluate(()=>loadProviders());
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:720});
  for(const id of Object.keys(routes)){
   await page.locator('#providerTrigger').click();
   const menu=page.locator('#providerMenu');
   await expect(menu).toBeVisible();
   const bounds=await menu.evaluate(node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom,viewport:innerWidth,height:innerHeight,clipped:node.scrollHeight>node.clientHeight};});
   expect(bounds.left).toBeGreaterThanOrEqual(-1);expect(bounds.right).toBeLessThanOrEqual(bounds.viewport+1);expect(bounds.bottom).toBeLessThanOrEqual(bounds.height+1);
   await page.locator('[data-provider="'+id+'"]').click();
   expect(await page.evaluate(()=>getSelectedProvider())).toBe(id);
   await expect(menu).toBeHidden();
  }
 }
});
test('only explicitly pinned NVIDIA chat and video allow 75s; Auto and OpenRouter stay at 35s',async()=>{
 const w=await worker(),oldFetch=global.fetch,oldTimeout=global.setTimeout,seen=[];
 try{
  global.setTimeout=(fn,ms,...args)=>{seen.push(ms);return oldTimeout(fn,ms,...args);};
  global.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);return reply(plan,body.model);};
  for(const [id,video,expected] of [['kimi-k31',true,75000],['glm53-flash',true,75000],['kimi-k31',false,75000],['glm53-flash',false,75000],['glm53-free',true,35000],['auto',true,35000],['qwen',true,35000]]){
   seen.length=0;const r=await w.fetch(req({provider:id,video_plan:video,video_scene_count:1}),env);expect(r.status).toBe(200);expect(seen).toContain(expected);expect(seen).not.toContain(expected===35000?75000:35000);
  }
 }finally{global.fetch=oldFetch;global.setTimeout=oldTimeout;}
});
test('75s scope still cancels immediately on Stop and timeout has no provider fallback',async()=>{
 const w=await worker(),oldFetch=global.fetch,oldTimeout=global.setTimeout;
 let calls=0,upstreamAborted=false;const cancel=new AbortController();
 try{
  global.fetch=async(url,opts)=>{calls++;return await new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>{upstreamAborted=true;reject(new Error('abort'));},{once:true}); if(calls===1)queueMicrotask(()=>cancel.abort());});};
  const request=new Request(req({provider:'kimi-k31',video_plan:true,video_scene_count:1}),{signal:cancel.signal});
  const cancelled=await w.fetch(request,env);expect(cancelled.status).toBe(499);expect(upstreamAborted).toBe(true);expect(calls).toBe(1);
  calls=0;upstreamAborted=false;
  global.setTimeout=(fn,ms,...args)=>oldTimeout(fn,ms===75000?5:ms,...args);
  // Distinguish the subsequent run from the user-stop case.
  global.fetch=async(url,opts)=>{calls++;return await new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>{upstreamAborted=true;reject(new Error('abort'));},{once:true}));};
  const timed=await w.fetch(req({provider:'glm53-flash',video_plan:true,video_scene_count:1}),env),data=await timed.json();
  expect(timed.status).toBe(502);expect(data.attempts).toHaveLength(1);expect(data.attempts[0].error).toBe('Timeout');expect(upstreamAborted).toBe(true);expect(calls).toBe(1);
 }finally{global.fetch=oldFetch;global.setTimeout=oldTimeout;}
});
test('strict ordinary and animation route allowlists reject all removed models; internal GPT-OSS plan only',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return reply(plan,b.model);};
 try{
  for(const id of ['nemotron','muse','flint','cohere','gemini','openrouter','groq20','groq']){
   expect((await w.fetch(req({provider:id}),env)).status).toBe(400);
   expect((await w.fetch(req({provider:id},'/chat-stream'),env)).status).toBe(400);
   expect((await w.fetch(req({provider:id,video_plan:true,video_scene_count:1},'/multi-chat'),env)).status).toBe(400);
   if(id!=='groq')expect((await w.fetch(req({provider:id,video_plan:true,video_scene_count:1}),env)).status).toBe(400);
  }
  expect(calls).toHaveLength(0);
  let r=await w.fetch(req({provider:'groq',video_plan:true,video_scene_count:1}),env),d=await r.json();
  expect(r.status).toBe(200);expect(d.provider).toBe('groq');expect(calls.map(x=>x.model)).toEqual(['openai/gpt-oss-120b']);
  expect(calls[0].response_format).toEqual({type:'json_object'});
  calls.length=0;global.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push(b);return new Response(JSON.stringify({error:{message:'rate limited'}}),{status:429});};
  r=await w.fetch(req({provider:'auto'}),env);expect(r.status).toBe(429);expect(calls.map(x=>x.model)).toEqual(['qwen/qwen3.8-27b']);
 }finally{global.fetch=old;}
});
test('menu and settings retain exactly Auto plus 4 options; stale historical saved provider becomes Auto',async({page})=>{
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(ids=>{
  localStorage.setItem('nexus_provider','nemotron');
  const original=window.fetch;
  window.fetch=(url,...args)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:['qwen',...ids].map(id=>({id,configured:true,experimental:id!=='qwen'}))}),{headers:{'Content-Type':'application/json'}})):original(url,...args);
 },Object.keys(routes));
 await page.goto('/');await page.evaluate(()=>loadProviders());
 const state=await page.evaluate(()=>({saved:JSON.parse(localStorage.getItem('nexus_settings')).preferredProvider,legacy:localStorage.getItem('nexus_provider'),selected:getSelectedProvider(),menu:[...document.querySelectorAll('#providerMenu [data-provider]')].map(n=>n.dataset.provider),settings:[...document.querySelector('#settingsProvider').options].map(o=>o.value),historical:providerTagText({provider:'nemotron',model:'old'})}));
 const ids=['auto','qwen',...Object.keys(routes)];
 expect(state.saved).toBe('auto');expect(state.legacy).toBeNull();expect(state.selected).toBe('auto');expect(state.menu).toEqual(ids);expect(state.settings).toEqual(ids);expect(state.historical).toContain('Nemotron');
 await expect(page.locator('[data-provider="qwen"]')).toContainText('Groq');
});

test('NVIDIA native stream buffers the answer, ignores separate reasoning and rejects an unverified or incomplete stream',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 const frames=(events)=>new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
 try{
  for(const id of ['kimi-k31','glm53-flash']){
   const model=routes[id].model;calls.length=0;
   global.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return frames([{model,choices:[{delta:{reasoning_content:'PRIVATE_REASONING'}}]},{model,choices:[{delta:{content:'TEST-'}}]},{model,choices:[{delta:{content:'OK'},finish_reason:'stop'}]}]);};
   for(const endpoint of ['/chat','/chat-stream']){
    const r=await w.fetch(req({provider:id},endpoint),env),body=await r.text();
    expect(r.status).toBe(200);expect(body).toContain('TEST-OK');expect(body).not.toContain('PRIVATE_REASONING');
   }
   expect(calls.every(c=>c.stream===true&&c.model===model)).toBe(true);
   for(const events of [[{model:'other/paid',choices:[{delta:{content:'bad'},finish_reason:'stop'}]}],[{model,choices:[{delta:{content:'partial'}}]}],[{choices:[{delta:{content:'unknown'},finish_reason:'stop'}]}]]){
    global.fetch=async()=>frames(events);
    const r=await w.fetch(req({provider:id}),env);expect(r.status).toBe(502);
   }
  }
 }finally{global.fetch=old;}
});
test('NVIDIA queues poll the same validated request without repeating generation; invalid ID and 429 stop',async()=>{
 const w=await worker(),old=global.fetch,oldTimeout=global.setTimeout,calls=[];
 const id='aa909fa0-3f20-4ca1-9d12-deadbeef1234';
 try{
  global.setTimeout=(fn,ms,...args)=>oldTimeout(fn,ms===2500?1:ms,...args);
  for(const provider of ['kimi-k31','glm53-flash']){
   calls.length=0;global.fetch=async(url,opts)=>{
    calls.push({url:String(url),method:opts.method||'GET'});
    if(calls.length===1)return new Response('{}',{status:202,headers:{'nvcf-reqid':id}});
    if(calls.length===2)return new Response('{}',{status:202});
    return reply('TEST-OK',routes[provider].model);
   };
   const response=await w.fetch(req({provider}),env),data=await response.json();
   expect(response.status).toBe(200);expect(data.reply).toBe('TEST-OK');
   expect(calls).toEqual([{url:routes[provider].url,method:'POST'},...Array(2).fill({url:'https://integrate.api.nvidia.com/v1/status/'+id,method:'GET'})]);
  }
  calls.length=0;global.fetch=async()=>{calls.push(1);return new Response('{}',{status:202,headers:{'nvcf-reqid':'https://evil.invalid'}});};
  expect((await w.fetch(req({provider:'kimi-k31'}),env)).status).toBe(502);expect(calls).toHaveLength(1);
  calls.length=0;global.fetch=async()=>{calls.push(1);return new Response('{}',{status:429});};
  expect((await w.fetch(req({provider:'glm53-flash'}),env)).status).toBe(429);expect(calls).toHaveLength(1);
 }finally{global.fetch=old;global.setTimeout=oldTimeout;}
});
test('normal NVIDIA chat timeout is bounded, reported accurately and does not change model',async()=>{
 const w=await worker(),oldFetch=global.fetch,oldTimeout=global.setTimeout;let calls=0;
 try{
  global.setTimeout=(fn,ms,...args)=>oldTimeout(fn,ms===75000?5:ms,...args);
  global.fetch=async(url,opts)=>{calls++;return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error('abort')),{once:true}));};
  const r=await w.fetch(req({provider:'kimi-k31'},'/chat-stream'),env),body=await r.text();
  expect(body).toContain('75 секунд');expect(body).toContain('"error":"Timeout"');expect(calls).toBe(1);
 }finally{global.fetch=oldFetch;global.setTimeout=oldTimeout;}
});
