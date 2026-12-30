const {test,expect}=require("@playwright/test");
const fs=require("node:fs");
const path=require("node:path");

test.beforeEach(async({page})=>{
  await page.route("https://**",route=>route.abort());
  await page.goto("/");
});

test("mixed shot timeline remains frame-exact; invalid render budgets are rejected",async({page})=>{
  const r=await page.evaluate(()=>{
    const args=normalizeSirenaVideoRenderArgs({width:320,height:320,fps:12,scenes:[
      {duration:.41,layers:[{type:"circle",r:.1}]},
      {duration:.82,objects:[{type:"box",position:[0,1,0]}]},
      {duration:.77,layers:[{type:"rect",w:.5,h:.4}]}
    ]});
    const groups=groupSirenaVideoShots(args.scenes,args.fps).map(g=>({mode:g.mode,frames:g.frames}));
    const invalid=[
      {width:321,height:320,fps:12,scenes:[{duration:1}]},
      {width:320,height:320,fps:12,scenes:[{duration:8},{duration:1}]},
      {width:320,height:320,fps:12,scenes:[{duration:1,captions:[{text:"bad cue",start:0,end:2}]}]},
      {width:320,height:320,fps:12,scenes:[{duration:1,layers:[{type:"polygon",points:[[0,0],["bad",0],[1,1]]}]}]}
    ].every(value=>{try{normalizeSirenaVideoRenderArgs(value);return false;}catch(_){return true;}});
    return {groups,frames:args.frameCount,invalid};
  });
  expect(r.groups).toEqual([{mode:"2d",frames:5},{mode:"3d",frames:10},{mode:"2d",frames:9}]);
  expect(r.groups.reduce((n,x)=>n+x.frames,0)).toBe(r.frames);
  expect(r.invalid).toBe(true);
});

test("caption cues are drawn into actual Canvas pixels and stay off outside their shot timing",async({page})=>{
  const r=await page.evaluate(()=>{
    const canvas=document.createElement("canvas");canvas.width=320;canvas.height=320;
    const ctx=canvas.getContext("2d");
    const scene={background:"#486d89",backgroundGradient:["#274255","#6998a3"]};
    const cue=[{text:"A short subtitle",start:.2,end:.8}];
    const frame=t=>{
      drawSirenaSceneBackground(ctx,scene,320,320);
      drawSirenaSceneCaptions(ctx,cue,t,320,320);
      return [...ctx.getImageData(0,240,320,55).data];
    };
    const before=frame(0),during=frame(.5),after=frame(.85);
    const differences=before.reduce((n,pixel,index)=>n+(Math.abs(pixel-during[index])>25?1:0),0);
    return {differences,clear:before.every((pixel,index)=>Math.abs(pixel-after[index])<=2)};
  });
  expect(r.differences).toBeGreaterThan(1000);
  expect(r.clear).toBe(true);
});

test("MP4 track verification rejects an allegedly narrated but actually silent file",async({page})=>{
  const fixture=fs.readFileSync(path.join(__dirname,"fixtures","video-30s.mp4"));
  const r=await page.evaluate(async bytes=>{
    const video=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:"video/mp4"});
    const signal=new AbortController().signal;
    return {tracks:await inspectSirenaMp4Tracks(video,signal),claimedVoice:await checkSirenaFinalVideo(video,30,signal,{audio:true})};
  },fixture.toString("base64"));
  expect(r.tracks).toMatchObject({video:true,audio:false});
  expect(r.claimedVoice).toBe(false);
});

test("Stop terminates the in-flight FFmpeg worker and rejects its pending encode",async({page})=>{
  const r=await page.evaluate(async()=>{
    const signal=new AbortController();let terminated=0;
    const engine={exec:()=>new Promise(()=>{}),terminate:()=>terminated++};
    const old=sirenaFFmpeg;
    sirenaFFmpeg=engine;sirenaFFmpegInit=Promise.resolve(engine);
    const pending=execSirenaFFmpeg(engine,["-test"],10000,signal.signal).catch(error=>error.name);
    signal.abort();
    const reason=await pending;
    const reset=sirenaFFmpeg===null&&sirenaFFmpegInit===null;
    sirenaFFmpeg=old;
    return {terminated,reason,reset};
  });
  expect(r).toEqual({terminated:1,reason:"AbortError",reset:true});
});

