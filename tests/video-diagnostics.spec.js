const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const helper = path.join(__dirname, "../js/sirena-video-diagnostics.js");

function metricsContext() {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(helper, "utf8"), ctx);
  return ctx;
}
function rgba(w, h, color, rectangle) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = rectangle && x >= rectangle.x && x < rectangle.x + 12 && y >= 8 && y < 20 ? rectangle.color : color;
    data.set([...c, 255], (y * w + x) * 4);
  }
  return data;
}

test("pure metrics distinguish uniform, chromatic texture, and gradual motion without artistic verdict", () => {
  const ctx = metricsContext(), n = 48;
  const black = rgba(n, n, [0,0,0]), white = rgba(n,n,[255,255,255]);
  expect(ctx.sirenaVideoFrameMetrics(black,n,n)).toMatchObject({meanLuma:0, almostUniform:true, meanLumaEdge:0});
  expect(ctx.sirenaVideoFrameMetrics(white,n,n)).toMatchObject({meanLuma:255, almostUniform:true});
  // Equal approximate luma, different chroma: RGB variance protects against
  // mistakenly declaring the graphic blank.
  const chroma = rgba(n,n,[0,75,0],{x:10,color:[254,0,0]});
  expect(ctx.sirenaVideoFrameMetrics(chroma,n,n).almostUniform).toBe(false);
  const staticFrame = rgba(n,n,[20,40,60],{x:2,color:[220,180,90]});
  const summary = frames => ctx.sirenaSummarizeVideoSamples(frames.map((data,i)=>({time:i,rgba:data})),n,n);
  const staticReport = summary([staticFrame,staticFrame,staticFrame]);
  expect(staticReport.temporal.nearStatic).toBe(true);
  expect(staticReport.uniformSamples).toBe(0);
  expect(staticReport.warnings.map(x=>x.code)).toEqual(["near_static"]);
  const motion = summary([staticFrame,rgba(n,n,[20,40,60],{x:16,color:[220,180,90]}),rgba(n,n,[20,40,60],{x:30,color:[220,180,90]})]);
  expect(motion.temporal.maxChangedFraction).toBeGreaterThan(.1);
  expect(motion.temporal.nearStatic).toBe(false);
  // Every adjacent pair changes by 1.5, but full clip changes by 6.
  const slow = summary([0,1,3,4,6].map(d=>rgba(n,n,[60+d,60+d,60+d])));
  expect(slow.temporal.maxMeanAbsRgb).toBe(6);
  expect(slow.temporal.nearStatic).toBe(false);
  expect(summary([black,black,black]).warnings.map(x=>x.code)).toEqual(["almost_uniform","very_dark","near_static"]);
  expect(() => ctx.sirenaVideoFrameMetrics(new Uint8ClampedArray(100),n,n)).toThrow();
});

test.beforeEach(async ({page,baseURL}) => {
  const origin = new URL(baseURL).origin;
  await page.route("**/*", route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname === "/diagnostic-test.html") return route.fulfill({contentType:"text/html",body:"<!doctype html><title>Local video QA</title>"});
    return route.continue();
  });
  await page.goto("/diagnostic-test.html");
  await page.addScriptTag({path:helper});
});

