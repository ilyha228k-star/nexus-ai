const { test, expect } = require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
let workerPromise;
function worker(){return workerPromise ||= import("data:text/javascript;base64,"+Buffer.from(fs.readFileSync(path.join(__dirname,"../worker.js"),"utf8")).toString("base64")).then(m=>m.default);}
const env={sirenaapi:"fake-test-nvidia-key",GROQ_API_KEY:"fake-test-groq-key",GEMINI_API_KEY:"fake-test-gemini-key",OPENROUTER_API_KEY:"fake-test-router-key",SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
function request(count=2,attachments=[],retry=false,provider="auto"){return new Request("https://sirena.invalid/chat",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://sirena-ai.pages.dev"},body:JSON.stringify({message:"Составь план видео",provider,video_plan:true,video_scene_count:count,video_plan_retry:retry,attachments})});}
function plan(count){return JSON.stringify({scenes:Array.from({length:count},()=>({layers:[{type:"circle",x:.5,y:.5,color:"#383d62"}]})),continuity:"same style"});}
function groqReply(text){return new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{"Content-Type":"application/json"}});}
test("video planning sends no native tools and retries only one compatible model on invalid JSON",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return groqReply(calls.length===1?'<sirena_tool>{"name":"video_render","arguments":{}}</sirena_tool>':plan(2));};
 try{
 const res=await w.fetch(request(),env),d=await res.json();
 expect(res.status).toBe(200);expect(d.success).toBe(true);expect(JSON.parse(d.reply).scenes).toHaveLength(2);
 expect(calls).toHaveLength(2);for(const b of calls){expect(b.tools).toBeUndefined();expect(b.tool_choice).toBeUndefined();}
 expect(calls[0].max_tokens).toBe(4096);expect(calls[0].chat_template_kwargs.reasoning_budget).toBe(256);expect(calls[1].max_completion_tokens).toBe(2600);
 expect(calls[0].response_format).toBeUndefined();expect(calls[0].reasoning_format).toBeUndefined();expect(calls[0].include_reasoning).toBeUndefined();
 expect(calls[1].response_format).toEqual({type:"json_object"});expect(calls[1].reasoning_format).toBeUndefined();expect(calls[1].include_reasoning).toBe(false);expect(calls[1].stream).toBe(false);
 expect(calls[1].messages.some(m=>m.role==="system"&&String(m.content).includes("JSON"))).toBe(true);
 expect(d.tool_calls).toEqual([]);expect(d.provider).toBe("groq");
 }finally{global.fetch=old;}
});
test("invalid scene count never reaches provider and two invalid plans stop with error",async()=>{
 const w=await worker(),old=global.fetch;let calls=0;
 global.fetch=async()=>{calls++;return groqReply('{"scenes":[]}');};
 try{expect((await w.fetch(request(0),env)).status).toBe(400);expect((await w.fetch(request(9),env)).status).toBe(400);expect(calls).toBe(0);
 const res=await w.fetch(request(),env);expect(res.status).toBe(502);expect(calls).toBe(2);
 }finally{global.fetch=old;}
});
test("image reference is actually retained in compatible visual planner provider",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body)});return new Response(JSON.stringify({steps:[{type:"model_output",content:[{type:"text",text:plan(1)}]}]}),{headers:{"Content-Type":"application/json"}});};
 try{const res=await w.fetch(request(1,[{name:"ref.png",mime_type:"image/png",data:"aGVsbG8="}]),env),d=await res.json();
 expect(res.status).toBe(200);expect(d.provider).toBe("gemini");expect(calls).toHaveLength(1);expect(calls[0].body.input.at(-1).content).toContainEqual({type:"image",data:"aGVsbG8=",mime_type:"image/png"});expect(calls[0].body.response_format).toBeUndefined();expect(calls[0].body.include_reasoning).toBeUndefined();
 }finally{global.fetch=old;}
});

test("single-scene retry switches provider and caps reasoning",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body)});return groqReply(calls.length===1?'{"scenes":[':plan(1));};
 try{const r=await w.fetch(request(1,[],true),env),d=await r.json();
 expect(r.status).toBe(200);expect(d.provider).toBe("openrouter");expect(calls).toHaveLength(2);
 expect(calls[0].body.model).toContain("lightning");expect(calls[0].body.max_tokens).toBe(3000);expect(calls[1].body.model).toBe("openrouter/free");expect(calls.every(c=>c.body.response_format===undefined&&c.body.include_reasoning===undefined&&c.body.reasoning_format===undefined)).toBe(true);
 }finally{global.fetch=old;}
});