test("long plans use hierarchical concat and shot-local captions; no concat request exceeds eight inputs",async({page})=>{
  const r=await page.evaluate(async()=>{
    const output=document.createElement("section");document.body.appendChild(output);
    const status=document.createElement("div"),signal=new AbortController().signal;
    let seq=0,planCalls=0;const durations=new Map(),joins=[],captionCounts=[];
    window.requestSirenaChatApi=async({requestMessage})=>{
      planCalls++;
      const count=requestMessage.match(/длительности ровно ([\d, ]+) сек/)?.[1]?.split(",").length;
      return {reply:JSON.stringify({scenes:Array.from({length:count},()=>({background:"#293e4a",layers:[{type:"circle",r:.1}],caption:"Тестовая подпись"})),continuity:"same palette"})};
    };
    // The planner and state machine are tested independently of expensive
    // codecs. Final codec verification is separately exercised in real QA.
    window.checkSirenaFinalVideo=async blob=>(await blob.text())==="full";
    window.handleMultiAiToolRequest=async(event,context)=>{
      const id="part_"+(++seq),args=event.arguments;
      let result;
      if(event.name==="video_render"){
        const duration=args.scenes[0].duration;durations.set(id,duration);
        captionCounts.push(args.scenes[0].captions.length);
        result={name:args.filename,blob:new Blob(["shot"],{type:"video/mp4"}),duration,frames:duration*24};
      }else{
        joins.push(args.inputs.length);
        const duration=args.inputs.reduce((sum,input)=>sum+durations.get(input),0);durations.set(id,duration);
        result={operation:"concat",name:args.output,blob:new Blob([duration===90?"full":"join"],{type:"video/mp4"})};
      }
      const publish=await context.videoJob.accept(event,result,id,context.signal);
      if(publish){const video=document.createElement("video");video.className="sirena-generated-artifact-video";output.appendChild(video);}
      context.sendToolResult(event.id,true,JSON.stringify({file_id:id}));
      return true;
    };
    const job=createSirenaVideoJob({idea:"2D тест",style:"Flat Vector Motion",format:"16:9",duration:"90 секунд",voice:false,captions:true},output,status,signal);
    await job.run({typing:null,requestMessage:"test",attachments:[],attachmentData:[],history:[]});
    const result={planCalls,joins,captionCounts,finalDuration:durations.get(job.final.id),completion:job.completionMessage};
    output.remove();return result;
  });
  expect(r.planCalls).toBeGreaterThan(1);
  expect(r.joins.every(n=>n>=2&&n<=8)).toBe(true);
  expect(r.joins.length).toBeGreaterThan(1);
  expect(r.captionCounts.every(n=>n===1)).toBe(true);
  expect(r.finalDuration).toBe(90);
  expect(r.completion).toBe("Задача завершена.");
});

test("supplied narration stays browser-local and account change clears active animation draft",async({page})=>{
  await page.evaluate(()=>{
    window.sirenaLargeFileSave=async file=>{window.narration={name:file.name,type:file.type};return {id:"narration-local"}};
    window.prepareSirenaChatAttachments=async attachments=>{window.visuals=attachments.map(x=>x.name);return {attachmentData:[],largeAttachmentRefs:[]};};
    window.createSirenaVideoJob=(options,output,status,signal)=>({run:async ()=>{
      window.jobOptions=options;await new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));
    }});
    showView("animationsView");
  });
  await page.locator("#cfReferences").setInputFiles([
    {name:"local-voice.wav",mimeType:"audio/wav",buffer:Buffer.from("fake")},
    {name:"visual.png",mimeType:"image/png",buffer:Buffer.from("fake")}
  ]);
  await page.locator("#cfVoice").check();
  await page.fill("#cfPrompt","Private animation");
  await page.click("#cfCreate");
  await page.waitForFunction(()=>Boolean(window.jobOptions));
  const before=await page.evaluate(()=>({narration:window.narration,visuals:window.visuals,narrationId:window.jobOptions.narrationId,voice:window.jobOptions.voice}));
  expect(before).toEqual({narration:{name:"local-voice.wav",type:"audio/wav"},visuals:["visual.png"],narrationId:"narration-local",voice:true});
  await page.evaluate(()=>document.dispatchEvent(new Event("sirena-account-changing")));
  await expect(page.locator("#cfSessionOutput")).toBeHidden();
  await expect(page.locator("#cfSessionOutput")).toBeEmpty();
  await expect(page.locator("#cfPrompt")).toHaveValue("");
  await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить");
});

