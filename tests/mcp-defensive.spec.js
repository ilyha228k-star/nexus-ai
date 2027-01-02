const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const workerSource=fs.readFileSync(path.join(__dirname,'../worker.js'),'utf8');
const worker=()=>import('data:text/javascript;base64,'+Buffer.from(workerSource).toString('base64')).then(m=>m.default);
const env={SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const call={action:'call',url:'https://mcp.example.net/mcp',token:'fixture-mcp-secret',sessionId:'test-session',protocolVersion:'2025-03-26',toolName:'read',arguments:{}};
const request=payload=>new Request('https://worker.invalid/mcp/proxy',{method:'POST',headers:{Authorization:'Bearer fixture-id-token',Origin:'https://sirena-ai.pages.dev','Content-Type':'application/json'},body:JSON.stringify(payload)});
const reply=(id,result)=>new Response(JSON.stringify({jsonrpc:'2.0',id,result}),{headers:{'Content-Type':'application/json'}});
async function mockFetch(testBody){
 const w=await worker(),old=global.fetch;let remote=[];
 global.fetch=async(url,opts)=>{
  if(String(url).startsWith('https://identitytoolkit.googleapis.com/'))return new Response(JSON.stringify({users:[{localId:'fixture-user'}]}),{headers:{'Content-Type':'application/json'}});
  remote.push({url:String(url),opts,payload:JSON.parse(opts.body)});
  return testBody.remote(remote.at(-1),remote.length);
 };
 try {await testBody.run(w,remote);} finally {global.fetch=old;}
}

test('MCP enforces decoded response byte cap incrementally, cancels upstream before EOF',async()=>{
 let pulled=0,cancelled=false;
 await mockFetch({
  remote:()=>new Response(new ReadableStream({
    pull(controller){pulled++;if(pulled>12){controller.close();return;}controller.enqueue(new Uint8Array(500000).fill(32));},
    cancel(){cancelled=true;}
  }),{headers:{'Content-Type':'application/json'}}),
  run:async(w,calls)=>{
   const r=await w.fetch(request(call),env);
   expect(r.status).toBe(502);expect((await r.json()).error).toContain('размер');
   expect(pulled).toBeLessThan(12);expect(cancelled).toBe(true);
   expect(calls).toHaveLength(1);expect(calls[0].opts.redirect).toBe('error');
  }
 });
});

test('MCP rejects declared oversize immediately and preserves a valid UTF-8 split response',async()=>{
 let pulls=0,cancelled=false;
 await mockFetch({
  remote:(_,index)=>index===1?new Response(new ReadableStream({pull(c){pulls++;c.enqueue(new Uint8Array(1));},cancel(){cancelled=true;}}),{headers:{'content-length':'900001','Content-Type':'application/json'}}):new Response(new ReadableStream({start(c){const b=new TextEncoder().encode(JSON.stringify({jsonrpc:'2.0',id:3,result:{text:'привет'}}));for(let i=0;i<b.length;i+=2)c.enqueue(b.slice(i,i+2));c.close();}}),{headers:{'Content-Type':'application/json'}}),
  run:async(w)=>{
   const tooLarge=await w.fetch(request(call),env);expect(tooLarge.status).toBe(502);expect(pulls).toBeLessThanOrEqual(1);expect(cancelled).toBe(true);
   const ok=await w.fetch(request(call),env);expect(ok.status).toBe(200);expect((await ok.json()).result).toEqual({text:'привет'});
  }
 });
});

test('MCP requires matching JSON-RPC response ID and does not advance bad initialize',async()=>{
 await mockFetch({
  remote:()=>reply(999,{protocolVersion:'2025-03-26',tools:[{name:'read'}]}),
  run:async(w,calls)=>{
   const r=await w.fetch(request({...call,action:'connect'}),env);
   expect(r.status).toBe(502);expect((await r.json()).error).toContain('JSON-RPC');
   expect(calls).toHaveLength(1);expect(calls[0].payload.method).toBe('initialize');
  }
 });
});

test('MCP SSE selects only matching request and assembles multiline data, ignores notifications',async()=>{
 await mockFetch({
  remote:()=>new Response('data: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\ndata: {"jsonrpc":"2.0","id":3,\r\ndata: "result":{"text":"правильный ответ"}}\r\n\r\ndata: {"jsonrpc":"2.0","id":99,"result":{"text":"unrelated"}}\r\n\r\n',{headers:{'Content-Type':'text/event-stream'}}),
  run:async(w)=>{const r=await w.fetch(request(call),env);expect(r.status).toBe(200);expect((await r.json()).result).toEqual({text:'правильный ответ'});}
 });
});

test('MCP normal initialize/list remains supported; malformed URLs and credentials never reach remote',async()=>{
 await mockFetch({
  remote:({payload})=>payload.method==='initialize'?new Response(JSON.stringify({jsonrpc:'2.0',id:1,result:{protocolVersion:'2025-03-26',serverInfo:{name:'test'}}}),{headers:{'Content-Type':'application/json','Mcp-Session-Id':'test-session'}}):payload.method==='notifications/initialized'?new Response(null,{status:202}):reply(2,{tools:[{name:'read',inputSchema:{type:'object'}}]}),
  run:async(w,calls)=>{
   const invalid=[{url:'https://bad_label.example.net/mcp'},{url:'https://mcp.example.net/mcp?'},{url:'https://mcp.example.net/mcp#'},{token:'bad\nsecret'},{token:'a'.repeat(4097)},{action:'typo'}];
   for(const bad of invalid){const r=await w.fetch(request({...call,...bad}),env);expect(r.status).toBe(502);}
   expect(calls).toHaveLength(0);
   const response=await w.fetch(request({...call,action:'connect'}),env);expect(response.status).toBe(200);expect((await response.json()).tools.map(x=>x.name)).toEqual(['read']);
   expect(calls.map(c=>c.payload.method)).toEqual(['initialize','notifications/initialized','tools/list']);
   expect(calls.every(c=>c.opts.redirect==='error')).toBe(true);
  }
 });
});

test('MCP browser proxy never follows credentialed POST redirects or returns stale account data',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/mcp-api-client.js'),'utf8');
 const user={uid:'first',getIdToken:async()=>'fixture-login'};
 let auth={currentUser:user},seen;
 const context=vm.createContext({sirenaAuth:auth,mcpValidatePublicUrl:x=>x,mcpSafeText:x=>x,AbortController,setTimeout,clearTimeout,API_BASE:'https://worker.invalid',fetch:async(url,opts)=>{seen=opts;auth.currentUser={uid:'other'};return reply(3,{secret:'fixture'});}});
 vm.runInContext(source+';globalThis.run=mcpPost;',context);
 // A valid response that arrives after the account changes must be rejected
 // even for a direct helper caller (independent of UI operation guards).
 context.fetch=async(url,opts)=>{seen=opts;auth.currentUser={uid:'other'};return new Response(JSON.stringify({success:true,result:{secret:'fixture'}}),{headers:{'content-type':'application/json'}});};
 let error;try{await context.run(call)}catch(e){error=e.message;}
 expect(error).toContain('Аккаунт изменился');
 expect(seen.redirect).toBe('error');
});

