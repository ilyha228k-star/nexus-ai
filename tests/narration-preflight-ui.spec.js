const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const {pcmWave}=require('./helpers/pcm-wave.cjs');
async function start(page){
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.evaluate(()=>showView('animationsView'));
}
test('too-long attached WAV rejects before planner/save and retains idea/audio for a longer selection',async({page})=>{
 await start(page);
 await page.evaluate(()=>{
  window.calls={saved:0,jobs:0,providers:0};
  window.requestSirenaChatApi=async()=>{window.calls.providers++;throw Error('unexpected provider');};
  window.sirenaLargeFileSave=async()=>{window.calls.saved++;return{id:'local-audio'}};
  window.createSirenaVideoJob=(options,output,status,signal)=>({run:async()=>{window.calls.jobs++;window.options=options;await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));}});
 });
 await page.selectOption('#cfDuration','5 секунд');await page.check('#cfVoice');
 await page.locator('#cfReferences').setInputFiles({name:'long.wav',mimeType:'audio/wav',buffer:pcmWave(11.5)});
 await page.fill('#cfPrompt','Narration fit test');
 await page.locator('#cfCreate').click();
 await expect(page.locator('#cfStatus')).toContainText('Выбери длиннее видео или укороти аудио');
 expect(await page.evaluate(()=>window.calls)).toEqual({saved:0,jobs:0,providers:0});
 await expect(page.locator('#cfPrompt')).toHaveValue('Narration fit test');
 await expect(page.getByRole('button',{name:'Удалить long.wav'})).toBeVisible();
 await page.selectOption('#cfDuration','15 секунд');await page.locator('#cfCreate').click();
 await page.waitForFunction(()=>window.options);
 expect(await page.evaluate(()=>({calls:window.calls,duration:window.options.narrationDuration,options:window.options.duration}))).toEqual({calls:{saved:1,jobs:1,providers:0},duration:11.5,options:'15 секунд'});
 await page.locator('#cfCreate').click();await expect(page.locator('#cfStatus')).toHaveText('Остановлено');
});

test('account switch while checking audio stops before local save or any planner',async({page})=>{
 await start(page);
 await page.evaluate(()=>{
  window.calls={saved:0,jobs:0};
  window.sirenaReadNarrationDuration=async(_blob,signal)=>{window.checking=signal;return await new Promise(resolve=>window.finishMetadata=resolve);};
  window.sirenaLargeFileSave=async()=>{window.calls.saved++;return{id:'local'};};
  window.createSirenaVideoJob=()=>{window.calls.jobs++;throw Error('unexpected');};
 });
 await page.locator('#cfReferences').setInputFiles({name:'test.wav',mimeType:'audio/wav',buffer:pcmWave(2)});
 await page.check('#cfVoice');await page.fill('#cfPrompt','Stop audio check');
 await page.locator('#cfCreate').click();await page.waitForFunction(()=>window.finishMetadata);
 await page.evaluate(()=>{document.dispatchEvent(new Event('sirena-account-changing'));window.finishMetadata(2);});
 await expect(page.locator('#cfPrompt')).toHaveValue('');
 expect(await page.evaluate(()=>({calls:window.calls,stopped:window.checking.aborted}))).toEqual({calls:{saved:0,jobs:0},stopped:true});
});