test("real Nemotron scene plan normalizes SVG point strings and nested motion before render",async({page})=>{
  const plan=fs.readFileSync(path.join(__dirname,"fixtures","video-planner-nemotron.json"),"utf8");
  const result=await page.evaluate(plan=>{
    const parsed=parseSirenaShotPlan(plan,[8,7],{captions:false},"2d",540,960);
    const [scene]=parsed.scenes;
    const cloud=scene.layers.find(layer=>layer.id==="cloud1");
    const polygon=scene.layers.find(layer=>layer.id==="pelican");
    const bicycle=scene.layers.find(layer=>layer.id==="bicycle");
    return {durations:parsed.scenes.map(x=>x.duration),counts:parsed.scenes.map(x=>x.layers.length),
      cloudMoves:cloud.toX>cloud.fromX,polygonPoints:polygon.points,polygonMoves:polygon.toX>polygon.fromX,
      pathViewBox:bicycle.viewBox.split(" ").map(Number),pathMoves:bicycle.toX>bicycle.fromX};
  },plan);
  expect(result.durations).toEqual([8,7]);
  expect(result.counts).toEqual([10,12]);
  expect(result.cloudMoves&&result.polygonMoves&&result.pathMoves).toBe(true);
  expect(result.polygonPoints.every(p=>p.every(n=>n>=0&&n<=1))).toBe(true);
  expect(result.pathViewBox[2]).toBeLessThan(1);
});

test("local assembly rejects real MP4 at wrong duration and reserved preview filename",async({page})=>{
  const fixture=fs.readFileSync(path.join(__dirname,"fixtures","video-30s.mp4"));
  const result=await page.evaluate(async bytes=>{
    const blob=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:"video/mp4"});
    const signal=new AbortController().signal;
    const run=async(duration,parts,name)=>{
      const output=document.createElement("section");document.body.appendChild(output);
      const job=createSirenaVideoJob({idea:"2D",style:"2D Cartoon Animation",duration,format:"1:1",voice:false,captions:false},output,document.createElement("div"),signal);
      const ids=[];
      for(let i=0;i<parts.length;i++){
        const id="part"+i;ids.push(id);
        await job.accept({name:"video_render",agent:"sirena-local",arguments:{width:32,height:32,scenes:[{duration:parts[i],layers:[{type:"circle"}]}]}},{name:id+".mp4",duration:parts[i],blob},id,signal);
      }
      const published=await job.accept({name:"ffmpeg_process",arguments:{operation:"concat",inputs:ids}},{name,blob},"final",signal);
      output.remove();return {published,final:job.final};
    };
    return {
      wrong:await run("15 секунд",[8,7],"final.mp4"),
      preview:await run("30 секунд",[8,8,8,6],"preview.mp4"),
      correct:await run("30 секунд",[8,8,8,6],"sirena.mp4")
    };
  },fixture.toString("base64"));
  expect(result.wrong).toEqual({published:false,final:null});
  expect(result.preview).toEqual({published:false,final:null});
  expect(result.correct.published).toBe(true);
});

test("real video reference becomes a bounded JPEG frame before text/image planning",async({page})=>{
  await page.evaluate(()=>{
    window.createSirenaVideoJob=(options,output,status,signal)=>({run:async request=>{
      window.referenceResult={options,attachments:request.attachmentData.map(item=>({name:item.name,mime:item.mime_type,size:item.size}))};
      await new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));
    }});
    showView("animationsView");
  });
  await page.locator("#cfReferences").setInputFiles(path.join(__dirname,"fixtures","video-30s.mp4"));
  await page.uncheck("#cfVoice");
  await page.fill("#cfPrompt","Use the reference scene");
  await page.click("#cfCreate");
  await page.waitForFunction(()=>Boolean(window.referenceResult),null,{timeout:15000});
  const result=await page.evaluate(()=>window.referenceResult);
  expect(result.options.references).toEqual(["video-30s.mp4"]);
  expect(result.options.videoReferenceFrames).toBe(1);
  expect(result.attachments).toHaveLength(1);
  expect(result.attachments[0].mime).toBe("image/jpeg");
  expect(result.attachments[0].name).toBe("video-30s.mp4-frame.jpg");
  expect(result.attachments[0].size).toBeLessThan(200000);
  await page.click("#cfCreate");
  await expect(page.locator("#cfStatus")).toHaveText("Остановлено");
});
