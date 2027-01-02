"use strict";

// The iframe is untrusted. This is a bounded diagnostic, not a proof that its
// code or reported game-specific checks are correct.
const SIRENA_GAME_REPORT_LIMIT=11000;
const SIRENA_GAME_OMISSION_KEYS=["errors","consoleErrors","screenshotErrors","controls","offscreen","overlaps","entities","expectedPairs","overlappingPairs","unexpected","missing","checks","invalid","transport"];
function sirenaGameObject(x){return !!x&&typeof x==="object"&&!Array.isArray(x);}
function sirenaGameCount(x){return Number.isSafeInteger(x)&&x>=0&&x<=1e9?x:null;}
function sirenaGameScreenshot(value){
 return typeof value==="string"&&value.length<=4*1024*1024&&/^data:image\/(png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]*={0,2}$/.test(value)?value:null;
}
function sirenaNormalizeGameReport(raw,path){
 if(!sirenaGameObject(raw)||!sirenaGameObject(raw.layout)||!sirenaGameObject(raw.layout.viewport)||!sirenaGameObject(raw.layout.documentOverflow)||
    !sirenaGameObject(raw.collisions)||!["errors","consoleErrors","screenshotErrors","checks"].every(k=>Array.isArray(raw[k]))||
    !["offscreen","overlaps"].every(k=>Array.isArray(raw.layout[k]))||
    !["overlappingPairs","unexpected","missing"].every(k=>Array.isArray(raw.collisions[k]))||
    !(raw.collisions.expectedPairs===null||Array.isArray(raw.collisions.expectedPairs)))throw Error("Game Test вернул некорректный диагностический отчёт.");
 const omissions={};let textTruncations=sirenaGameCount(raw.textTruncations)||0;
 const omit=(key,n=1)=>{if(n>0)omissions[key]=Math.min(1e9,(omissions[key]||0)+n);};
 if(!sirenaGameObject(raw.omissions))omit("invalid");
 else for(const key of SIRENA_GAME_OMISSION_KEYS){
  if(raw.omissions[key]===undefined)continue;
  const n=sirenaGameCount(raw.omissions[key]);if(n===null)omit("invalid");else omit(key,n);
 }
 const count=value=>{const n=sirenaGameCount(value);if(n===null){omit("invalid");return 0;}return n;};
 const bool=value=>{if(typeof value!=="boolean"){omit("invalid");return false;}return value;};
 const text=(value,max,required=false)=>{
  if(typeof value!=="string"){if(required||value!=null)omit("invalid");return "";}
  if(value.length>max)textTruncations++;
  return value.slice(0,max);
 };
 const bounded=(items,key,max,fn)=>{
  if(items.length>max)omit(key,items.length-max);
  const result=[];
  for(let i=0;i<Math.min(max,items.length);i++){
   const row=fn(items[i]);if(row===null)omit("invalid");else result.push(row);
  }
  return result;
 };
 const errors=bounded(raw.errors,"errors",20,x=>text(x,240,true));
 const consoleErrors=bounded(raw.consoleErrors,"consoleErrors",20,x=>text(x,240,true));
 const screenshotErrors=bounded(raw.screenshotErrors,"screenshotErrors",10,x=>text(x,160,true));
 const rect=value=>{
  if(!sirenaGameObject(value)||!["x","y","width","height"].every(k=>Number.isFinite(value[k])))return null;
  return Object.fromEntries(["x","y","width","height"].map(k=>[k,Math.max(-1e7,Math.min(1e7,Math.round(value[k])))]));
 };
 const offscreen=bounded(raw.layout.offscreen,"offscreen",20,x=>{
  if(!sirenaGameObject(x))return null;const r=rect(x.rect);if(!r)return null;
  return{element:text(x.element,40,true),label:text(x.label,60),rect:r};
 });
 const overlaps=bounded(raw.layout.overlaps,"overlaps",20,x=>{
  if(!sirenaGameObject(x)||!Number.isFinite(x.ratio))return null;
  return{a:text(x.a,60,true),b:text(x.b,60,true),ratio:Math.max(0,Math.min(100,Math.round(x.ratio)))};
 });
 const pairs=(items,key)=>bounded(items,key,20,x=>Array.isArray(x)&&x.length===2&&x.every(v=>typeof v==="string"&&v.length<=60)?[x[0],x[1]]:null);
 const checks=bounded(raw.checks,"checks",30,x=>{
  if(!sirenaGameObject(x))return null;
  if(typeof x.passed!=="boolean")omit("invalid");
  return{name:text(x.name,100,true)||"unnamed",passed:x.passed===true,details:text(x.details,240)};
 });
 const layout={viewport:{width:count(raw.layout.viewport.width),height:count(raw.layout.viewport.height)},
  documentOverflow:{horizontal:bool(raw.layout.documentOverflow.horizontal),vertical:bool(raw.layout.documentOverflow.vertical)},
  interactiveElements:count(raw.layout.interactiveElements),offscreen,overlaps};
 const collisions={available:bool(raw.collisions.available),entityCount:count(raw.collisions.entityCount),
  overlappingPairs:pairs(raw.collisions.overlappingPairs,"overlappingPairs"),
  expectedPairs:raw.collisions.expectedPairs===null?null:pairs(raw.collisions.expectedPairs,"expectedPairs"),
  unexpected:pairs(raw.collisions.unexpected,"unexpected"),missing:pairs(raw.collisions.missing,"missing"),
  note:"AABB по данным самой игры; не независимая проверка физики."};
 const report={title:text(raw.title,120),readyState:["loading","interactive","complete"].includes(raw.readyState)?raw.readyState:"unknown",
  errors,consoleErrors,screenshotErrors,rafFrames:count(raw.rafFrames),canvasCount:count(raw.canvasCount),webglAvailable:bool(raw.webglAvailable),
  interactiveCount:count(raw.interactiveCount),bodyText:text(raw.bodyText,700),layout,collisions,checks};
 if(report.readyState==="unknown"||collisions.expectedPairs!==null&&!collisions.available)omit("invalid");
 const diagnosticCounts={errors:errors.length+(omissions.errors||0),consoleErrors:consoleErrors.length+(omissions.consoleErrors||0),
  checks:checks.length+(omissions.checks||0),checksFailed:checks.filter(x=>!x.passed).length,
  collisionMismatches:collisions.unexpected.length+collisions.missing.length+(omissions.unexpected||0)+(omissions.missing||0),
  layoutWarnings:offscreen.length+overlaps.length+(omissions.offscreen||0)+(omissions.overlaps||0)+(layout.documentOverflow.horizontal?1:0)};
 const screenshot=sirenaGameScreenshot(raw.screenshotDataUrl);
 const hasActivity=report.rafFrames>0||report.canvasCount>0||report.interactiveCount>0;
 const hasHooks=checks.length>0||collisions.available&&collisions.entityCount>=2&&collisions.expectedPairs!==null;
 const problems=diagnosticCounts.errors>0||diagnosticCounts.consoleErrors>0||diagnosticCounts.checksFailed>0||diagnosticCounts.collisionMismatches>0;
 const result={success:false,path:String(path).slice(0,180),assessment:"incomplete",behaviorVerified:false,diagnosticsTruncated:false,omissions,diagnosticCounts,
  ...report,textTruncations:Math.min(1e9,textTruncations),screenshotCaptured:!!screenshot,layoutWarnings:diagnosticCounts.layoutWarnings,
  note:"Базовая браузерная диагностика, не доказательство прохождения игры. Проверки и AABB от самой игры — самоотчёт. WebGL — доступность контекста, не подтверждение рендера игры."};
 const assess=()=>{
  result.diagnosticsTruncated=Object.keys(omissions).length>0;
  result.success=!problems&&!result.diagnosticsTruncated&&hasActivity;
  result.assessment=problems?"problems":!result.success?"incomplete":hasHooks?"hooks_reported":"smoke_pass";
 };
 assess();
 // Both WebSocket ends cap tool result text at 12,000 chars. Keep complete
 // JSON and all assessment fields, even for an oversized untrusted report.
 const prune=[["offscreen",offscreen],["overlaps",overlaps],["overlappingPairs",collisions.overlappingPairs],
  ["expectedPairs",collisions.expectedPairs],["unexpected",collisions.unexpected],["missing",collisions.missing],
  ["checks",checks],["screenshotErrors",screenshotErrors],["errors",errors],["consoleErrors",consoleErrors]];
 while(JSON.stringify(result).length>SIRENA_GAME_REPORT_LIMIT){
  const item=prune.find(([,list])=>list?.length);
  if(!item)throw Error("Game Test: отчёт превышает лимит.");
  item[1].pop();omit(item[0]);omit("transport");assess();
 }
 return{result,screenshot};
}
