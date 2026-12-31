const { test, expect } = require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
let workerPromise;
function worker(){return workerPromise ||= import("data:text/javascript;base64,"+Buffer.from(fs.readFileSync(path.join(__dirname,"../worker.js"),"utf8")).toString("base64")).then(m=>m.default);}
const env={sirenaapi:"fake-test-nvidia-key",GROQ_API_KEY:"fake-test-groq-key",GEMINI_API_KEY:"fake-test-gemini-key",OPENROUTER_API_KEY:"fake-test-router-key",SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
function request(count=2,attachments=[],retry=false){return new Request("https://sirena.invalid/chat",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://sirena-ai.pages.dev"},body:JSON.stringify({message:"Составь план видео",provider:"auto",video_plan:true,video_scene_count:count,video_plan_retry:retry,attachments})});}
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
 expect(res.status).toBe(200);expect(d.provider).toBe("gemini");expect(calls).toHaveLength(1);expect(calls[0].body.input.at(-1).content).toContainEqual({type:"image",data:"aGVsbG8=",mime_type:"image/png"});
 }finally{global.fetch=old;}
});

test("single-scene retry switches provider and caps reasoning",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body)});return groqReply(calls.length===1?'{"scenes":[':plan(1));};
 try{const r=await w.fetch(request(1,[],true),env),d=await r.json();
 expect(r.status).toBe(200);expect(d.provider).toBe("openrouter");expect(calls).toHaveLength(2);
 expect(calls[0].body.model).toContain("lightning");expect(calls[0].body.max_tokens).toBe(3000);expect(calls[1].body.model).toBe("openrouter/free");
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
