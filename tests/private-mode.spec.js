const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
let workerPromise;
const worker=()=>workerPromise||=import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(m=>m.default);
const limiter={limit:async()=>({success:true})};
const env={SIRENA_PRIVATE_OWNER_UID:'owner-mock',GROQ_API_KEY:'fake-groq-key',sirenaapi:'fake-nim-key',SANDBASE_API_KEY:'fake-sand-key',SIRENA_RESERVE_OWNER_UID:'owner-mock',SIRENA_API_LIMITER:limiter};
const protectedPaths=['/chat','/chat-stream','/multi-chat','/multi-chat-stream','/mcp/proxy'];
const request=(path,body={message:'test'},token,method='POST',extra={})=>new Request('https://worker.invalid'+path,{method,headers:{Origin:'https://sirena-ai.pages.dev','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...extra},...(method==='POST'?{body:JSON.stringify(body)}:{})});
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
test('private mode protects every expensive route, rejects guest/query token/wrong identity before model call',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body)});return response({users:[{localId:'other-user'}]})};
 try{
  for(const p of protectedPaths){
   let r=await w.fetch(request(p),env);expect(r.status).toBe(403);expect((await r.json()).code).toBe('private_mode_owner_required');
   r=await w.fetch(request(p+'?token=fake-id-token'),env);expect(r.status).toBe(403);
  }
  expect((await w.fetch(request('/debug',{},undefined,'GET'),env)).status).toBe(403);
  expect((await w.fetch(request('/multi-chat-ws',{},undefined,'GET',{Upgrade:'websocket'}),env)).status).toBe(403);
  expect(calls).toHaveLength(0);
  for(const p of protectedPaths){
   const r=await w.fetch(request(p,{message:'test'},'fake-id-token'),env);expect(r.status).toBe(403);
  }
  expect(calls).toHaveLength(protectedPaths.length);
  for(const c of calls){expect(c.url).toContain('identitytoolkit.googleapis.com');expect(c.url).not.toContain('fake-id-token');expect(c.body).toEqual({idToken:'fake-id-token'})}
  for(const bad of ['', ' ', ' owner-mock', {bad:true}]){
   const before=calls.length;const r=await w.fetch(request('/chat',{message:'test'},'fake-id-token'),{...env,SIRENA_PRIVATE_OWNER_UID:bad});expect(r.status).toBe(403);expect((await r.json()).code).toBe('private_mode_unconfigured');expect(calls.length).toBe(before);
  }
 }finally{global.fetch=old}
});
test('metadata discloses only mode, preflight and health remain free, owner passes supported route authorization',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{
  calls.push({url:String(url),body:JSON.parse(opts.body),headers:opts.headers,redirect:opts.redirect});
  if(String(url).includes('identitytoolkit'))return response({users:[{localId:'owner-mock'}]});
  return response({model:'qwen/qwen3.8-27b',choices:[{finish_reason:'stop',message:{content:'actual reply'}}]});
 };
 try{
  let meta=await(await w.fetch(request('/providers',{},undefined,'GET'),env)).json();expect(meta.private_mode).toBe(true);expect(JSON.stringify(meta)).not.toContain('owner-mock');
  let r=await w.fetch(request('/health',{},undefined,'GET'),env);expect(r.status).toBe(200);
  expect((await w.fetch(request('/chat',{},undefined,'OPTIONS'),env)).status).toBe(200);expect(calls).toHaveLength(0);
  for(const p of ['/chat','/chat-stream']){
   const before=calls.length;const res=await w.fetch(request(p,{message:'test',provider:'qwen'},'fake-id-token'),env);
   expect(res.status).toBe(200);expect(await res.text()).toContain('actual reply');expect(calls.length).toBe(before+2);
   expect(calls[before].redirect).toBe('error');expect(calls[before+1].url).toContain('api.groq.com');
   expect(JSON.stringify(calls[before+1])).not.toContain('fake-id-token');
  }
  // Owner reaches original validation, no generation with invalid request.
  for(const p of ['/multi-chat','/multi-chat-stream']){
   const before=calls.length;const r=await w.fetch(request(p,{message:''},'fake-id-token'),env);expect(r.status).toBe(400);expect(calls.length).toBe(before+1);
  }
  let before=calls.length;r=await w.fetch(request('/mcp/proxy',{url:'http://127.0.0.1'},'fake-id-token'),env);expect(r.status).toBe(502);expect(calls.length).toBe(before+1);
  before=calls.length;r=await w.fetch(request('/debug',{},'fake-id-token','GET'),env);expect(r.status).toBe(200);expect(calls.length).toBe(before+1);
  before=calls.length;r=await w.fetch(request('/multi-chat-ws',{},'fake-id-token','GET',{Upgrade:'websocket'}),env);expect(r.status).toBe(403);expect((await r.json()).code).toBe('private_mode_websocket_disabled');expect(calls.length).toBe(before);
 }finally{global.fetch=old}
});
test('unset mode preserves public ordinary requests and all other existing auth policy; auth failure/abort never spend quota',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 const publicEnv={...env,SIRENA_PRIVATE_OWNER_UID:undefined};
 global.fetch=async(url,opts)=>{calls.push(String(url));return response({model:'qwen/qwen3.8-27b',choices:[{finish_reason:'stop',message:{content:'guest reply'}}]})};
 try{
  let r=await w.fetch(request('/chat',{message:'test',provider:'qwen'}),publicEnv);expect(r.status).toBe(200);expect(await r.text()).toContain('guest reply');expect(calls).toHaveLength(1);
  expect((await(await w.fetch(request('/providers',{},undefined,'GET'),publicEnv)).json()).private_mode).toBe(false);
  expect((await w.fetch(request('/mcp/proxy',{url:'https://example.com'}),publicEnv)).status).toBe(401);expect(calls).toHaveLength(1);
  for(const mode of ['error','bad','abort']){
   const ac=new AbortController(),before=calls.length;
   global.fetch=async url=>{calls.push(String(url));if(mode==='error')throw Error('private token secret');if(mode==='abort')ac.abort();return response(mode==='bad'?{users:[{localId:'owner-mock'},{localId:'another'}]}:{users:[{localId:'owner-mock'}]})};
   const req=new Request('https://worker.invalid/chat',{method:'POST',headers:{Authorization:'Bearer fake-id-token',Origin:'https://sirena-ai.pages.dev','Content-Type':'application/json'},body:JSON.stringify({message:'test'}),signal:ac.signal});
   r=await w.fetch(req,env);expect(r.status).toBe(mode==='abort'?499:403);expect(calls.length).toBe(before+1);expect(calls.at(-1)).toContain('identitytoolkit');expect(await r.text()).not.toContain('private token secret');
  }
 }finally{global.fetch=old}
});
test('private gate covers hidden video/review/reserve flags and reserve same-owner auth is not repeated',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{
  calls.push({url:String(url),body:JSON.parse(opts.body)});
  if(String(url).includes('identitytoolkit'))return response({users:[{localId:'owner-mock'}]});
  return response({model:'deepseek/deepseek-v4.1-flash-1214:free',choices:[{finish_reason:'stop',message:{content:'answer'}}]});
 };
 try{
  for(const body of [{message:'test',provider:'deepseek-reserve',video_plan:true,video_scene_count:1},{message:'test',video_review:true},{message:'test',provider:'deepseek-reserve',kimi_chat_reserve:true,thinking_level:'medium'}]){
   expect((await w.fetch(request('/chat',body),env)).status).toBe(403);
  }
  expect(calls).toHaveLength(0);
  const body={message:'test',provider:'deepseek-reserve',kimi_chat_reserve:true,thinking_level:'medium'};
  expect((await w.fetch(request('/chat',body,'fake-id-token'),env)).status).toBe(200);
  expect(calls).toHaveLength(2);expect(calls[1].url).toBe('https://api.sandbase.ai/v1/chat/completions');expect(JSON.stringify(calls[1])).not.toContain('fake-id-token');
  calls.length=0;
  expect((await w.fetch(request('/chat',body,'fake-id-token'),{...env,SIRENA_RESERVE_OWNER_UID:'different-owner'})).status).toBe(403);
  expect(calls).toHaveLength(2);expect(calls.every(c=>c.url.includes('identitytoolkit'))).toBe(true);
 }finally{global.fetch=old}
});
async function open(page,{privateMode=true,owner=false}={}){
 await page.addInitScript(({privateMode})=>{
  const original=fetch.bind(window);let calls=[],tokens=0,meta=privateMode,responseMode='success',socketCount=0;
  window.WebSocket=class {constructor(){socketCount++;throw Error('test socket');}};
  window.privateMock={calls:()=>calls.slice(),tokens:()=>tokens,mode:v=>{meta=v},response:v=>{responseMode=v},sockets:()=>socketCount,token(){tokens++;return Promise.resolve('fake-owner-id-token')}};
  window.fetch=(url,opts={})=>{
   const p=String(url);
   if(p.endsWith('/providers'))return Promise.resolve(new Response(JSON.stringify({...(meta===undefined?{}:{private_mode:meta}),providers:['qwen','kimi-k31','glm53-flash','glm53-free'].map(id=>({id,configured:true,experimental:id!=='qwen'})),chat_reserve:{id:'deepseek-reserve',model:'deepseek/deepseek-v4.1-flash-1214:free',for_provider:'kimi-k31',configured:true,free_only:true,automatic:false,owner_only:true}})));
   if(!p.endsWith('/chat')&&!p.endsWith('/chat-stream')&&!p.endsWith('/multi-chat'))return original(url,opts);
   const body=JSON.parse(opts.body);calls.push({url:p,headers:opts.headers,body,redirect:opts.redirect});
   if(responseMode==='forbidden')return Promise.resolve(new Response('{"error":"Личный режим SIRENA: войди в аккаунт владельца и обнови список моделей.","code":"private_mode_owner_required"}',{status:403}));
   if(responseMode==='fallback'&&p.endsWith('/chat-stream'))return Promise.resolve(new Response('{}',{status:503}));
   const replyMeta={provider:body.provider==='auto'?'qwen':body.provider,model:body.provider==='kimi-k31'?'moonshotai/kimi-k3.1-pro':'qwen/qwen3.8-27b',requested_model:'moonshotai/kimi-k3.1-pro'};
   if(p.endsWith('/chat-stream'))return Promise.resolve(new Response('data: '+JSON.stringify({meta:replyMeta})+'\n\ndata: {"t":"test answer"}\n\ndata: {"done":true}\n\n'));
   return Promise.resolve(new Response(JSON.stringify({success:true,reply:'test answer',...replyMeta})));
  };
 },{privateMode});
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="kimi-k31"]').disabled);
 if(owner)await page.evaluate(()=>{sirenaAuth={currentUser:{uid:'owner-mock',getIdToken:()=>privateMock.token()}};sirenaLocalWorkspaceUid='owner-mock';});
}
async function send(page,text='private test'){
 await page.locator('#prompt').fill(text);await page.locator('#sendBtn').click();await page.waitForFunction(()=>!busy&&currentController===null);
}
test('browser: guest private-mode draft stays unsent, public guest flow unchanged',async({page})=>{
 await open(page);await send(page);
 expect(await page.evaluate(()=>privateMock.calls().length)).toBe(0);
 await expect(page.locator('#prompt')).toHaveValue('private test');
 expect(await page.locator('#prompt').evaluate(e=>e.validationMessage)).toContain('Личный режим');
 await page.evaluate(async()=>{privateMock.mode(false);await loadProviders();});
 await send(page);
 const calls=await page.evaluate(()=>privateMock.calls());expect(calls).toHaveLength(1);expect(calls[0].headers.Authorization).toBeUndefined();
 expect(await page.evaluate(()=>privateMock.tokens())).toBe(0);await expect(page.locator('#chat')).toContainText('test answer');
});
test('browser: owner explicit SSE, JSON fallback and animation use only trusted HTTPS Authorization',async({page})=>{
 await open(page,{owner:true});
 await page.evaluate(()=>{const s=$('providerSelect');s.value='kimi-k31';s.dispatchEvent(new Event('change'));});
 await send(page);
 await page.evaluate(()=>privateMock.response('fallback'));await send(page);
 await page.evaluate(async()=>{await requestSirenaChatApi({requestMessage:'video plan',history:[],attachmentData:[],signal:new AbortController().signal,requestOptions:{provider:'kimi-k31',thinkingLevel:'low'},videoPlan:true,videoSceneCount:1});});
 const calls=await page.evaluate(()=>privateMock.calls());expect(calls).toHaveLength(4);
 for(const c of calls){expect(c.url).toMatch(/^https:\/\/nexusaiapi\.ilyha228k\.workers\.dev\/chat(?:-stream)?$/);expect(c.headers.Authorization).toBe('Bearer fake-owner-id-token');expect(c.redirect).toBe('error');expect(JSON.stringify(c.body)).not.toContain('fake-owner-id-token');}
 expect(await page.evaluate(()=>getSelectedProvider())).toBe('kimi-k31');
 expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).not.toContain('fake-owner-id-token');
});
test('browser: signed-in default public mode does not request/transmit token; stale metadata forbidden does not retry',async({page})=>{
 await open(page,{privateMode:false,owner:true});
 await page.evaluate(()=>{const s=$('providerSelect');s.value='kimi-k31';s.dispatchEvent(new Event('change'));});await send(page);
 expect(await page.evaluate(()=>sirenaInferenceResults.get('kimi-k31').category)).toBe('success');
 expect((await page.evaluate(()=>privateMock.calls()))[0].headers.Authorization).toBeUndefined();expect(await page.evaluate(()=>privateMock.tokens())).toBe(0);
 await page.evaluate(()=>privateMock.response('forbidden'));await send(page);
 expect(await page.evaluate(()=>privateMock.calls().length)).toBe(2);await expect(page.locator('#chat')).toContainText('обнови список моделей');
 expect(await page.evaluate(()=>sirenaInferenceResults.get('kimi-k31').category)).toBe('success');await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
});
test('browser: Stop/account cleanup while token pending prevents request, metadata missing does not reopen private mode',async({page})=>{
 await open(page,{owner:true});
 await page.evaluate(async()=>{privateMock.mode(undefined);await loadProviders();sirenaAuth.currentUser.getIdToken=()=>new Promise(resolve=>window.releasePrivateToken=()=>resolve('fake-owner-id-token'));});
 expect(await page.evaluate(()=>sirenaPrivateModeActive())).toBe(true);
 await page.locator('#prompt').fill('private test');await page.locator('#sendBtn').click();await page.waitForFunction(()=>typeof releasePrivateToken==='function');
 await page.locator('#sendBtn').click();await page.evaluate(()=>releasePrivateToken());await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await page.evaluate(()=>privateMock.calls().length)).toBe(0);
 await page.evaluate(()=>{window.releasePrivateToken=null;});
 await page.locator('#prompt').fill('private next');await page.locator('#sendBtn').click();await page.waitForFunction(()=>typeof releasePrivateToken==='function');
 await page.evaluate(()=>{clearSirenaPrivateUI();sirenaAuth.currentUser={uid:'other',getIdToken:()=>privateMock.token()};sirenaLocalWorkspaceUid='other';releasePrivateToken();});
 await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await page.evaluate(()=>privateMock.calls().length)).toBe(0);
});
test('browser: private mode blocks unsupported WebSocket team and ORIGIN without network or token in URL',async({page})=>{
 await open(page,{owner:true});
 const result=await page.evaluate(async()=>{
  try{await tryMultiAiLive({message:'test'},new AbortController().signal)}catch(e){return e.message}
 });
 expect(result).toContain('команда');
 await page.evaluate(()=>originTeacherGenerate?.click());
 expect(await page.evaluate(()=>privateMock.sockets())).toBe(0);expect(await page.evaluate(()=>privateMock.calls().length)).toBe(0);
 expect(await page.evaluate(()=>originEl('originTeacherStatus')?.textContent)).toContain('ORIGIN пока отключён');
 await page.evaluate(()=>showView('settingsView'));await page.locator('[data-settings-tab="models"]').click();
 await expect(page.locator('#settingsProviderMetadataStatus')).toContainText('Личный режим');
});

test('browser: failed local owner token does not masquerade as provider failure or offer another route',async({page})=>{
 await open(page,{owner:true});
 await page.evaluate(()=>{const s=$('providerSelect');s.value='kimi-k31';s.dispatchEvent(new Event('change'));sirenaAuth.currentUser.getIdToken=async()=>{throw Error('private secret')}});
 await send(page);
 expect(await page.evaluate(()=>privateMock.calls().length)).toBe(0);
 expect(await page.evaluate(()=>sirenaInferenceResults.size)).toBe(0);
 await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 await expect(page.locator('#chat')).not.toContainText('private secret');
 await expect(page.locator('#chat')).toContainText('Войди снова');
});
