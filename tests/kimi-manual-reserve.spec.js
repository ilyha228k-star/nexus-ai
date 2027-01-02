const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
let workerPromise;
const worker=()=>workerPromise||=import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(m=>m.default);
const model='deepseek/deepseek-v4.1-flash-1214:free';
const env={SANDBASE_API_KEY:'fake-sand-key',ORCAROUTER_API_KEY:'fake-orca-key',SIRENA_RESERVE_OWNER_UID:'owner-mock',SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const req=(extra={},opts={})=>new Request('https://worker.invalid'+(opts.path||'/chat'),{method:'POST',headers:{'Content-Type':'application/json',...(opts.origin===false?{}:{Origin:opts.origin||'https://sirena-ai.pages.dev'}),...(opts.auth===false?{}:{Authorization:'Bearer fake-idtoken'})},body:JSON.stringify({message:'original text',provider:'deepseek-reserve',kimi_chat_reserve:true,thinking_level:'medium',...extra}),signal:opts.signal});
const response=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...headers}});
test('owner-only metadata and exact trusted route make one SandBase pinned request, no tools/history or secret',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{
  calls.push({url:String(url),body:JSON.parse(opts.body),headers:opts.headers,redirect:opts.redirect});
  if(String(url).startsWith('https://identitytoolkit.googleapis.com/'))return response({users:[{localId:'owner-mock'}]});
  return response({model,choices:[{finish_reason:'stop',message:{content:'<think>private</think>actual answer'}}]});
 };
 try{
  let meta=await(await w.fetch(new Request('https://worker.invalid/providers'),env)).json();
  expect(meta.chat_reserve).toEqual({id:'deepseek-reserve',model,for_provider:'kimi-k31',configured:true,availability:'unverified',free_only:true,automatic:false,owner_only:true});
  expect(meta.providers.map(p=>p.id)).not.toContain('deepseek-reserve');expect(JSON.stringify(meta)).not.toContain('owner-mock');expect(calls).toHaveLength(0);
  const r=await w.fetch(req(),env),d=await r.json();expect(r.status).toBe(200);
  expect(d).toMatchObject({success:true,reply:'actual answer',provider:'deepseek-reserve',model,requested_model:model,fallback_from:'kimi-k31',tool_calls:[]});
  expect(JSON.stringify(d)).not.toContain('private');expect(calls).toHaveLength(2);
  expect(calls[1]).toMatchObject({url:'https://api.sandbase.ai/v1/chat/completions',redirect:'manual',headers:{Authorization:'Bearer fake-sand-key'},body:{model,stream:false}});
  expect(calls[1].body.messages.filter(m=>m.role==='user')).toEqual([{role:'user',content:'original text'}]);expect(calls[1].body.tools).toBeUndefined();
 }finally{global.fetch=old}
});
test('owner binding absent, wrong account, no token, wrong Origin and every alternate request shape fail closed',async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url)=>{calls.push(String(url));return response({users:[{localId:'wrong-user'}]})};
 try{
  let res=await w.fetch(req(),{...env,SIRENA_RESERVE_OWNER_UID:undefined});expect(res.status).toBe(403);expect(calls).toHaveLength(0);
  let meta=await(await w.fetch(new Request('https://worker.invalid/providers'),{...env,SIRENA_RESERVE_OWNER_UID:undefined})).json();expect(meta.chat_reserve.configured).toBe(false);
  expect((await w.fetch(req(),{...env,SANDBASE_API_KEY:undefined})).status).toBe(403);
  expect((await w.fetch(req({},{origin:false}),env)).status).toBe(403);
  expect((await w.fetch(req({},{origin:'https://evil.invalid'}),env)).status).toBe(403);
  expect((await w.fetch(req({},{auth:false}),env)).status).toBe(403);
  expect(calls).toHaveLength(0);
  for(const bad of [{kimi_chat_reserve:false},{provider:'auto'},{provider:'kimi-k31'},{video_plan:true},{video_review:true},{multi_ai_mode:true},{attachments:[]},{history:[]},{tools:[]},{model:'paid'},{thinking_level:'extreme'},{message:' '}]){
   expect((await w.fetch(req(bad),env)).status).toBe(400);
  }
  expect((await w.fetch(req({},{path:'/chat-stream'}),env)).status).toBe(400);
  expect(calls).toHaveLength(0);
  expect((await w.fetch(req(),env)).status).toBe(403);expect(calls).toHaveLength(1);expect(calls[0]).toContain('identitytoolkit');
 }finally{global.fetch=old}
});
test('quota, billing, auth, mismatched alias, incomplete answer and redirect never try another provider',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  for(const outcome of [
    response({error:{message:'quota',code:429}},429),
    response({error:{message:'billing'}},402),
    response({error:{message:'auth'}},401),
    response({model:'deepseek/deepseek-v4.1-flash-1214',choices:[{finish_reason:'stop',message:{content:'wrong'}}]}),
    response({model,choices:[{finish_reason:'length',message:{content:'partial'}}]}),
    new Response(null,{status:302,headers:{Location:'https://evil.invalid'}})
  ]){
   const calls=[];global.fetch=async(url)=>{calls.push(String(url));return String(url).includes('identitytoolkit')?response({users:[{localId:'owner-mock'}]}):outcome};
   const r=await w.fetch(req(),env),d=await r.json();expect([429,502]).toContain(r.status);expect(d.success).toBeUndefined();expect(d.reply).toBeUndefined();expect(calls).toHaveLength(2);expect(calls[1]).toBe('https://api.sandbase.ai/v1/chat/completions');expect(JSON.stringify(d)).not.toContain('fake-sand-key');
  }
 }finally{global.fetch=old}
});
test('aborted session before auth completion cannot start SandBase; Stop during provider cancels upstream',async()=>{
 const w=await worker(),old=global.fetch;
 try{
  const ac=new AbortController();let count=0;
  global.fetch=async()=>{count++;ac.abort();return response({users:[{localId:'owner-mock'}]})};
  expect((await w.fetch(req({},{signal:ac.signal}),env)).status).toBe(499);expect(count).toBe(1);
  const ac2=new AbortController();count=0;
  global.fetch=async(url,opts)=>{count++;if(String(url).includes('identitytoolkit'))return response({users:[{localId:'owner-mock'}]});return new Promise((_,reject)=>{opts.signal.addEventListener('abort',()=>reject(Error('cancel')),{once:true});ac2.abort()})};
  expect((await w.fetch(req({},{signal:ac2.signal}),env)).status).toBe(499);expect(count).toBe(2);
 }finally{global.fetch=old}
});
async function open(page,owner=true){
 await page.addInitScript(({model,owner})=>{
  const original=fetch.bind(window);
  let calls=[],result='success',pending=null;window.reserveMock={calls:()=>calls.slice(),result:value=>{result=value},waiting:()=>!!pending,release(){pending?.();pending=null}};
  window.fetch=(url,opts={})=>{
   const path=String(url);
   if(path.endsWith('/providers'))return Promise.resolve(new Response(JSON.stringify({providers:['qwen','kimi-k31','glm53-flash','glm53-free'].map(id=>({id,configured:true,experimental:id!=='qwen'})),chat_reserve:{id:'deepseek-reserve',model,for_provider:'kimi-k31',configured:true,free_only:true,automatic:false,owner_only:true}})));
   if(!path.endsWith('/chat')&&!path.endsWith('/chat-stream'))return original(url,opts);
   const body=JSON.parse(opts.body);calls.push({body,headers:opts.headers,path});
   if(!body.kimi_chat_reserve)return Promise.resolve(path.endsWith('/chat-stream')?new Response(result==='partial'?'data: {"meta":{"provider":"kimi-k31","model":"moonshotai/kimi-k3.1-pro"}}\n\ndata: {"t":"partial response"}\n\n':'data: {"error":"Kimi timeout","attempts":[{"provider":"kimi-k31","model":"moonshotai/kimi-k3.1-pro","error":"Timeout"}]}\n\n'):new Response('{"error":"Kimi timeout"}',{status:502}));
   const reply=()=>new Response(JSON.stringify({success:true,reply:'DeepSeek answer',provider:'deepseek-reserve',provider_label:'DeepSeek · SandBase Free',model:result==='mismatch'?'wrong':model,requested_model:model,fallback_from:'kimi-k31',tool_calls:[]}));
   if(result==='defer')return new Promise(resolve=>pending=()=>resolve(reply()));
   if(result==='quota')return Promise.resolve(new Response('{"upstream_status":429}',{status:429}));
   if(result==='auth')return Promise.resolve(new Response('{}',{status:403}));
   return Promise.resolve(reply());
  };
 },{model,owner});
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="kimi-k31"]').disabled);
 await page.evaluate(owner=>{sirenaAuth={currentUser:owner?{uid:'owner-mock',getIdToken:async()=> 'fake-idtoken'}:null};sirenaLocalWorkspaceUid=owner?'owner-mock':null;const s=$('providerSelect');s.value='kimi-k31';s.dispatchEvent(new Event('change'));},owner);
}
async function sendKimi(page,text='original text'){
 await page.locator('#prompt').fill(text);await page.locator('#sendBtn').click();await page.waitForFunction(()=>!busy&&currentController===null);
}
test('browser: no click means no reserve; trusted click once uses raw text, preserves Kimi and single turn',async({page})=>{
 await open(page);await sendKimi(page);
 const button=page.locator('[data-kimi-reserve]');await expect(button).toBeVisible();expect(await page.evaluate(()=>reserveMock.calls().length)).toBe(1);
 await button.evaluate(b=>b.click());expect(await page.evaluate(()=>reserveMock.calls().length)).toBe(1);
 await button.click();await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await page.evaluate(()=>reserveMock.calls())).toHaveLength(2);
 const call=await page.evaluate(()=>reserveMock.calls()[1]);
 expect(call.body).toEqual({kimi_chat_reserve:true,provider:'deepseek-reserve',message:'original text',thinking_level:'medium'});expect(call.headers.Authorization).toBe('Bearer fake-idtoken');
 expect(await page.evaluate(()=>[getSelectedProvider(),settings.preferredProvider])).toEqual(['kimi-k31','kimi-k31']);
 expect(await page.evaluate(()=>chats.find(c=>c.id===currentChatId).messages.map(m=>[m.role,m.text,m.provider,m.fallback_from]))).toEqual([['user','original text',undefined,undefined],['assistant','DeepSeek answer','deepseek-reserve','kimi-k31']]);
 await expect(button).toHaveCount(0);
});
test('browser: guest, attachment and partial/other turn do not offer; fresh chat and new send expire offer',async({page})=>{
 await open(page,false);await sendKimi(page);await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 await page.evaluate(()=>{sirenaAuth.currentUser={uid:'owner-mock',getIdToken:async()=> 'fake-idtoken'};sirenaLocalWorkspaceUid='owner-mock';});
 await page.setInputFiles('#fileInput',{name:'note.txt',mimeType:'text/plain',buffer:Buffer.from('private file')});
 await sendKimi(page);await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 await sendKimi(page);await expect(page.locator('[data-kimi-reserve]')).toBeVisible();
 await page.evaluate(()=>newChat());await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 expect(await page.evaluate(()=>reserveMock.calls().some(c=>c.body.kimi_chat_reserve))).toBe(false);
});
test('browser: Stop, account cleanup, quota and model mismatch never append wrong answer or repeat reserve',async({page})=>{
 await open(page);await sendKimi(page);
 await page.evaluate(()=>reserveMock.result('defer'));
 await page.locator('[data-kimi-reserve]').click();await page.waitForFunction(()=>reserveMock.waiting());
 await page.locator('#sendBtn').click();await page.evaluate(()=>reserveMock.release());
 await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await page.evaluate(()=>chats.find(c=>c.id===currentChatId).messages.length)).toBe(1);
 await sendKimi(page);await page.evaluate(()=>reserveMock.result('defer'));await page.locator('[data-kimi-reserve]').click();await page.waitForFunction(()=>reserveMock.waiting());
 await page.evaluate(()=>{clearSirenaPrivateUI();reserveMock.release();});
 await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);await expect(page.locator('#chat')).not.toContainText('DeepSeek answer');
 for(const outcome of ['quota','auth','mismatch']){
  await sendKimi(page);await page.evaluate(outcome=>reserveMock.result(outcome),outcome);
  const before=await page.evaluate(()=>reserveMock.calls().length);
  await page.locator('[data-kimi-reserve]').click();await page.waitForFunction(()=>!busy&&currentController===null);
  expect(await page.evaluate(()=>reserveMock.calls().length)).toBe(before+1);await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
  await expect(page.locator('#chat')).not.toContainText('DeepSeek answer');
 }
});

