const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const pinned=process.env.SIRENA_TEST_THREE_DIR,artifacts=process.env.SIRENA_SCULPTURE_QA_DIR;
const cases=[
 {idea:'Абстрактная кинетическая скульптура: волнистые вложенные ленты из меди и бирюзовой керамики.',background:'#101820',object:{type:'sculpture',form:'orbit',count:3,lobes:3,width:.82,wave:.82,twist:.72,palette:['#e9e2d4','#236b76','#c89255'],materials:['ceramic','enamel','metal'],core:'pearl',trim:true,pedestal:'disc',motion:'counter',cycles:1,view:'threeQuarter'}},
 {idea:'Геометрическая абстракция из слоёв сиреневой и молочной эмали, плавное качание.',background:'#22233e',object:{type:'sculpture',form:'stack',count:4,lobes:4,width:.64,wave:.43,twist:.88,palette:['#b7a3dc','#f4dfcb','#675d91'],materials:['enamel','ceramic','metal'],core:'none',trim:false,pedestal:'none',motion:'pulse',cycles:2,phase:.23,view:'front'}},
 {idea:'Абстрактные золотые и тёмно-синие спирали, вращающиеся вокруг центра.',background:'#172029',object:{type:'sculpture',form:'helix',count:2,lobes:5,width:1,wave:.25,twist:.4,palette:['#d4a04a','#294d97'],materials:['metal','enamel'],core:'none',trim:true,pedestal:'disc',motion:'spin',cycles:1,phase:.4,view:'top'}}
];
test.beforeEach(async({page})=>{
 await page.route('https://**',r=>r.abort());
 if(pinned)await page.route('**/__sirena_test_three/*',r=>{let n=r.request().url().split('/').at(-1);if(/^[\w.-]+\.js$/.test(n)&&fs.existsSync(path.join(pinned,n)))return r.fulfill({path:path.join(pinned,n),contentType:'application/javascript'});return r.abort()});
 await page.goto('/');
});
test('strict abstract eligibility, three distinct compact mock plans and bounded parameter extremes',async({page})=>{
 const r=await page.evaluate(cases=>{
 const O={style:'3D Render Animation',format:'9:16',quality:'auto',captions:false};
 const accept=cases.map(c=>{const p=JSON.stringify({scenes:[{background:c.background,objects:[c.object]}]});const x=parseSirenaShotPlan(p,[.75],{...O,idea:c.idea},"3d",360,640);const s=normalizeSirenaThreeScene(x.scenes[0]),o=s.objects[0],layout=sirenaSculptureLayout(o);return{form:o.form,palette:o.palette,studio:s.environment.studioPreset,gaps:layout.gaps,bytes:p.length,camera:s.camera,continuation:normalizeSirenaThreeScene(buildSirenaContinuityShot(x.scenes[0],.75,360,640,20)).objects[0].form};});
 const disallowed=['Геометрическая анимация продукта — телефон','Абстрактный герой в лесу','Satisfying liquid water','Сделай сюжет про спирали','Пеликан на велосипеде','Геометрическая реклама бренда'];
 const bad=[];
 for(const idea of disallowed){let rejects=false;try{parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[cases[0].object]}]}),[.75],{...O,idea},"3d",360,640)}catch(_){rejects=true}bad.push(rejects&&!sirenaSculptureEligible({...O,idea}));}
 for(const opts of [{...O,style:'3D Explainer',idea:cases[0].idea},{...O,idea:cases[0].idea,sculptureTextOnly:false},{...O,idea:cases[0].idea,videoReferenceFrames:true}]){try{parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[cases[0].object]}]}),[.75],opts,"3d",360,640);bad.push(false)}catch(_){bad.push(true)}}
 let invalid=0;for(let x of [{...cases[0].object,unknown:'bad'},{...cases[0].object,form:'weapon'},{...cases[0].object,count:9},{...cases[0].object,width:'1'},{...cases[0].object,materials:['javascript']},{...cases[0].object,palette:['url(http://bad.invalid)']},{...cases[1].object,core:'pearl'}])try{normalizeSirenaSculpture(x)}catch{invalid++}
 let n=0,lowest=Infinity;for(let form of ['orbit','stack','helix'])for(let count of [2,4])for(let width of [.25,1])for(let wave of [0,1])for(let trim of [false,true])for(let pedestal of ['none','disc']){let o=normalizeSirenaSculpture({type:'sculpture',form,count,width,wave,trim,pedestal});let l=sirenaSculptureLayout(o);n++;lowest=Math.min(lowest,...l.gaps);}
 const legacy=parseSirenaShotPlan(JSON.stringify({scenes:[{objects:[{type:'box',color:'#aabbcc'}]}]}),[.75],{...O,idea:'Товар, коробка'},"3d",360,640).scenes[0].objects[0].type;
 return {accept,bad,invalid,n,lowest,legacy};
 },cases);
 expect(r.accept.map(x=>x.form)).toEqual(['orbit','stack','helix']);expect(r.accept.every(x=>x.studio==='product'&&x.camera===null&&x.form===x.continuation&&x.bytes<550&&x.gaps.every(y=>y>.018))).toBe(true);
 expect(r.bad.every(Boolean)).toBe(true);expect(r.invalid).toBe(7);expect(r.n).toBe(96);expect(r.lowest).toBeGreaterThan(.018);expect(r.legacy).toBe('box');
});
test('actual model-shaped plans render different 3D families through the existing frame path and dispose resources',async({page})=>{
 test.skip(!pinned,'Pinned Three.js source required');test.setTimeout(120000);
 const res=await page.evaluate(async cases=>{
 sirenaThreeModulePromise=import('/__sirena_test_three/three.module.js');const THREE=await loadSirenaThree(),out=[];
 const toBase64=blob=>new Promise((r,j)=>{let f=new FileReader();f.onload=()=>r(f.result);f.onerror=j;f.readAsDataURL(blob)});
 for(const c of cases){
   const p=parseSirenaShotPlan(JSON.stringify({scenes:[{background:c.background,objects:[c.object]}]}),[.75],{idea:c.idea,style:'3D Render Animation',format:'9:16',quality:'auto',captions:false},"3d",360,640).scenes[0];
   const spec=normalizeSirenaThreeScene(p),o=spec.objects[0],root=createSirenaSculpture(THREE,o),layout=root.userData.sculpture.layout;
   let triangles=0,disposeN=0,meshN=0,maxError=0;const resources=new Set();
   root.traverse(x=>{if(x.geometry){meshN++;triangles+=(x.geometry.index?.count||x.geometry.attributes.position.count)/3;resources.add(x.geometry)}if(x.material)resources.add(x.material)});
   for(let i=0;i<root.userData.sculpture.parts.length;i++){const group=root.userData.sculpture.parts[i],d=layout.items[i];for(const mesh of group.children){const P=mesh.geometry.attributes.position;for(let j=0;j<P.count;j++){const r=Math.hypot(P.getX(j),P.getZ(j)),y=P.getY(j)+group.position.y;maxError=Math.max(maxError,d.rMin-r,r-d.rMax,d.yMin-y,y-d.yMax);}}}
   const state=t=>{updateSirenaSculpture(root,o,t);return root.userData.sculpture.parts.map(x=>[...x.position.toArray(),...x.rotation.toArray().slice(0,3)])};
   const first=state(0),middle=state(.3),end=state(1);state(.81);const repeat=state(.3);
   for(const x of resources)x.addEventListener('dispose',()=>disposeN++);
   disposeSirenaThreeTree(root);
   const framing=await checkSirenaSculptureFraming(p,360,640,new AbortController().signal),frames=[];
   await renderSirenaThreeSceneFrames([spec],360,640,4,async(i,b)=>{const bitmap=await createImageBitmap(b),can=document.createElement('canvas');can.width=360;can.height=640;const ctx=can.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const pix=ctx.getImageData(0,0,360,640).data;let v=0,sq=0;for(let k=0;k<pix.length;k+=4){let y=.2126*pix[k]+.7152*pix[k+1]+.0722*pix[k+2];v+=y;sq+=y*y}let n=pix.length/4;frames.push({size:b.size,variance:sq/n-(v/n)**2,data:await toBase64(b)});can.width=can.height=1;},null,new AbortController().signal);
   out.push({form:o.form,palette:o.palette,materials:o.materials,triangles,meshN,maxError,resources:resources.size,disposeN,loop:JSON.stringify(first)===JSON.stringify(end),motion:JSON.stringify(first)!==JSON.stringify(middle),replay:JSON.stringify(middle)===JSON.stringify(repeat),framing,frames});
 }
 return out;
 },cases);
 expect(res).toHaveLength(3);expect(res.every(x=>x.loop&&x.replay&&x.motion&&x.disposeN===x.resources&&x.maxError<.020&&x.triangles<30000&&x.frames.length===3&&x.frames.every(f=>f.size>1500&&f.variance>10)&&new Set(x.frames.map(f=>f.data)).size===3)).toBe(true);
 if(artifacts){fs.mkdirSync(artifacts,{recursive:true});for(const x of res)for(const [i,f]of x.frames.entries())fs.writeFileSync(path.join(artifacts,x.form+'_'+i+'.jpg'),Buffer.from(f.data.split(',')[1],'base64'));fs.writeFileSync(path.join(artifacts,'actual-qa.json'),JSON.stringify(res.map(x=>({...x,frames:x.frames.map(({data,...rest})=>rest)})),null,2));}
});
test('real job selects compact text-only mock response, renders through standard tool and labels draft honestly',async({page})=>{
 test.skip(!pinned,'Pinned Three.js required for actual framing');test.setTimeout(90000);
 const r=await page.evaluate(async c=>{
 sirenaThreeModulePromise=import('/__sirena_test_three/three.module.js');const out=document.createElement('section');document.body.appendChild(out);let calls=[],obj;
 window.requestSirenaChatApi=async req=>{calls.push({compact:req.compactVideoPlan===true,scene:req.videoSceneCount,prompt:req.requestMessage});return{reply:JSON.stringify({scenes:[{background:c.background,objects:[c.object]}]}),provider:'groq'};};
 window.checkSirenaFinalVideo=async()=>true;
 window.handleMultiAiToolRequest=async(event,ctx)=>{obj=event.arguments.scenes[0].objects[0];let result={name:event.arguments.filename,blob:new Blob(['mock'],{type:'video/mp4'}),duration:5};if(await ctx.videoJob.accept(event,result,'id',ctx.signal)){const video=document.createElement('video');video.className='sirena-generated-artifact-video';out.appendChild(video)}ctx.sendToolResult('',true,JSON.stringify({file_id:'id'}));};
 const job=createSirenaVideoJob({idea:c.idea,style:'3D Render Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false},out,document.createElement('div'),new AbortController().signal);
 await job.run({attachmentData:[]});return{calls,form:obj?.form,palette:obj?.palette,draft:job.sculptureDraft,message:job.completionMessage};
 },cases[0]);
 expect(r.calls).toHaveLength(1);expect(r.calls[0]).toMatchObject({compact:true,scene:1});expect(r.calls[0].prompt).toContain('unsupported');expect(r.form).toBe('orbit');expect(r.palette).toEqual(cases[0].object.palette);expect(r.draft).toBe(true);expect(r.message).toContain('визуальная оценка не выполнена');
});

test('unsupported compact response retries ordinary planner, and attachment context never uses compact sculpture mode',async({page})=>{
 test.setTimeout(90000);
 const result=await page.evaluate(async()=>{
 const result=[];
 for(const attachment of [false,true]){
  const output=document.createElement('section');document.body.appendChild(output);let calls=[],obj;
  window.requestSirenaChatApi=async req=>{calls.push({compact:req.compactVideoPlan===true,attempt:req.videoPlanRetry===true});if(!attachment&&calls.length===1)return {reply:JSON.stringify({unsupported:true}),provider:'groq'};return{reply:JSON.stringify({scenes:[{objects:[{type:'box',position:[0,1,0],scale:[1,2,1],color:'#895244'}],camera:{fromPosition:[3,2,4],fromTarget:[0,1,0],fov:40},environment:{terrain:false}}]}),provider:'groq'};};
  window.checkSirenaFinalVideo=async()=>true;
  window.handleMultiAiToolRequest=async(event,ctx)=>{obj=event.arguments.scenes[0].objects[0];let r={name:event.arguments.filename,blob:new Blob(['mock'],{type:'video/mp4'}),duration:5};if(await ctx.videoJob.accept(event,r,'id',ctx.signal)){let v=document.createElement('video');v.className='sirena-generated-artifact-video';output.appendChild(v)}ctx.sendToolResult('',true,JSON.stringify({file_id:'id'}))};
  const job=createSirenaVideoJob({idea:'Абстрактная геометрическая форма',style:'3D Render Animation',duration:'5 секунд',format:'9:16',voice:false,captions:false,...(attachment?{references:['reference.jpg']}: {})},output,document.createElement('div'),new AbortController().signal);
  await job.run({attachmentData:attachment?[{name:'reference.jpg',mime:'image/jpeg',data:'mock'}]:[]});result.push({calls,type:obj.type,draft:job.sculptureDraft});
 }
 return result;
 });
 expect(result).toEqual([{calls:[{compact:true,attempt:false},{compact:false,attempt:true}],type:'box',draft:false},{calls:[{compact:false,attempt:false}],type:'box',draft:false}]);
});

test('sculpture reflection allocation failure is explicit, before frame delivery, with cleanup',async({page})=>{
 test.skip(!pinned,'Pinned Three.js required');
 const r=await page.evaluate(async c=>{
 sirenaThreeModulePromise=import('/__sirena_test_three/three.module.js');const THREE=await loadSirenaThree();
 const pm=THREE.PMREMGenerator.prototype,saved=pm.fromScene,shadow=Object.getPrototypeOf(new THREE.DirectionalLight().shadow),own=Object.hasOwn(shadow,'dispose'),savedDispose=shadow.dispose;
 let disposed=0,frames=0,error='',failedAllocations=0;
 pm.fromScene=()=>{failedAllocations++;throw Error('test-only PMREM allocation failure')};
 shadow.dispose=function(){disposed++;return savedDispose.call(this)};
 try{await renderSirenaThreeSceneFrames([normalizeSirenaThreeScene({duration:.25,background:c.background,objects:[c.object]})],360,640,4,async()=>{frames++},null,new AbortController().signal)}catch(e){error=e.message}finally{pm.fromScene=saved;if(own)shadow.dispose=savedDispose;else delete shadow.dispose}
 return {disposed,frames,error,failedAllocations};
 },cases[0]);
 expect(r.failedAllocations).toBe(1);expect(r.disposed).toBeGreaterThan(0);expect(r.frames).toBe(0);expect(r.error).toContain('студийные отражения');
});