test("actual silent H264 samples detect moving scene, static graphic and uniform black", async ({page}) => {
  const support = await page.evaluate(()=>document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"'));
  test.skip(!support,"Browser does not advertise H264 MP4 decode support");
  const result = await page.evaluate(async ()=>{
    const observations={};
    for(const name of ["motion","static","blank"]){
      const blob=await fetch("/tests/fixtures/video-diagnostics/"+name+".mp4").then(r=>r.blob());
      observations[name]=await diagnoseSirenaVideoBlob(new Blob([blob],{type:"video/mp4"}));
    }
    return observations;
  });
  for(const report of Object.values(result)){
    expect(report.status,JSON.stringify(report)).toBe("sampled");
    expect(report.sampleCount).toBe(5);
    expect(report.sampleWidth).toBe(96);expect(report.sampleHeight).toBe(64);
    expect(report.duration).toBeCloseTo(2,1);
    expect(report.frames.every((f,i,a)=>i===0||f.time>a[i-1].time)).toBe(true);
    expect(Object.hasOwn(report,"pass")).toBe(false);
  }
  expect(result.motion.temporal.nearStatic).toBe(false);
  expect(result.motion.temporal.maxChangedFraction).toBeGreaterThan(.05);
  expect(result.static.temporal.nearStatic).toBe(true);
  expect(result.static.uniformSamples).toBe(0);
  expect(result.blank.uniformSamples).toBe(5);
  expect(result.blank.darkSamples).toBe(5);
  console.log("decoded QA metrics",Object.fromEntries(Object.entries(result).map(([k,r])=>[k,{samples:r.sampleCount,uniform:r.uniformSamples,dark:r.darkSamples,temporal:r.temporal,luma:r.frames[0].meanLuma,edges:r.frames[0].meanLumaEdge,warnings:r.warnings.map(w=>w.code)}])));
});

test("invalid or oversize local inputs skip without allocating a decoder; malformed MP4 releases URL", async ({page})=>{
  const result=await page.evaluate(async()=>{
    const made=[],revoked=[],videos=[];
    const create=URL.createObjectURL,revoke=URL.revokeObjectURL,createElement=document.createElement.bind(document);
    URL.createObjectURL=b=>{const url=create.call(URL,b);made.push(url);return url};
    URL.revokeObjectURL=u=>{revoked.push(u);revoke.call(URL,u)};
    document.createElement=(tag,...args)=>{const node=createElement(tag,...args);if(tag==="video")videos.push(node);return node};
    try{
      const oversized=new Blob(["x"],{type:"video/mp4"});
      Object.defineProperty(oversized,"size",{value:SIRENA_VIDEO_DIAGNOSTICS.maxBytes+1});
      const invalid=await diagnoseSirenaVideoBlob(new Blob(["x"],{type:"text/plain"}));
      const big=await diagnoseSirenaVideoBlob(oversized);
      const before=made.length;
      const bad=await diagnoseSirenaVideoBlob(new Blob(["not an mp4"],{type:"video/mp4"}));
      return {invalid,big,before,bad,made:made.length,revoked:revoked.length,matching:made.every(u=>revoked.includes(u)),cleared:videos.every(v=>!v.hasAttribute("src")&&!v.isConnected)};
    }finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke;document.createElement=createElement}
  });
  expect(result.invalid.reason).toBe("invalid_blob");expect(result.big.reason).toBe("size_budget");expect(result.before).toBe(0);
  expect(result.bad.status).toBe("unavailable");expect(result.bad.warnings).toEqual([]);
  expect(result.made).toBe(1);expect(result.revoked).toBe(1);expect(result.matching).toBe(true);expect(result.cleared).toBe(true);
});

test("pre-aborted and mid-seek cancellation release all media and URL handles",async({page})=>{
  const support=await page.evaluate(()=>document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"'));
  test.skip(!support,"Browser does not advertise H264 MP4 decode support");
  const result=await page.evaluate(async()=>{
    const blob=new Blob([await fetch("/tests/fixtures/video-diagnostics/motion.mp4").then(r=>r.blob())],{type:"video/mp4"});
    const made=[],revoked=[],videos=[],canvases=[];let seeks=0;
    const early=new AbortController(),mid=new AbortController();early.abort();
    const create=URL.createObjectURL,revoke=URL.revokeObjectURL,createElement=document.createElement.bind(document);
    URL.createObjectURL=b=>{const u=create.call(URL,b);made.push(u);return u};
    URL.revokeObjectURL=u=>{revoked.push(u);revoke.call(URL,u)};
    document.createElement=(tag,...args)=>{const n=createElement(tag,...args);if(tag==="video"){videos.push(n);n.addEventListener("seeking",()=>{seeks++;mid.abort();},{once:true});} if(tag==="canvas")canvases.push(n);return n};
    try{
      let pre,after;
      try{await diagnoseSirenaVideoBlob(blob,early.signal);}catch(e){pre=e.name}
      const before=made.length;
      try{await diagnoseSirenaVideoBlob(blob,mid.signal);}catch(e){after=e.name}
      return {pre,after,before,seeks,made:made.length,revoked:revoked.length,matching:made.every(u=>revoked.includes(u)),cleared:videos.every(v=>!v.hasAttribute("src")&&!v.isConnected),canvases:canvases.length,canvasCleared:canvases.every(c=>c.width===0&&c.height===0&&!c.isConnected)};
    }finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke;document.createElement=createElement}
  });
  expect(result).toMatchObject({pre:"AbortError",after:"AbortError",before:0,seeks:1,made:1,revoked:1,matching:true,cleared:true,canvases:1,canvasCleared:true});
});