test('browser: partial answer, other selected model and pending account namespace do not offer',async({page})=>{
 await open(page);
 await page.evaluate(()=>reserveMock.result('partial'));await sendKimi(page);
 await expect(page.locator('#chat')).toContainText('partial response');await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 await page.evaluate(()=>{reserveMock.result('success');const s=$('providerSelect');s.value='glm53-flash';s.dispatchEvent(new Event('change'))});
 await sendKimi(page);await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 await page.evaluate(()=>{const s=$('providerSelect');s.value='kimi-k31';s.dispatchEvent(new Event('change'));sirenaLocalWorkspaceUid=null;});
 await sendKimi(page);await expect(page.locator('[data-kimi-reserve]')).toHaveCount(0);
 expect(await page.evaluate(()=>reserveMock.calls().some(c=>c.body.kimi_chat_reserve))).toBe(false);
});

test('browser: Stop during Firebase token acquisition never sends reserve request',async({page})=>{
 await open(page);await sendKimi(page);
 await page.evaluate(()=>{sirenaAuth.currentUser.getIdToken=()=>new Promise(resolve=>window.releaseReserveToken=()=>resolve('fake-idtoken'))});
 await page.locator('[data-kimi-reserve]').click();await page.waitForFunction(()=>typeof releaseReserveToken==='function');
 await page.locator('#sendBtn').click();await page.evaluate(()=>releaseReserveToken());
 await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await page.evaluate(()=>reserveMock.calls().length)).toBe(1);
 await expect(page.locator('#chat')).not.toContainText('DeepSeek answer');
});