test("all upstream video-plan quota errors produce true 429, mixed failures stay 502",async()=>{
  const w=await worker(),old=global.fetch;
  let calls=0;
  try{
    global.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:"rate limited"}}),{status:429});};
    let res=await w.fetch(request(1),env),d=await res.json();
    expect(res.status).toBe(429);expect(d.attempts.every(x=>Number(x.status)===429)).toBe(true);expect(calls).toBeGreaterThan(0);
    calls=0;
    global.fetch=async()=>new Response(JSON.stringify({error:{message:"upstream failed"}}),{status:++calls===1?429:503});
    res=await w.fetch(request(1),env);expect(res.status).toBe(502);
  }finally{global.fetch=old;}
});


test("explicit Groq salvage uses native JSON mode before another provider; schema failures still fall back",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body)});return groqReply(calls.length===1?'{"scenes":[]}':plan(1));};
 try {
   const response=await w.fetch(request(1,[],false,"groq"),env),data=await response.json();
   expect(response.status).toBe(200);expect(data.provider).toBe("nemotron");expect(data.fallback_from).toBe("groq");
   expect(calls).toHaveLength(2);
   expect(calls[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
   expect(calls[0].body.model).toBe("openai/gpt-oss-120b");
   expect(calls[0].body.response_format).toEqual({type:"json_object"});
   expect(calls[0].body.reasoning_format).toBeUndefined();expect(calls[0].body.include_reasoning).toBe(false);
   expect(calls[1].url).toBe("https://integrate.api.nvidia.com/v1/chat/completions");
   expect(calls[1].body.response_format).toBeUndefined();expect(calls[1].body.include_reasoning).toBeUndefined();
   expect(data.tool_calls).toEqual([]);
 } finally {global.fetch=old;}
});

test("normal Groq and GPT-OSS 20B chat never inherit video-plan JSON mode from request fields",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return groqReply("plain text answer");};
 try {
   for(const provider of ["groq","groq20"]){
     const req=new Request("https://sirena.invalid/chat",{
       method:"POST",headers:{"Content-Type":"application/json",Origin:"https://sirena-ai.pages.dev"},
       body:JSON.stringify({message:"Ответь обычным текстом",provider,video_plan:false,videoPlanJson:true,multiAiNoTools:true})
     });
     const res=await w.fetch(req,env),data=await res.json();
     expect(res.status).toBe(200);expect(data.provider).toBe(provider);expect(data.reply).toBe("plain text answer");
   }
   expect(calls).toHaveLength(2);
   for(const body of calls){expect(body.response_format).toBeUndefined();expect(body.reasoning_format).toBeUndefined();expect(body.include_reasoning).toBeUndefined();expect(body.tools.length).toBeGreaterThan(0);expect(body.stream).toBe(false);}
 } finally {global.fetch=old;}
});

test("a rejected Groq JSON-mode request retains bounded fallback and genuine upstream 429",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{
   const body=JSON.parse(opts.body);calls.push(body);
   return new Response(JSON.stringify({error:{message:"rate limited"}}),{status:429});
 };
 try {
   const res=await w.fetch(request(1,[],false,"groq"),env),data=await res.json();
   expect(res.status).toBe(429);expect(calls).toHaveLength(2);
   expect(calls[0].response_format).toEqual({type:"json_object"});
   expect(calls[1].response_format).toBeUndefined();
   expect(data.attempts.map(a=>[a.provider,a.status])).toEqual([["groq",429],["nemotron",429]]);
 } finally {global.fetch=old;}
});


test("valid native Groq JSON plan needs one call; provider-level invalid JSON errors still fall back",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 let reject=false;
 global.fetch=async(url,opts)=>{
   const body=JSON.parse(opts.body);calls.push(body);
   if (reject&&calls.length===1) return new Response(JSON.stringify({error:{message:"Failed to generate JSON",code:"json_validate_failed"}}),{status:400});
   return groqReply(plan(1));
 };
 try {
   let res=await w.fetch(request(1,[],false,"groq"),env),data=await res.json();
   expect(res.status).toBe(200);expect(data.provider).toBe("groq");expect(JSON.parse(data.reply).scenes).toHaveLength(1);
   expect(calls).toHaveLength(1);expect(calls[0].response_format).toEqual({type:"json_object"});expect(calls[0].include_reasoning).toBe(false);
   expect(calls[0].tools).toBeUndefined();expect(calls[0].tool_choice).toBeUndefined();expect(calls[0].reasoning_format).toBeUndefined();
   reject=true;calls.length=0;
   res=await w.fetch(request(1,[],false,"groq"),env);data=await res.json();
   expect(res.status).toBe(200);expect(data.provider).toBe("nemotron");expect(data.attempts[0].status).toBe(400);expect(calls).toHaveLength(2);
 } finally {global.fetch=old;}
});