test("one total timeout budget covers metadata and stalled seek and cleans every listener", async () => {
  let now=0, id=0, cleared=false, reset=false, detached=false, canvasRemoved=false;
  const timers=new Map(), callbacks=new Map(), revoked=[];
  const video={readyState:0,videoWidth:0,videoHeight:0,duration:NaN,seeking:false,currentTime:0,error:null,
    addEventListener(type,fn){if(!callbacks.has(type))callbacks.set(type,new Set());callbacks.get(type).add(fn)},
    removeEventListener(type,fn){callbacks.get(type)?.delete(fn)},
    pause(){},removeAttribute(k){if(k==="src"){delete this.src;cleared=true}},load(){reset=true},remove(){detached=true}};
  const canvas={width:1,height:1,getContext(){return {}},remove(){canvasRemoved=true}};
  const ctx=vm.createContext({Blob,DOMException,performance:{now:()=>now},document:{createElement:t=>t==="video"?video:canvas},
    URL:{createObjectURL:()=>"blob:local-test",revokeObjectURL:u=>revoked.push(u)},
    setTimeout(fn,delay){timers.set(++id,{fn,delay});return id},clearTimeout(key){timers.delete(key)}});
  vm.runInContext(fs.readFileSync(helper,"utf8"),ctx);
  const promise=ctx.diagnoseSirenaVideoBlob(new Blob(["mp4"],{type:"video/mp4"}));
  expect([...timers.values()].map(t=>t.delay)).toEqual([8000]);
  // Metadata arrived after 3.5 seconds; next seek receives only 4.5 seconds.
  now=3500;video.readyState=1;video.duration=2;video.videoWidth=192;video.videoHeight=128;
  for(const fn of callbacks.get("loadedmetadata"))fn({type:"loadedmetadata"});
  await Promise.resolve();await Promise.resolve();
  expect([...timers.values()].map(t=>t.delay)).toEqual([4500]);
  [...timers.values()][0].fn();
  const result=await promise;
  expect(result.status).toBe("unavailable");expect(result.reason).toBe("time_budget");
  expect(timers.size).toBe(0);expect([...callbacks.values()].reduce((n,items)=>n+items.size,0)).toBe(0);
  expect(revoked).toEqual(["blob:local-test"]);expect(cleared&&reset&&detached&&canvasRemoved).toBe(true);
  expect(canvas.width).toBe(0);expect(canvas.height).toBe(0);
});

test("final artifact reports sampled warnings only once and respects account cancellation",async({page})=>{
  await page.route("https://**",route=>route.abort());
  await page.goto("/");
  const support=await page.evaluate(()=>document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E"'));
  test.skip(!support,"Browser does not advertise H264 MP4 decode support");
  const result=await page.evaluate(async()=>{
    const blob=await fetch("/tests/fixtures/video-diagnostics/static.mp4").then(r=>r.blob());
    const output=document.createElement("section");document.body.append(output);
    const events=[], reads=[]; const original=sirenaLargeFileReadBlob;
    const job={final:{id:"fixture",name:"ready.mp4"},ui:{addEvent:(...args)=>events.push(args)}};
    sirenaLargeFileReadBlob=async(id,limit)=>{reads.push([id,limit]);return {blob}};
    try{
      const a=new AbortController();
      await reportSirenaFinalDiagnostics(job,output,a.signal);
      await reportSirenaFinalDiagnostics(job,output,a.signal);
      const canceled={final:{id:"next"},ui:job.ui};const b=new AbortController();
      sirenaLargeFileReadBlob=async()=>{b.abort();return {blob}};
      let abort;try{await reportSirenaFinalDiagnostics(canceled,output,b.signal)}catch(e){abort=e.name}
      return {events,reads,abort,filename:job.final.name};
    }finally{sirenaLargeFileReadBlob=original;output.remove()}
  });
  expect(result.reads).toEqual([["fixture",32*1024*1024]]);
  expect(result.events).toHaveLength(1);
  expect(result.events[0][1]).toContain("почти одинаковы");
  expect(result.events[0][2]).toBe("warning");
  expect(result.abort).toBe("AbortError");
  expect(result.filename).toBe("ready.mp4");
});
