const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8');
const worker=()=>import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')).then(m=>m.default);
test('untrusted browser origins are rejected before provider, authentication or rate-limit work',async()=>{
 const w=await worker(),old=global.fetch;let calls=0,limited=0;
 const env={GROQ_API_KEY:'fake-key',SIRENA_API_LIMITER:{limit:async()=>{limited++;return {success:true}}}};
 global.fetch=async()=>{calls++;return new Response(JSON.stringify({model:'qwen/qwen3.8-27b',choices:[{message:{content:'mock response'}}]}),{headers:{'Content-Type':'application/json'}})};
 try{
  for(const origin of ['https://foreign.invalid','null','https://sirena-ai.pages.dev.foreign.invalid']){
   for(const endpoint of ['/chat','/chat-stream','/multi-chat','/multi-chat-stream','/mcp/proxy']){
    const r=await w.fetch(new Request('https://worker.invalid'+endpoint,{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body:JSON.stringify({message:'mock test',provider:'qwen'})}),env);
    expect(r.status).toBe(403);expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
   }
  }
  expect(calls).toBe(0);expect(limited).toBe(0);
  // An allowed frontend still accepts JSON and returns its actual CORS header.
  for(const origin of ['https://sirena-ai.pages.dev','https://ilyha228k-star.github.io']){
   const r=await w.fetch(new Request('https://worker.invalid/chat',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({message:'mock test',provider:'qwen'})}),env);
   expect(r.status).toBe(200);expect(r.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  }
  const direct=await w.fetch(new Request('https://worker.invalid/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'mock test',provider:'qwen'})}),env);
  expect(direct.status).toBe(200);expect(calls).toBe(3);expect(limited).toBe(3);
 }finally{global.fetch=old}
});