test('MCP HTTP error never buffers or echoes upstream body, records status only',async()=>{
 let canceled=false;
 await mockFetch({
  remote:()=>new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('private fixture diagnostic'));},cancel(){canceled=true;}}),{status:403}),
  run:async(w,calls)=>{
   const r=await w.fetch(request(call),env);
   expect(r.status).toBe(502);expect((await r.json()).error).toBe('MCP HTTP 403');
   expect(calls).toHaveLength(1);expect(canceled).toBe(true);
  }
 });
});

test('client disconnect during initialize prevents extra remote handshakes',async()=>{
 const controller=new AbortController();
 await mockFetch({
  remote:({payload})=>{
   if(payload.method==='initialize'){
    controller.abort();
    return reply(1,{protocolVersion:'2025-03-26',serverInfo:{name:'test'}});
   }
   return payload.method==='notifications/initialized'?new Response(null,{status:202}):reply(2,{tools:[]});
  },
  run:async(w,calls)=>{
   const req=new Request(request({...call,action:'connect'}),{signal:controller.signal});
   const r=await w.fetch(req,env);
   expect(r.status).toBe(502);
   expect(calls.map(x=>x.payload.method)).toEqual(['initialize']);
   expect(calls[0].opts.signal.aborted).toBe(true);
  }
 });
});

test('JSON-RPC error envelopes expose safe numeric code only across all MCP operations',async()=>{
 const token='fixture-rpc-token-123',privateArg='fixture-private-arguments-456',session='fixture-session-secret';
 for(const stage of ['initialize','tools/list','tools/call']){
  await mockFetch({
   remote:({payload})=>{
    if(payload.method===stage)return new Response(JSON.stringify({jsonrpc:'2.0',id:payload.id,error:{code:-32603,message:'Bearer '+token+' '+privateArg+' '+session,data:{token}}}),{headers:{'Content-Type':'application/json'}});
    return payload.method==='initialize'?reply(1,{protocolVersion:'2025-03-26'}):new Response(null,{status:202});
   },
   run:async(w,calls)=>{
    const payload={...call,token:' '+token+' ',sessionId:session,arguments:{secret:privateArg},action:stage==='tools/call'?'call':'connect'};
    const r=await w.fetch(request(payload),env),text=await r.text();
    expect(r.status).toBe(502);expect(JSON.parse(text).error).toContain('код -32603');
    for(const secret of [token,privateArg,session,'Bearer '])expect(text).not.toContain(secret);
    expect(calls.at(-1).payload.method).toBe(stage);
   }
  });
 }
 await mockFetch({
  remote:({payload})=>new Response(JSON.stringify({jsonrpc:'2.0',id:payload.id,error:{code:token,message:privateArg}}),{headers:{'Content-Type':'application/json'}}),
  run:async(w)=>{const r=await w.fetch(request(call),env);const text=await r.text();expect(r.status).toBe(502);expect(text).not.toContain(token);expect(text).not.toContain(privateArg);}
 });
});
