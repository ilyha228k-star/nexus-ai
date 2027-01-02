const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const w=()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8')).toString('base64')).then(m=>m.default);
const env={GROQ_API_KEY:'fake-key',sirenaapi:'fake-nim',OPENROUTER_API_KEY:'fake-or',SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
function req(provider,extra={},stream=false){return new Request('https://worker.invalid/'+(stream?'chat-stream':'chat'),{method:'POST',headers:{Origin:'https://sirena-ai.pages.dev','Content-Type':'application/json'},body:JSON.stringify({message:'Write a simple file',provider,thinking_level:'low',...extra})});}
const makeReply=(model,text,reason='length',calls)=>new Response(JSON.stringify({model,choices:[{message:{content:text,...(calls?{tool_calls:calls}:{})},finish_reason:reason}]}),{headers:{'Content-Type':'application/json'}});
test('Qwen truncated text is honestly returned once; truncated tool instructions are never executed',async()=>{
 const worker=await w(),old=global.fetch,calls=[];
 global.fetch=async(url,options)=>{const b=JSON.parse(options.body);calls.push(b);return makeReply(b.model,'Partial code <sirena_tool>{"name":"calculate","arguments":{"expression":"1+1"}}</sirena_tool>','length',[{function:{name:'calculate',arguments:'{}'}}]);};
 try{
  const r=await worker.fetch(req('qwen'),env),j=await r.json();expect(r.status).toBe(200);expect(j).toMatchObject({success:true,provider:'qwen',incomplete:true,reply:'Partial code',tool_calls:[]});expect(calls).toHaveLength(1);
  global.fetch=async(url,options)=>{const b=JSON.parse(options.body);calls.push(b);return makeReply(b.model,'','length',[{function:{name:'calculate',arguments:'{}'}}]);};
  expect((await worker.fetch(req('qwen'),env)).status).toBe(502);expect(calls).toHaveLength(2);
 }finally{global.fetch=old}
});
test('exact experimental length cutoffs carry incomplete metadata, and video plans reject known truncation',async()=>{
 const worker=await w(),old=global.fetch,calls=[];
 global.fetch=async(url,options)=>{const b=JSON.parse(options.body);calls.push(b);
 if(b.model==='moonshotai/kimi-k3.1-pro'){
 const meta=JSON.stringify({model:b.model,choices:[{delta:{content:'Only visible',reasoning_content:'SECRET_REASONING'},finish_reason:null}]});
 const done=JSON.stringify({model:b.model,choices:[{delta:{},finish_reason:'length'}]});
 return new Response('data: '+meta+'\n\ndata: '+done+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
 }return makeReply(b.model,'Partial GLM');
 };
 try{
  const r=await worker.fetch(req('kimi-k31',{},true),env);expect(r.status).toBe(200);const s=await r.text();expect(s).toContain('"incomplete":true');expect(s).toContain('Only visible');expect(s).not.toContain('SECRET_REASONING');expect(s).toContain('"done":true');
  const g=await worker.fetch(req('glm53-free'),env);expect(await g.json()).toMatchObject({success:true,incomplete:true,provider:'glm53-free',reply:'Partial GLM'});
  const p=await worker.fetch(req('kimi-k31',{video_plan:true,video_scene_count:1}),env);expect(p.status).toBe(502);expect(calls).toHaveLength(3);
 }finally{global.fetch=old}
});
test('actual chat shows a truncated answer and never creates executable project artifacts, including after reopening',async({page})=>{
 await page.addInitScript(()=>{const old=window.fetch.bind(window);window.fetch=(url,opts)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:['qwen','kimi-k31','glm53-flash','glm53-free'].map(id=>({id,configured:true}))}))):old(url,opts);});
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>document.querySelector('#providerMetadataStatus').hidden&&!document.querySelector('#providerSelect [value="qwen"]').disabled);
 const sample='Partial copy\n\n\`\`\`html\n<!doctype html><h1>Incomplete</h1>\n\`\`\`';
 await page.evaluate(sample=>{
  const s=document.querySelector('#providerSelect');s.value='qwen';s.dispatchEvent(new Event('change'));
  window.__partialCalls=0;const old=window.fetch;
  window.fetch=async(url,opts)=>{if(String(url).includes('/chat-stream')){window.__partialCalls++;window.__partialProvider=JSON.parse(opts.body).provider;return new Response('data: '+JSON.stringify({meta:{provider:'qwen',model:'qwen/qwen3.8-27b',incomplete:true}})+'\n\ndata: '+JSON.stringify({t:sample})+'\n\ndata: {"done":true}\n\n');}return old(url,opts);};
 },sample);
 await page.locator('#prompt').fill('test partial artifact');await page.locator('#sendBtn').click();await page.waitForFunction(()=>!busy&&currentController===null);
 expect(await page.evaluate(()=>window.__partialCalls)).toBe(1);expect(await page.evaluate(()=>window.__partialProvider)).toBe('qwen');
 const response=page.locator('.message.assistant').last();await expect(response).toContainText('Partial copy');await expect(response).toContainText('ответ не завершён');
 expect(await response.locator('.html-preview-card').count()).toBe(0);
 expect(await page.evaluate(()=>sirenaInferenceResults.get('qwen')?.category)).toBe('truncated');
 await page.evaluate(()=>openChat(currentChatId));expect(await page.locator('.message.assistant').last().locator('.html-preview-card').count()).toBe(0);
});
