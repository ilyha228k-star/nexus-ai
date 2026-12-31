const {test,expect}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
let workerPromise;
function worker(){return workerPromise ||= import("data:text/javascript;base64,"+Buffer.from(fs.readFileSync(path.join(__dirname,"../worker.js"),"utf8")).toString("base64")).then(m=>m.default);}
const env={sirenaapi:"fake-test-nvidia-key",GROQ_API_KEY:"fake-test-groq-key",GEMINI_API_KEY:"fake-test-gemini-key",OPENROUTER_API_KEY:"fake-test-router-key",SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const image={name:"contact-sheet.png",mime_type:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XQ5sAAAAASUVORK5CYII="};
const brief="Смешной пеликан едет на велосипеде по набережной.";
function request(extra={},endpoint="/chat"){return new Request("https://sirena.invalid"+endpoint,{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://sirena-ai.pages.dev"},body:JSON.stringify({message:brief,provider:"auto",video_review:true,attachments:[image],...extra})});}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});}
function geminiReply(text,status="completed"){return json({status,steps:[{type:"model_output",content:[{type:"text",text}]}]});}
function qwenReply(text,finish_reason="stop"){return json({choices:[{finish_reason,message:{content:text}}]});}
function capture(calls,url,opts){calls.push({url:String(url),body:JSON.parse(opts.body)});}
test("visual critic sends one contact sheet, original brief, no history or tools, bounded Qwen low reasoning",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return qwenReply('{"verdict":"pass","issue":""}');};
 try{
  const res=await w.fetch(request({provider:"nemotron",thinking_level:"high",history:[{role:"user",content:"not-needed-history"}],video_review_max_tokens:100000}),env),d=await res.json();
  expect(res.status).toBe(200);expect(d.provider).toBe("qwen");expect(JSON.parse(d.reply)).toEqual({verdict:"pass",issue:""});expect(d.tool_calls).toEqual([]);expect(calls).toHaveLength(1);
  const b=calls[0].body;expect(calls[0].url).toBe("https://api.groq.com/openai/v1/chat/completions");
  expect(b.model).toBe("qwen/qwen3.8-27b");expect(b.max_completion_tokens).toBe(512);expect(b.reasoning_effort).toBe("low");expect(b.tools).toBeUndefined();expect(b.tool_choice).toBeUndefined();
  expect(b.messages.at(-1)).toEqual({role:"user",content:[{type:"text",text:brief},{type:"image_url",image_url:{url:"data:image/png;base64,"+image.data}}]});
  expect(b.messages[0].content[0].text).toContain("визуальный проверяющий");expect(JSON.stringify(b.messages)).not.toContain("not-needed-history");
 }finally{global.fetch=old;}
});
test("invalid Qwen verdict fails without another provider",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return qwenReply('{"verdict":"maybe","issue":"bad"}');};
 try{const r=await w.fetch(request(),env),d=await r.json();expect(r.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(calls).toHaveLength(1);expect(d.reply).toBeUndefined();}finally{global.fetch=old;}
});
test("review refuses documents, media, other extra attachments, oversized/invalid sheets and conflicting mode flags",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 const big=Buffer.alloc(512*1024+1);Buffer.from([137,80,78,71,13,10,26,10]).copy(big);
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return geminiReply('{"verdict":"pass","issue":""}');};
 try{
  for(const extras of [
   {attachments:[]},{attachments:[image,image]},{attachments:[{...image,mime_type:"application/pdf"}]},{attachments:[{...image,mime_type:"video/mp4"}]},
   {attachments:[{...image,mime_type:"image/webp"}]},{attachments:[{...image,mime_type:"text/plain"}]},
   {attachments:[{...image,data:big.toString("base64")}]},{attachments:[{...image,data:"aGVsbG8="}]},{attachments:[{...image,data:"%%%%"}]},
   {attachments:[{...image,mime_type:"image/jpeg"}]},{message:" "},{message:"a".repeat(8001)},
   {video_plan:true,video_scene_count:1},{multi_ai_mode:true}
  ]) expect((await w.fetch(request(extras),env)).status).toBe(400);
  expect((await w.fetch(request({},"/chat-stream"),env)).status).toBe(400);expect((await w.fetch(request({},"/multi-chat"),env)).status).toBe(400);
  expect(calls).toHaveLength(0);
 }finally{global.fetch=old;}
});
test("only the configured vision providers are allowed, no normal fallback when critic unavailable",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return qwenReply('{"verdict":"pass","issue":""}');};
 try{
  const noVision={...env,GEMINI_API_KEY:undefined,GROQ_API_KEY:undefined};
  let res=await w.fetch(request(),noVision),d=await res.json();
  expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(0);
  res=await w.fetch(request(),{...env,GEMINI_API_KEY:undefined});d=await res.json();
  expect(res.status).toBe(200);expect(d.provider).toBe("qwen");expect(calls).toHaveLength(1);
 }finally{global.fetch=old;}
});
test("invalid schema, extra fields, unsafe tool marker, truncated model response and overlong issue fail closed",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 let text;
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return qwenReply(text);};
 try{
  for(text of ['{"verdict":"revise","issue":""}','{"verdict":"pass","issue":42}','{"verdict":"pass"}','{"verdict":"pass","issue":"","extra":1}','{"verdict":"maybe","issue":""}',JSON.stringify({verdict:"revise",issue:"a".repeat(181)}),'{"verdict":"revise","issue":"<sirena_tool>fake</sirena_tool>"}','{"verdict":"pass"', '```json\n{"verdict":"pass","issue":""}\n```']){
   calls.length=0;
   const res=await w.fetch(request(),env),d=await res.json();expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(1);
  }
  calls.length=0;text='{"verdict":"pass","issue":""}';
  global.fetch=async(url,opts)=>{capture(calls,url,opts);return qwenReply(text,"length");};
  const res=await w.fetch(request(),env),d=await res.json();expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(1);
 }finally{global.fetch=old;}
});
test("all vision reviewer quota failures produce 429; mixed failures stay unavailable; no extra fallback",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 let mixed=false;
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return json({error:{message:"provider unavailable"}},mixed?503:429);};
 try{
  let res=await w.fetch(request(),env),d=await res.json();expect(res.status).toBe(429);expect(d.code).toBe("video_review_rate_limited");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(1);
  expect(d.attempts.map(a=>[a.provider,a.status])).toEqual([["qwen",429]]);
  mixed=true;calls.length=0;
  res=await w.fetch(request(),env);d=await res.json();expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(1);
 }finally{global.fetch=old;}
});
test("Qwen normal chat and image planning retain original limits; PDF and Gemini are not silently routed",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return qwenReply(calls.length===1?"Обычный ответ.":'{"scenes":[{"layers":[{"type":"circle"}]}],"continuity":"same"}');};
 try{
  let res=await w.fetch(request({video_review:false,provider:"qwen",thinking_level:"high"}),env),d=await res.json();expect(res.status).toBe(200);expect(d.reply).toBe("Обычный ответ.");expect(calls[0].body.reasoning_effort).toBe("high");
  res=await w.fetch(request({video_review:false,video_plan:true,video_scene_count:1}),env);d=await res.json();expect(res.status).toBe(200);expect(JSON.parse(d.reply).scenes).toHaveLength(1);expect(calls[1].body.reasoning_effort).toBe("low");
  expect((await w.fetch(request({video_review:false,provider:"gemini"}),env)).status).toBe(400);
  expect((await w.fetch(request({video_review:false,attachments:[{...image,mime_type:"application/pdf"}]}),env)).status).toBe(400);
  expect(calls).toHaveLength(2);
 }finally{global.fetch=old;}
});