test('shortened valid partial result does not call mux_audio for longer narration, retains playable silent draft',async({page})=>{
 await start(page);
 const wav=pcmWave(11.5).toString('base64'),fixture=fs.readFileSync(path.join(__dirname,'fixtures','video-8s.mp4')).toString('base64');
 const result=await page.evaluate(async({wav,fixture})=>{
  const output=document.createElement('section');document.body.appendChild(output);
  const a=new Blob([Uint8Array.from(atob(wav),c=>c.charCodeAt(0))],{type:'audio/wav'}),blob=new Blob([Uint8Array.from(atob(fixture),c=>c.charCodeAt(0))],{type:'video/mp4'});
  let calls=0;const renders=[];
  window.sirenaLargeFileReadBlob=async id=>({blob:id==='voice'?a:blob,name:id+'.mp4'});
  window.requestSirenaChatApi=async()=>{calls++;if(calls>1)throw Object.assign(Error('Upstream quota'),{status:429});return{reply:JSON.stringify({scenes:[{layers:[{type:'circle',r:.1,fromX:.1,toX:.8}]}]})};};
  window.handleMultiAiToolRequest=async(event,context)=>{
   const args=event.arguments;renders.push(event.name);
   if(event.name!=='video_render')throw Error('Unexpected audio truncation');
   if(await context.videoJob.accept(event,{name:args.filename,duration:args.scenes[0].duration,blob},'part',context.signal))throw Error('Unexpected voiced publication');
   context.sendToolResult(event.id,true,JSON.stringify({file_id:'part'}));return true;
  };
  const job=createSirenaVideoJob({idea:'2D',style:'2D Cartoon Animation',format:'1:1',duration:'15 секунд',voice:true,narrationId:'voice',captions:false},output,document.createElement('div'),new AbortController().signal);
  await job.run({attachmentData:[],history:[]});
  const video=output.querySelector('.sirena-generated-artifact-video');
  const valid=await checkSirenaFinalVideo(blob,8,new AbortController().signal);
  return{calls,renders,partial:job.partial,final:job.final,text:output.textContent,video:!!video,valid};
 },{wav,fixture});
 expect(result.calls).toBe(2);expect(result.renders).toEqual(['video_render']);expect(result.partial).toBe(true);
 expect(result.final).toMatchObject({duration:8,audio:false});expect(result.video).toBe(true);expect(result.valid).toBe(true);
 expect(result.text).toContain('Выбери длиннее видео или укороти аудио');
});
test('short/equal local audio may mux; actual short container or changed stored narration cannot chop speech',async({page})=>{
 await start(page);
 const results=await page.evaluate(async cases=>{
  const toBlob=base64=>new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'audio/wav'});
  const all=[];
  for(const c of cases){
   const output=document.createElement('section');document.body.appendChild(output);
   const blob=new Blob(['mock video transport'],{type:'video/mp4'}),audio=toBlob(c.wav);
   const renders=[];let calls=0;
   window.requestSirenaChatApi=async()=>{calls++;return{reply:JSON.stringify({scenes:[{layers:[{type:'circle',r:.1,fromX:.1,toX:.8}]}]})};};
   window.checkSirenaFinalVideo=async(_b,_s,_signal,check)=>{check?.onDuration?.(c.actual);return true;};
   window.sirenaLargeFileReadBlob=async id=>({blob:id==='voice'?audio:blob,name:id+'.mp4'});
   window.handleMultiAiToolRequest=async(event,context)=>{
    renders.push(event.name==='ffmpeg_process'?event.arguments.operation:event.name);
    const result={name:event.arguments.filename||event.arguments.output,duration:5,blob};
    if(await context.videoJob.accept(event,result,event.name==='video_render'?'part':'muxed',context.signal)){const video=document.createElement('video');video.className='sirena-generated-artifact-video';output.appendChild(video);}
    context.sendToolResult(event.id,true,JSON.stringify({file_id:event.name==='video_render'?'part':'muxed'}));return true;
   };
   const job=createSirenaVideoJob({idea:'abstract 2D shape movement',style:'',format:'1:1',duration:'5 секунд',voice:true,narrationId:'voice',narrationDuration:c.known,captions:false},output,document.createElement('div'),new AbortController().signal);
   let error=null;try{await job.run({attachmentData:[],history:[]});}catch(e){error=e.message;}
   all.push({calls,renders,audio:job.final?.audio,error,text:output.textContent});output.remove();
  }return all;
 },[
  {known:4,actual:5,wav:pcmWave(4).toString('base64')},
  {known:5,actual:5,wav:pcmWave(5).toString('base64')},
  {known:5,actual:4.95,wav:pcmWave(5).toString('base64')},
  {known:4,actual:5,wav:pcmWave(6).toString('base64')},
  {known:null,actual:5,wav:pcmWave(6).toString('base64')}
 ]);
 for(const r of results.slice(0,2))expect(r).toMatchObject({calls:1,renders:['video_render','mux_audio'],audio:true,error:null});
 for(const r of results.slice(2,4)){expect(r).toMatchObject({calls:1,renders:['video_render'],audio:false,error:null});expect(r.text).toContain('Озвучка длиннее видео');}
 expect(results[4]).toMatchObject({calls:0,renders:[]});expect(results[4].error).toContain('Озвучка длиннее видео');
});
