const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/workspace-game-report.js'),'utf8'),ctx);
function raw(){return{title:'test',readyState:'complete',errors:[],consoleErrors:[],screenshotErrors:[],rafFrames:1,canvasCount:1,webglAvailable:true,interactiveCount:1,bodyText:'',layout:{viewport:{width:1280,height:720},documentOverflow:{horizontal:false,vertical:false},interactiveElements:0,offscreen:[],overlaps:[]},collisions:{available:false,entityCount:0,expectedPairs:null,overlappingPairs:[],unexpected:[],missing:[]},checks:[],omissions:{}};}
const norm=value=>JSON.parse(JSON.stringify(ctx.sirenaNormalizeGameReport(value,'game.html')));
test('smoke only, strict failure, explicit self-report and missing activity',()=>{
 assert.equal(norm(raw()).result.assessment,'smoke_pass');
 assert.equal(norm(raw()).result.behaviorVerified,false);
 const c=raw();c.consoleErrors=['error'];assert.equal(norm(c).result.success,false);
 const h=raw();h.checks=[{name:'move',passed:true,details:'claimed'}];assert.equal(norm(h).result.assessment,'hooks_reported');
 const noPairs=raw();noPairs.collisions.available=true;noPairs.collisions.entityCount=1;noPairs.collisions.expectedPairs=[];assert.equal(norm(noPairs).result.assessment,'smoke_pass');
 h.checks[0].passed='false';assert.equal(norm(h).result.success,false);assert.equal(norm(h).result.diagnosticCounts.checksFailed,1);
 const empty=raw();empty.rafFrames=0;empty.canvasCount=0;empty.interactiveCount=0;assert.equal(norm(empty).result.assessment,'incomplete');
});
test('forged top-level keys ignored; report capped preserving failure and valid JSON',()=>{
 const r=raw();Object.assign(r,{success:true,path:'FORGED',behaviorVerified:true,note:'FORGED',secret:'DO_NOT_FORWARD',diagnosticCounts:{errors:0}});
 r.errors=['actual error',...Array(40).fill('x'.repeat(240))];r.consoleErrors=Array(20).fill('z'.repeat(240));
 r.checks=Array.from({length:500},()=>({name:'a'.repeat(100),passed:true,details:'b'.repeat(240)}));
 r.layout.offscreen=Array.from({length:20},()=>({element:'button',label:'x'.repeat(60),rect:{x:0,y:0,width:100,height:100}}));
 r.screenshotDataUrl='data:image/png;base64,FORGED';
 const {result,screenshot}=norm(r);assert.equal(result.success,false);assert.equal(result.path,'game.html');
 assert.equal(result.behaviorVerified,false);assert.equal(result.assessment,'problems');assert.equal(result.diagnosticCounts.errors,41);
 assert.equal(result.diagnosticCounts.consoleErrors,20);assert.equal(result.screenshotCaptured,false);assert.equal(screenshot,null);
 assert.equal(result.diagnosticsTruncated,true);assert.ok(result.omissions.transport>0);
 const clipped=raw();clipped.bodyText='x'.repeat(800);assert.equal(norm(clipped).result.textTruncations,1);assert.equal(norm(clipped).result.diagnosticsTruncated,false);
 const encoded=JSON.stringify(result);assert.ok(encoded.length<=11000);assert.ok(!encoded.includes('DO_NOT_FORWARD')&&!encoded.includes('FORGED'));
 assert.ok(JSON.parse(encoded).note.includes('не доказательство'));
});
test('incomplete collection cannot pass, malformed reports refuse, true screenshot has bounded signature',()=>{
 const r=raw();r.omissions={controls:400};assert.equal(norm(r).result.assessment,'incomplete');assert.equal(norm(r).result.success,false);
 assert.throws(()=>norm({errors:[]}),/некорректный/);
 assert.equal(ctx.sirenaGameScreenshot('data:image/png;base64,iVBORw0KGgoAAA='),'data:image/png;base64,iVBORw0KGgoAAA=');
 assert.equal(ctx.sirenaGameScreenshot('data:image/svg+xml;base64,abcd'),null);
});
