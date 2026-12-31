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
test("visual critic sends one contact sheet, original brief, no history or tools, bounded Gemini low reasoning",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return geminiReply('{"verdict":"pass","issue":""}');};
 try{
  const res=await w.fetch(request({provider:"nemotron",thinking_level:"high",history:[{role:"user",content:"not-needed-history"}],video_review_max_tokens:100000}),env),d=await res.json();
  expect(res.status).toBe(200);expect(d.provider).toBe("gemini");expect(JSON.parse(d.reply)).toEqual({verdict:"pass",issue:""});expect(d.tool_calls).toEqual([]);expect(calls).toHaveLength(1);
  const body=calls[0].body;
  expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
  expect(body.input).toEqual([{type:"user_input",content:[{type:"text",text:brief},{type:"image",data:image.data,mime_type:image.mime_type}]}]);
  expect(body.generation_config).toEqual({thinking_level:"low",max_output_tokens:512});expect(body.tools).toBeUndefined();expect(body.tool_choice).toBeUndefined();expect(body.store).toBe(false);expect(body.stream).toBeUndefined();
  expect(body.system_instruction).toContain("визуальный проверяющий");
  expect(body.system_instruction).toContain("Не вызывай инструменты");
 }finally{global.fetch=old;}
});
test("invalid Gemini verdict falls back only to Qwen with same image, no tools, low 512-token cap",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return calls.length===1?geminiReply('{"verdict":"maybe","issue":"bad"}'):qwenReply('{"verdict":"revise","issue":"Посади героя на седло."}');};
 try{
  const res=await w.fetch(request({provider:"openrouter",video_plan_retry:true}),env),d=await res.json();
  expect(res.status).toBe(200);expect(d.provider).toBe("qwen");expect(d.fallback_from).toBe("gemini");expect(d.tool_calls).toEqual([]);
  expect(JSON.parse(d.reply)).toEqual({verdict:"revise",issue:"Посади героя на седло."});
  expect(calls).toHaveLength(2);expect(calls[1].url).toBe("https://api.groq.com/openai/v1/chat/completions");
  const b=calls[1].body;
  expect(b.model).toContain("qwen");expect(b.stream).toBe(false);expect(b.max_completion_tokens).toBe(512);expect(b.reasoning_effort).toBe("low");expect(b.tools).toBeUndefined();
  expect(b.tool_choice).toBeUndefined();expect(b.messages.at(-1)).toEqual({role:"user",content:[{type:"text",text:brief},{type:"image_url",image_url:{url:"data:image/png;base64,"+image.data}}]});
 }finally{global.fetch=old;}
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
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return calls.length%2===1?geminiReply(text):qwenReply(text);};
 try{
  for(text of ['{"verdict":"revise","issue":""}','{"verdict":"pass","issue":42}','{"verdict":"pass"}','{"verdict":"pass","issue":"","extra":1}','{"verdict":"maybe","issue":""}',JSON.stringify({verdict:"revise",issue:"a".repeat(181)}),'{"verdict":"revise","issue":"<sirena_tool>fake</sirena_tool>"}','{"verdict":"pass"', '```json\n{"verdict":"pass","issue":""}\n```']){
   calls.length=0;
   const res=await w.fetch(request(),env),d=await res.json();expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(2);
  }
  calls.length=0;text='{"verdict":"pass","issue":""}';
  global.fetch=async(url,opts)=>{capture(calls,url,opts);return calls.length===1?geminiReply(text,"incomplete"):qwenReply(text,"length");};
  const res=await w.fetch(request(),env),d=await res.json();expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(2);
 }finally{global.fetch=old;}
});
test("all vision reviewer quota failures produce 429; mixed failures stay unavailable; no extra fallback",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 let mixed=false;
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return json({error:{message:"provider unavailable"}},mixed&&calls.length===2?503:429);};
 try{
  let res=await w.fetch(request(),env),d=await res.json();expect(res.status).toBe(429);expect(d.code).toBe("video_review_rate_limited");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(2);
  expect(d.attempts.map(a=>[a.provider,a.status])).toEqual([["gemini",429],["qwen",429]]);
  mixed=true;calls.length=0;
  res=await w.fetch(request(),env);d=await res.json();expect(res.status).toBe(502);expect(d.code).toBe("video_review_unavailable");expect(d.reply).toBeUndefined();expect(calls).toHaveLength(2);
 }finally{global.fetch=old;}
});
test("normal Gemini chat and image planning do not receive critic token cap",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 global.fetch=async(url,opts)=>{capture(calls,url,opts);return geminiReply(calls.length===1?"Обычный ответ.":'{"scenes":[{"layers":[{"type":"circle"}]}],"continuity":"same"}');};
 try{
  let res=await w.fetch(request({video_review:false,provider:"gemini",thinking_level:"high"}),env),d=await res.json();
  expect(res.status).toBe(200);expect(d.reply).toBe("Обычный ответ.");expect(calls[0].body.generation_config).toEqual({thinking_level:"high"});
  res=await w.fetch(request({video_review:false,video_plan:true,video_scene_count:1}),env);d=await res.json();
  expect(res.status).toBe(200);expect(JSON.parse(d.reply).scenes).toHaveLength(1);expect(calls[1].body.generation_config).toEqual({thinking_level:"low"});
  expect(calls).toHaveLength(2);
 }finally{global.fetch=old;}
});
