// Executed inside the existing sandboxed game preview, not a trusted test oracle.
function sirenaGameTestFrameBootstrap(){
 const s=window.__sirenaGameTest={errors:[],consoleErrors:[],screenshotErrors:[],frames:0};
 const omitted={};let textTruncations=0;
 const drop=(key,count=1)=>{if(count>0)omitted[key]=(omitted[key]||0)+count;};
 const str=(value,max=240)=>{const text=typeof value==="string"?value:typeof value==="number"||typeof value==="boolean"?String(value):"";if(text.length>max)textTruncations++;return text.slice(0,max);};
 const push=(key,value,max=20)=>{if(s[key].length<max)s[key].push(str(value));else drop(key);};
 // Body/label text is a short preview, not an exhaustive DOM extraction.
 const sampleText=(root,max)=>{
  if(!root)return "";
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let out="",node,seen=0;
  while(out.length<max&&seen++<256&&(node=walker.nextNode())){
   if(node.parentElement?.closest("script,style,noscript,template"))continue;
   out+=str(node.nodeValue,max-out.length);
  }
  return out;
 };
 const raf=window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame=fn=>raf(t=>{s.frames++;fn(t);});
 window.addEventListener("error",e=>push("errors",str(e.message)||"runtime error"));
 window.addEventListener("unhandledrejection",e=>push("errors",str(e.reason?.message)||str(e.reason)||"unhandled rejection"));
 const old=console.error.bind(console);
 console.error=(...args)=>{push("consoleErrors",args.slice(0,8).map(x=>str(x)||"[object]").join(" "));old(...args);};
 const selector="button,a,input,select,textarea,[role=button]";
 function layout(){
  const nodes=document.querySelectorAll(selector);
  if(nodes.length>128)drop("controls",nodes.length-128);
  const rects=[];
  for(let i=0;i<Math.min(nodes.length,128);i++){
   const e=nodes[i],r=e.getBoundingClientRect(),st=getComputedStyle(e);
   if(r.width>2&&r.height>2&&st.display!=="none"&&st.visibility!=="hidden"&&Number(st.opacity)!==0)rects.push({e,r});
  }
  const label=e=>str(sampleText(e,60)||e.getAttribute("aria-label")||e.getAttribute("placeholder")||"",60).trim();
  const offscreen=[],overlaps=[];
  for(const {e,r} of rects)if(r.left< -2||r.top< -2||r.right>innerWidth+2||r.bottom>innerHeight+2){
   if(offscreen.length<20)offscreen.push({element:e.tagName.toLowerCase(),label:label(e),rect:{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}});else drop("offscreen");
  }
  for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
   const a=rects[i],b=rects[j];if(a.e.contains(b.e)||b.e.contains(a.e))continue;
   const w=Math.max(0,Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)),h=Math.max(0,Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top));
   const area=w*h,small=Math.min(a.r.width*a.r.height,b.r.width*b.r.height);
   if(small>0&&area/small>.72){if(overlaps.length<20)overlaps.push({a:label(a.e),b:label(b.e),ratio:Math.round(area/small*100)});else drop("overlaps");}
  }
  return{viewport:{width:innerWidth,height:innerHeight},documentOverflow:{horizontal:document.documentElement.scrollWidth>innerWidth+2,vertical:document.documentElement.scrollHeight>innerHeight+2},interactiveElements:rects.length,offscreen,overlaps};
 }
 function collisions(snapshot){
  const available=!!(snapshot&&Array.isArray(snapshot.entities));
  const entities=available?snapshot.entities:[];
  const supplied=Array.isArray(snapshot?.expectedCollisions);
  const base={available,entityCount:entities.length,overlappingPairs:[],expectedPairs:supplied?[]:null,unexpected:[],missing:[],note:supplied?"AABB по данным самой игры.":"Для сравнения нужны expectedCollisions от самой игры."};
  const id=value=>(typeof value==="string"||typeof value==="number"&&Number.isFinite(value))&&String(value).length<=60&&String(value).length>0?String(value):null;
  const pair=(a,b)=>[a,b].sort();
  if((snapshot?.entities!==undefined||supplied)&&!available)drop("entities");
  if(snapshot?.expectedCollisions!==undefined&&!supplied)drop("expectedPairs");
  if(entities.length>128){drop("entities",entities.length-128);return base;}
  if(supplied&&snapshot.expectedCollisions.length>256){drop("expectedPairs",snapshot.expectedCollisions.length-256);return base;}
  const seen=new Set(),usable=[];
  for(const e of entities){
   const name=id(e?.id);
   if(!name||seen.has(name)||![e.x,e.y,e.width,e.height].every(Number.isFinite)||e.width<0||e.height<0){drop("entities");continue;}
   seen.add(name);usable.push({id:name,x:e.x,y:e.y,width:e.width,height:e.height,collidable:e.collidable!==false});
  }
  const actual=new Map(),expected=new Map();
  for(let i=0;i<usable.length;i++)for(let j=i+1;j<usable.length;j++){
   const a=usable[i],b=usable[j];if(!a.collidable||!b.collidable)continue;
   if(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y){
    const p=pair(a.id,b.id);actual.set(JSON.stringify(p),p);
   }
  }
  if(supplied)for(const item of snapshot.expectedCollisions){
   const a=Array.isArray(item)&&item.length===2?id(item[0]):null,b=Array.isArray(item)&&item.length===2?id(item[1]):null;
   if(!a||!b||a===b){drop("expectedPairs");continue;}
   const p=pair(a,b);expected.set(JSON.stringify(p),p);
  }
  const append=(key,p)=>{if(base[key].length<20)base[key].push(p);else drop(key);};
  for(const [key,p] of actual){append("overlappingPairs",p);if(supplied&&!expected.has(key))append("unexpected",p);}
  if(supplied)for(const [key,p] of expected){append("expectedPairs",p);if(!actual.has(key))append("missing",p);}
  return base;
 }
 async function capture(){
  try{
   // Never fetch a screenshot library. Reuse it only if the existing game
   // already supplied it, otherwise copy a bounded local canvas.
   if(typeof window.html2canvas==="function"){
    const cv=await window.html2canvas(document.body,{backgroundColor:"#fff",width:Math.min(innerWidth,1280),height:Math.min(innerHeight,720),scale:Math.min(1,900/Math.max(1,innerWidth)),useCORS:false,logging:false});
    if(cv?.width>0&&cv?.height>0&&cv.width<=1280&&cv.height<=720)return cv.toDataURL("image/jpeg",.66);
    push("screenshotErrors","Screenshot dimensions outside bounds",10);
   }
  }catch(e){push("screenshotErrors","Screenshot: "+str(e?.message),10);}
  try{
   const canvases=document.querySelectorAll("canvas");let source=null;
   for(let i=0;i<Math.min(128,canvases.length);i++)if(canvases[i].width&&canvases[i].height){source=canvases[i];break;}
   if(source?.width&&source?.height){
    const cv=document.createElement("canvas"),scale=Math.min(1,1280/source.width,720/source.height);
    cv.width=Math.max(1,Math.round(source.width*scale));cv.height=Math.max(1,Math.round(source.height*scale));
    cv.getContext("2d").drawImage(source,0,0,cv.width,cv.height);return cv.toDataURL("image/png");
   }
  }catch(e){push("screenshotErrors","Canvas screenshot: "+str(e?.message),10);}
  return null;
 }
 window.addEventListener("message",async event=>{
  if(event.source!==window.parent)return;
  const d=event.data||{};
  if(d.type==="sirena-game-action"){
   const a=d.action||{};
   if(a.type==="press"){
    const key=a.key==="Space"?" ":a.key;
    for(const type of ["keydown","keyup"])document.dispatchEvent(new KeyboardEvent(type,{key,bubbles:true,cancelable:true}));
   }else if(a.type==="click"){
    try{const el=document.querySelector(a.selector);if(el)el.click();else push("errors","Test selector not found: "+str(a.selector,120));}
    catch(e){push("errors","Invalid test selector: "+str(e?.message,120));}
   }
  }else if(d.type==="sirena-game-report"){
   let webgl=false;try{const c=document.createElement("canvas");webgl=!!(c.getContext("webgl2")||c.getContext("webgl"));}catch(_){}
   let snapshot=null;const checks=[];
   const hooks=window.__SIRENA_GAME_TEST_HOOKS__||window.__sirenaGameTestHooks;
   try{
    if(hooks&&typeof hooks.snapshot==="function")snapshot=await hooks.snapshot();
    if(hooks&&typeof hooks.runChecks==="function"){
     const raw=await hooks.runChecks();
     if(!Array.isArray(raw))drop("checks");
     else{
      if(raw.length>30)drop("checks",raw.length-30);
      for(let i=0;i<Math.min(raw.length,30);i++){
       const x=raw[i];
       if(!x||typeof x!=="object"||typeof x.passed!=="boolean"){checks.push({name:str(x?.name,100)||"unnamed",passed:false,details:"Invalid hook result (passed must be boolean)"});continue;}
       checks.push({name:str(x.name,100)||"unnamed",passed:x.passed,details:str(x.details,240)});
      }
     }
    }
   }catch(e){push("errors","Game test hook: "+str(e?.message));}
   const screenshotDataUrl=await capture(),layoutResult=layout(),collisionResult=collisions(snapshot);
   window.parent.postMessage({type:"sirena-game-report",data:{title:str(document.title,120),readyState:document.readyState,errors:s.errors,consoleErrors:s.consoleErrors,screenshotErrors:s.screenshotErrors,rafFrames:s.frames,canvasCount:document.querySelectorAll("canvas").length,webglAvailable:webgl,interactiveCount:document.querySelectorAll(selector+",canvas").length,bodyText:sampleText(document.body,700),layout:layoutResult,collisions:collisionResult,checks,screenshotDataUrl,omissions:omitted,textTruncations}}, "*");
  }
 });
}
function buildSirenaGameTestBootstrap(){return "("+sirenaGameTestFrameBootstrap.toString()+")()";}
