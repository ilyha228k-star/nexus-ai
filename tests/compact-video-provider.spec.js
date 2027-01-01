const {test,expect}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
const w=()=>import("data:text/javascript;base64,"+Buffer.from(fs.readFileSync(path.join(__dirname,"../worker.js"),"utf8")).toString("base64")).then(m=>m.default);
const env={GROQ_API_KEY:"fake-key",SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
function req(extra){return new Request("https://worker.invalid/chat",{method:"POST",headers:{Origin:"https://sirena-ai.pages.dev","Content-Type":"application/json"},body:JSON.stringify({message:"One compact scene plan",provider:"auto",thinking_level:"low",...extra})});}
const plan=JSON.stringify({scenes:[{layers:[{type:"circle",x:.5,y:.5}]}],continuity:""});
const reply=(body,reason="stop")=>new Response(JSON.stringify({model:body.model,choices:[{message:{content:plan},finish_reason:reason}]}),{headers:{"Content-Type":"application/json"}});
test("compact video plan saves Qwen output budget using documented JSON mode, other routes unchanged",async()=>{
 const worker=await w(),original=global.fetch,calls=[];
 global.fetch=async(url,options)=>{const b=JSON.parse(options.body);calls.push(b);return reply(b)};
 try{
  expect((await worker.fetch(req({video_plan:true,video_scene_count:1,video_plan_compact:true}),env)).status).toBe(200);
  expect(calls[0]).toMatchObject({model:"qwen/qwen3.8-27b",max_completion_tokens:512,reasoning_effort:"none",reasoning_format:"hidden",response_format:{type:"json_object"},stream:false});
  expect(calls[0].tools).toBeUndefined();
  const system=calls[0].messages.find(m=>m.role==="system");expect(JSON.stringify(system?.content)).toContain("планировщик видео");expect(JSON.stringify(system?.content)).not.toContain("универсальный помощник");
  expect((await worker.fetch(req({video_plan:true,video_scene_count:1}),env)).status).toBe(200);
  expect(calls[1].response_format).toBeUndefined();expect(calls[1].reasoning_effort).toBe("low");
  expect((await worker.fetch(req({}),env)).status).toBe(200);
  expect(calls[2].response_format).toBeUndefined();expect(calls[2].reasoning_effort).toBe("low");
 }finally{global.fetch=original}
});
test("compact mode rejects incompatible input and unfinished model replies cannot publish a misleading scene",async()=>{
 const worker=await w(),original=global.fetch,calls=[];
 global.fetch=async(url,options)=>{const b=JSON.parse(options.body);calls.push(b);return reply(b,calls.length===1?"length":"stop")};
 try{
  for(const body of [{video_plan_compact:true},{video_plan:true,video_scene_count:2,video_plan_compact:true},{video_plan:true,video_scene_count:1,video_plan_compact:true,attachments:[{name:"x.png",mime_type:"image/png",data:"aGVsbG8="}]}]){
    expect((await worker.fetch(req(body),env)).status).toBe(400);
  }
  expect(calls).toHaveLength(0);
  const res=await worker.fetch(req({video_plan:true,video_scene_count:1,video_plan_compact:true}),env);const data=await res.json();
  expect(res.status).toBe(200);expect(data.provider).toBe("groq");expect(data.fallback_from).toBe("qwen");expect(calls).toHaveLength(2);
  expect(calls[1].model).toBe("openai/gpt-oss-120b");expect(calls[1].response_format).toEqual({type:"json_object"});
 }finally{global.fetch=original}
});
test("client sends compact flag only on explicitly selected video-plan transport",async({page})=>{
 await page.route("https://**",route=>route.abort());
 await page.route("https://**",r=>r.abort());await page.goto("/");
 const payload=await page.evaluate(async()=>{
  const old=window.fetch,seen=[];window.fetch=async(url,opts)=>{seen.push(JSON.parse(opts.body));return new Response(JSON.stringify({reply:"{}"}),{headers:{"Content-Type":"application/json"}})};
  try{const requestMessage="test",signal=new AbortController().signal;const common={requestMessage,signal,history:[],attachmentData:[],requestOptions:{provider:"auto",thinkingLevel:"low"}};
   await requestSirenaChatApi({...common,videoPlan:true,compactVideoPlan:true});
   await requestSirenaChatApi({...common,videoPlan:true});
   await requestSirenaChatApi({...common,compactVideoPlan:true});
   return seen.map(p=>[p.video_plan===true,p.video_plan_compact===true]);
  }finally{window.fetch=old}
 });
 expect(payload).toEqual([[true,true],[true,false],[false,false]]);
});
