const {test,expect}=require("@playwright/test"),fs=require("node:fs"),path=require("node:path");
let mod;
function worker(){return mod ||= import("data:text/javascript;base64,"+Buffer.from(fs.readFileSync(path.join(__dirname,"../worker.js"),"utf8")).toString("base64")).then(m=>m.default);}
const flag={message:"Составь план",provider:"auto",video_plan:true,video_scene_count:1,attachments:[]};
const env={GROQ_API_KEY:"test-groq",SIRENA_API_LIMITER:{limit:async()=>({success:true})}};
const plan={scenes:[{layers:[{type:"circle",x:.5,y:.5,r:.2}]}],continuity:"same"};
test("only explicit ordinary one-shot flag preserves optional plain RU speech; absent/invalid does not trigger retry",async()=>{
 const w=await worker(),old=global.fetch,calls=[];
 let speech;global.fetch=async(_url,opts)=>{calls.push(JSON.parse(opts.body));return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({...plan,...(speech===undefined?{}:{speech})})}}]}),{headers:{"Content-Type":"application/json"}});};
 const run=async(opts={})=>w.fetch(new Request("https://sirena.invalid/chat",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://sirena-ai.pages.dev"},body:JSON.stringify({...flag,...opts})}),env);
 try{
  speech="Доброе утро. Новый день.";
  let response=await run({video_plan_speech:true});expect(response.status).toBe(200);expect(JSON.parse((await response.json()).reply)).toEqual({...plan,speech});expect(calls).toHaveLength(1);
  response=await run();expect(JSON.parse((await response.json()).reply)).toEqual(plan);expect(calls).toHaveLength(2);
  for(const bad of [undefined,[],{code:"x"},"https://bad.example","<sirena_tool>не речь</sirena_tool>", "а".repeat(121),"English only"]){
   speech=bad;response=await run({video_plan_speech:true});expect(response.status).toBe(200);expect(JSON.parse((await response.json()).reply)).toEqual(plan);
  }
  expect(calls).toHaveLength(9);
  for(const badFlag of [{video_plan:false},{video_scene_count:2},{video_plan_compact:true},{multi_ai_mode:true},{attachments:[{name:"x.png",mime_type:"image/png",data:"aGVsbG8="}]}]){
   response=await run({video_plan_speech:true,...badFlag});expect(response.status).toBe(400);
  }
  expect(calls).toHaveLength(9);
 }finally{global.fetch=old;}
});

test("actual local audio_input mux consumes in-memory payload, no workspace audio ID, cleans temporary files",async()=>{
 const vm=require("node:vm");
 const source=fs.readFileSync(path.join(__dirname,"../js/sirena-ffmpeg-operations.js"),"utf8");
 const wav=new Uint8Array([82,73,70,70,1,2,3]),writes={},deleted=[],reads=[],commands=[];
 const engine={async writeFile(name,bytes){writes[name]=Array.from(bytes);},async readFile(){return new Uint8Array([1,2,3]);},async deleteFile(name){deleted.push(name);}};
 const sandbox={Blob,Uint8Array,AbortController,
  sirenaLargeFileReadBlob:async id=>{reads.push(id);return {blob:new Blob(["video"],{type:"video/mp4"}),mime_type:"video/mp4"};},
  sirenaBase64ToBytes:s=>new Uint8Array(Buffer.from(s,"base64")),ensureSirenaFFmpeg:async()=>engine,
  execSirenaFFmpeg:async(_engine,args)=>{commands.push(args);return 0;},sirenaFFmpegProgressHandler:null};
 vm.createContext(sandbox);vm.runInContext(source,sandbox);
 const signal=new AbortController().signal;
 const result=await sandbox.runSirenaFFmpegMuxAudio({video_id:"stored-video",audio_input:"sirena-reviewed-voice-ru.wav",output:"sirena_voice.mp4"},{attachments:[{name:"sirena-reviewed-voice-ru.wav",mime_type:"audio/wav",data:Buffer.from(wav).toString("base64")}]},()=>{},signal);
 expect(reads).toEqual(["stored-video"]);expect(writes["sirena_mux_audio.wav"]).toEqual(Array.from(wav));
 expect(commands).toHaveLength(1);expect(commands[0]).toContain("apad");expect(commands[0]).toContain("-shortest");
 expect(deleted).toEqual(["sirena_mux_video.mp4","sirena_mux_audio.wav","sirena_voice.mp4"]);expect(result.operation).toBe("mux_audio");
});

test("private verified video target uses finite silence, refuses overlong input and ignores untrusted tool args",async()=>{
 const vm=require("node:vm"),source=fs.readFileSync(path.join(__dirname,"../js/sirena-ffmpeg-operations.js"),"utf8");
 const commands=[];let inputSeconds=3,engineCalls=0;
 const engine={async writeFile(){},async readFile(){return new Uint8Array([1,2,3]);},async deleteFile(){}};
 const sandbox={Blob,Uint8Array,AbortController,
  sirenaLargeFileReadBlob:async()=>({blob:new Blob(["video"],{type:"video/mp4"}),mime_type:"video/mp4"}),
  sirenaBase64ToBytes:s=>new Uint8Array(Buffer.from(s,"base64")),ensureSirenaFFmpeg:async()=>{engineCalls++;return engine;},
  sirenaReadNarrationDuration:async()=>inputSeconds,sirenaNarrationFitsDuration:(a,v)=>a<=v+1e-6,sirenaNarrationTooLongMessage:()=>"speech too long",
  execSirenaFFmpeg:async(_engine,args)=>{commands.push(args);return 0;},sirenaFFmpegProgressHandler:null};
 vm.createContext(sandbox);vm.runInContext(source,sandbox);
 const args={video_id:"stored-video",audio_input:"voice.wav",output:"voice.mp4",audioMuxTarget:4};
 const payload={attachments:[{name:"voice.wav",mime_type:"audio/wav",data:"AA=="}]};
 const run=(runtime)=>sandbox.runSirenaFFmpegMuxAudio(args,payload,()=>{},new AbortController().signal,runtime);
 await run({audioMuxTarget:15});
 expect(commands[0]).toContain("apad=whole_dur=15.000000");expect(commands[0]).not.toContain("-t");expect(commands[0]).toContain("-shortest");
 await run({});expect(commands[1]).toContain("apad");expect(commands[1]).not.toContain("apad=whole_dur=4.000000");
 const rejected=async runtime=>{try{await run(runtime);return "unexpected success";}catch(e){return e.message;}};
 inputSeconds=16;expect(await rejected({audioMuxTarget:15})).toBe("speech too long");expect(await rejected({audioMuxTarget:NaN})).toContain("длительность");expect(engineCalls).toBe(2);
});
