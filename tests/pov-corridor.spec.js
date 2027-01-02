const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const pinned=process.env.SIRENA_TEST_THREE_DIR;
const opts={style:'POV Story Shorts',idea:'3D POV: иду по коридору дома и открываю дверь',duration:'5 секунд',format:'9:16',voice:false,captions:false};
const item={type:'povCorridor',setting:'home',action:'openDoor',palette:{wall:'#d6cab7',wood:'#8a593c',accent:'#416d64',sleeve:'#344858',skin:'#d8ac8e'},lighting:'day',lens:'wide',motion:'gentle'};
const plan={scenes:[{objects:[item]}],continuity:'Home hallway door action.'};
test.beforeEach(async({page})=>{
 await page.route('https://**',r=>r.abort());
 if(pinned)await page.route('**/__sirena_test_three/*',r=>{const n=r.request().url().split('/').at(-1);return /^[a-zA-Z0-9._-]+\.js$/.test(n)&&fs.existsSync(path.join(pinned,n))?r.fulfill({path:path.join(pinned,n),contentType:'application/javascript'}):r.abort()});
 await page.goto('/');
});
test('POV compact intent is narrowly gated, explicit 2D and complex stories remain legacy',async({page})=>{
 const result=await page.evaluate(({opts,item,plan})=>{
  const parse=(s,o=opts,mode='3d',d=5)=>parseSirenaShotPlan(JSON.stringify({scenes:[s]}),[d],o,mode,540,960);
  const rejects=f=>{try{f();return false;}catch{return true;}};
  const variants=[{objects:[{type:'box'}]},{objects:[{...item,action:'walk'}]},{objects:[{...item,setting:'office'}]},{objects:[{...item,palette:{...item.palette,wall:'url(https://x)'}}]},{objects:[{...item,code:'alert(1)'}]},{objects:[item,{type:'box'}]},{objects:[item],camera:{fromPosition:[0,5,9]}},{objects:[item],layers:[{type:'rect',w:.1,h:.1}]}];
  const outside=[{...opts,idea:'2D POV: иду по коридору дома и открываю дверь'},{...opts,idea:'POV: иду по коридору дома и открываю дверь'},{...opts,idea:'3D POV: я в коридоре вижу монстра и убегаю'},{...opts,idea:'3D POV walking down the corridor of Hogwarts'},{...opts,idea:'3D POV walk down a corridor and open a red door with a robot'},{...opts,duration:'30 секунд'},{...opts,references:['photo.jpg']},{...opts,sculptureTextOnly:false},{...opts,style:'3D Render Animation'},{...opts,idea:'3D POV walk down an office corridor into a room'},{...opts,idea:'3D POV walk down a hallway with hands'}];
  return {intent:sirenaPovCorridorIntent(opts),walk:sirenaPovCorridorIntent({...opts,idea:'3D POV walking down an office corridor'}),outside:outside.map(o=>sirenaPovCorridorIntent(o)),reject:variants.map(s=>rejects(()=>parse(s))),outsideRejected:outside.map(o=>rejects(()=>parse(plan.scenes[0],o,sirenaContentMode(o)))),legacy3d:parse({objects:[{type:'box'}]},{...opts,idea:'3D POV: a mysterious city'},'3d').scenes[0].objects[0].type,legacy2d:parse({layers:[{type:'rect',x:.5,y:.5,w:.4,h:.4}]},{...opts,idea:'2D POV: hallway'},'2d').scenes[0].layers[0].type,valid:parse(plan.scenes[0]).scenes[0].objects[0].type};
 },{opts,item,plan});
 expect(result).toMatchObject({intent:{action:'openDoor',setting:'home',lighting:null},walk:{action:'walk',setting:'office',lighting:null},outside:Array(11).fill(null),reject:Array(8).fill(true),outsideRejected:Array(11).fill(true),legacy3d:'box',legacy2d:'rect',valid:'povCorridor'});
});
test('actual geometry: corridor camera movement, fixed hinge, visible grip contact/IK and a real opened passage',async({page})=>{
 test.skip(!pinned,'Set SIRENA_TEST_THREE_DIR');test.setTimeout(120000);
 const result=await page.evaluate(async item=>{
  sirenaThreeModulePromise=import('/__sirena_test_three/three.module.js');const T=await loadSirenaThree(),report=[];
  for(const [w,h] of [[360,640],[640,360],[480,480]])for(const lens of ['normal','wide'])for(const action of ['walk','openDoor'])for(const duration of [3,5]){
   report.push({action,duration,frames:(await checkSirenaPovFraming({objects:[{...item,action,lens}],duration},w,h)).length});
  }
  const root=createSirenaPovCorridor(T,item),cam=createSirenaPovCamera(T,item,360,640),a=root.userData.pov;
  let tris=0,meshes=0,finite=true;root.traverse(o=>{if(!o.isMesh)return;meshes++;const g=o.geometry;tris+=(g.index?.count||g.getAttribute('position').count)/3*(o.isInstancedMesh?o.count:1);finite&&=[...g.getAttribute('position').array].every(Number.isFinite);});
  const hinge=a.door.getWorldPosition(new T.Vector3()).toArray();
  updateSirenaPovCorridor(T,root,cam,item,0,5);const ray=new T.Raycaster(new T.Vector3(0,1.45,-2.4),new T.Vector3(0,0,-1));const blocked=ray.intersectObject(a.doorLeaf).length>0;
  const contact=updateSirenaPovCorridor(T,root,cam,item,.61,5),camP=cam.position.toArray(),doorAngle=a.door.rotation.y;
  const handOnGrip=contact.handPosition.distanceTo(contact.gripWorld)<.001&&a.hand.visible;const armLengths=contact.armLengths;
  updateSirenaPovCorridor(T,root,cam,item,1,5);const clear=ray.intersectObject(a.doorLeaf).length===0,open=a.door.rotation.y,stable=JSON.stringify(hinge)===JSON.stringify(a.door.getWorldPosition(new T.Vector3()).toArray()),withdrawn=!a.hand.visible;
  updateSirenaPovCorridor(T,root,cam,item,.61,5);const deterministic=JSON.stringify(camP)===JSON.stringify(cam.position.toArray())&&a.door.rotation.y===doorAngle;
  disposeSirenaPovCorridor(root);return {report,blocked,clear,open,stable,withdrawn,handOnGrip,armLengths,deterministic,tris,meshes,finite};
 },item);
 expect(result).toMatchObject({blocked:true,clear:true,stable:true,withdrawn:true,handOnGrip:true,deterministic:true,finite:true});
 expect(result.report).toHaveLength(24);expect(result.report.every(x=>x.frames===21)).toBe(true);expect(result.open).toBeGreaterThan(1.3);expect(result.armLengths[0]).toBeCloseTo(.34,4);expect(result.armLengths[1]).toBeCloseTo(.33,4);expect(result.tris).toBeLessThan(45000);expect(result.meshes).toBeLessThan(220);
});
test('real Animations UI requests one compact POV plan, rejects wrong action, samples actual WebGL frames',async({page},testInfo)=>{
 test.skip(!pinned,'Set SIRENA_TEST_THREE_DIR');test.setTimeout(180000);
 await page.evaluate(async({plan,item})=>{
  sirenaThreeModulePromise=import('/__sirena_test_three/three.module.js');window.__povPlanCalls=[];window.__povCapture=null;
  window.requestSirenaChatApi=async req=>{window.__povPlanCalls.push({prompt:req.requestMessage,compact:req.compactVideoPlan===true,retry:req.videoPlanRetry===true});return{reply:JSON.stringify(window.__povPlanCalls.length===1?{scenes:[{objects:[{...item,action:'walk'}]}]}:plan)};};
  window.handleMultiAiToolRequest=async(event,c)=>{
   if(event.name!=='video_render'){c.sendToolResult('',false,'','unexpected tool');return;}
   const spec=normalizeSirenaThreeScene(event.arguments.scenes[0]);const frames=[];
   const result=await renderSirenaThreeSceneFrames([spec],360,640,2,async(i,blob)=>{if([0,2,4,5,6,7,9].includes(i)){const b=new Uint8Array(await blob.arrayBuffer());let raw='';for(let off=0;off<b.length;off+=8192)raw+=String.fromCharCode(...b.subarray(off,off+8192));frames.push({i,data:btoa(raw)});}},null,c.signal);
   window.__povCapture={frames,result,object:spec.objects[0],duration:event.arguments.scenes[0].duration,requestedSize:[event.arguments.width,event.arguments.height],draft:c.videoJob.povDraft};
   // Deliberately terminate the tool after sampled frames: no fake MP4 or
   // synthetic video success is presented to the user.
   c.sendToolResult('',false,'','POV_TEST_FRAME_CAPTURE_ONLY');
  };
  showView('animationsView');
 },{plan,item});
 await page.locator('#cfStyleRibbon [aria-label="POV Story Shorts"]').click();
 await expect(page.locator('#cfSelectedText')).toHaveText('Стиль: POV Story Shorts');
 await page.selectOption('#cfDuration','5 секунд');await page.uncheck('#cfVoice');await page.uncheck('#cfCaptions');await page.fill('#cfPrompt',opts.idea);await page.click('#cfCreate',{timeout:30_000});
 await page.waitForFunction(()=>window.__povCapture!==null,{},{timeout:150000});
 const result=await page.evaluate(()=>({capture:window.__povCapture,calls:window.__povPlanCalls}));
 expect(result.calls).toHaveLength(2);expect(result.calls.every(x=>x.compact&&x.prompt.includes('povCorridor')&&x.prompt.includes('openDoor'))).toBe(true);expect(result.calls.map(x=>x.retry)).toEqual([false,true]);
 expect(result.capture).toMatchObject({object:item,duration:5,draft:true,result:{frames:10,duration:5}});
 const hashes=[];for(const frame of result.capture.frames){const bytes=Buffer.from(frame.data,'base64');expect(bytes.subarray(0,2)).toEqual(Buffer.from([0xff,0xd8]));hashes.push(crypto.createHash('sha256').update(bytes).digest('hex'));const f=testInfo.outputPath('pov-frame-'+frame.i+'.jpg');fs.writeFileSync(f,bytes);await testInfo.attach('actual WebGL t='+frame.i/2+'s',{path:f,contentType:'image/jpeg'});}
 expect(new Set(hashes).size).toBe(7);await expect(page.locator('#cfStatus')).toContainText('POV_TEST_FRAME_CAPTURE_ONLY');
});
