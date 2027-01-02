const {test,expect}=require('@playwright/test');
async function setup(page){
 await page.route('https://**',r=>r.abort());await page.goto('/');
}
async function game(page,html,actions=[]){
 return page.evaluate(async({html,actions})=>{
  sirenaWorkspaceOperation({operation:'write',path:'diagnostic.html',content:html});
  const result=await sirenaWorkspaceTestGame('diagnostic.html',actions,500);
  return{result,frame:!!document.querySelector('iframe[title="SIRENA Game Test"]'),networkSnapshot:!!document.querySelector('#workspaceGameScreenshot img')};
 },{html,actions});
}
test('actual local canvas smoke run is not verified gameplay; console.error fails',async({page})=>{
 await setup(page);
 const first=await game(page,'<canvas id="c" width="80" height="60"></canvas><script>c.getContext("2d").fillRect(3,3,20,20);requestAnimationFrame(()=>{});</script>');
 expect(first.frame).toBe(false);expect(first.result.assessment).toBe('smoke_pass');expect(first.result.success).toBe(true);
 expect(first.result.behaviorVerified).toBe(false);expect(first.result.screenshotCaptured).toBe(true);expect(first.networkSnapshot).toBe(true);
 await expect(page.locator('#workspaceStatus')).toContainText('прохождение игры не подтверждено');
 const bad=await game(page,'<button>Test</button><script>console.error("broken game");requestAnimationFrame(()=>{});</script>');
 expect(bad.result.success).toBe(false);expect(bad.result.assessment).toBe('problems');expect(bad.result.consoleErrors).toContain('broken game');
 await expect(page.locator('#workspaceStatus')).toContainText('console.error: 1');
});
test('actual action and self-reported checks are labelled, false-like and AABB mismatch fail',async({page})=>{
 await setup(page);
 const good='<button id="start">Start</button><script>let clicked=false;start.onclick=()=>clicked=true;window.__SIRENA_GAME_TEST_HOOKS__={runChecks:()=>[{name:"clicked",passed:clicked,details:"self-report"}],snapshot:()=>({entities:[{id:"a",x:0,y:0,width:10,height:10},{id:"b",x:5,y:0,width:10,height:10}],expectedCollisions:[["a","b"]]})};</script>';
 const result=(await game(page,good,[{type:'click',selector:'#start'}])).result;
 expect(result.assessment).toBe('hooks_reported');expect(result.success).toBe(true);expect(result.behaviorVerified).toBe(false);
 expect(result.checks[0].passed).toBe(true);expect(result.collisions.unexpected).toEqual([]);
 const falseLike=(await game(page,good.replace('passed:clicked','passed:"false"'),[{type:'click',selector:'#start'}])).result;
 expect(falseLike.success).toBe(false);expect(falseLike.checks[0].passed).toBe(false);
 const mismatch=(await game(page,good.replace('expectedCollisions:[["a","b"]]','expectedCollisions:[]'),[{type:'click',selector:'#start'}])).result;
 expect(mismatch.success).toBe(false);expect(mismatch.diagnosticCounts.collisionMismatches).toBe(1);
});
test('actual oversized controls/entities are incomplete, bounded report, no external screenshot loader',async({page})=>{
 const attempted=[];page.on('request',req=>{if(req.url().includes('html2canvas'))attempted.push(req.url());});await setup(page);
 const html='<div>'+Array.from({length:140},(_,i)=>'<button>'+i+'</button>').join('')+'</div><script>window.__SIRENA_GAME_TEST_HOOKS__={snapshot:()=>({entities:Array.from({length:170},(_,i)=>({id:i,x:0,y:0,width:1,height:1})),expectedCollisions:[]}),runChecks:()=>Array.from({length:60},(_,i)=>({name:"check "+i,passed:true}))};</script>';
 const {result,frame}=await game(page,html);
 expect(result.success).toBe(false);expect(result.assessment).toBe('incomplete');expect(result.diagnosticsTruncated).toBe(true);
 expect(result.omissions.controls).toBeGreaterThan(0);expect(result.omissions.entities).toBeGreaterThan(0);expect(result.omissions.checks).toBeGreaterThan(0);
 expect(JSON.stringify(result).length).toBeLessThanOrEqual(11000);expect(frame).toBe(false);expect(attempted).toEqual([]);
});
