const {test,expect}=require("@playwright/test");
test.beforeEach(async({page})=>{
  await page.route("https://**",route=>route.abort());
  await page.route("**/ffmpeg-lifecycle-qa",route=>route.fulfill({contentType:"text/html",body:"<!doctype html><meta charset=utf-8><title>FFmpeg lifecycle QA</title>"}));
  await page.goto("/ffmpeg-lifecycle-qa");
  await page.addScriptTag({url:"/js/sirena-ffmpeg-engine.js"});
});

async function installMock(page,mode){
  await page.evaluate(mode=>{
    window.ffmpegQA={imports:0,workers:0,terminated:0,fetches:[],created:[],revoked:[],mode};
    const q=window.ffmpegQA;
    // This mocks only the pinned download/worker boundary, not the loader.
    loadSirenaFFmpegModule=()=>{
      q.imports++;
      if(q.mode==="importFail")return Promise.reject(new TypeError("network"));
      if(q.mode==="importPending")return new Promise(resolve=>{q.resolveImport=resolve;});
      return Promise.resolve({FFmpeg:class{
        constructor(){q.workers++;}
        load(){
          if(q.mode==="workerFail")return Promise.reject(new Error("worker init"));
          if(q.mode==="workerPending")return new Promise(resolve=>q.resolveWorker=resolve);
          return Promise.resolve(true);
        }
        on(){}
        terminate(){q.terminated++;}
      }});
    };
    const original=window.fetch;
    window.fetch=(url,options)=>{
      if(!String(url).includes("@ffmpeg/core@0.12.10"))return original(url,options);
      q.fetches.push({url:String(url),redirect:options.redirect});
      if(q.mode==="forbidden"&&q.fetches.length===2)return Promise.resolve(new Response(null,{status:403}));
      if(q.mode==="fetchPending"&&q.fetches.length===2)return new Promise(resolve=>q.resolveFetch=resolve);
      return Promise.resolve(new Response(new Uint8Array([1,2,3])));
    };
    URL.createObjectURL=()=>{const url="blob:qa:"+q.created.length;q.created.push(url);return url;};
    URL.revokeObjectURL=url=>q.revoked.push(url);
  },mode);
}

test("successful startup revokes both component Blob URLs and reuses one initialized worker",async({page})=>{
  await installMock(page,"success");
  const r=await page.evaluate(async()=>{
    const a=await ensureSirenaFFmpeg(),b=await ensureSirenaFFmpeg();
    return {...ffmpegQA,same:a===b};
  });
  expect(r).toMatchObject({same:true,workers:1,imports:1,terminated:0,created:["blob:qa:0","blob:qa:1"],revoked:["blob:qa:0","blob:qa:1"]});
  expect(r.fetches).toHaveLength(2);
});

test("HTTP 403 never retries or switches CDN; partial Blob is revoked, later explicit request works",async({page})=>{
  await installMock(page,"forbidden");
  const r=await page.evaluate(async()=>{
    const error=await ensureSirenaFFmpeg().catch(e=>e.message);
    const first={error,reset:sirenaFFmpeg===null&&sirenaFFmpegInit===null,workers:ffmpegQA.workers,fetches:ffmpegQA.fetches.slice(),revoked:ffmpegQA.revoked.slice()};
    ffmpegQA.mode="success";await ensureSirenaFFmpeg();
    return {first,workers:ffmpegQA.workers,revoked:ffmpegQA.revoked};
  });
  expect(r.first).toMatchObject({error:expect.stringContaining("HTTP 403"),reset:true,workers:0,revoked:["blob:qa:0"]});
  expect(r.first.fetches).toHaveLength(2);
  expect(r.first.fetches.every(x=>x.url.startsWith("https://cdn.jsdelivr.net/")&&x.redirect==="error")).toBe(true);
  expect(r.workers).toBe(1);
  expect(r.revoked).toHaveLength(3);
});

test("worker startup failure terminates and revokes exactly once, does not start a hidden retry",async({page})=>{
  await installMock(page,"workerFail");
  const r=await page.evaluate(async()=>{
    await ensureSirenaFFmpeg().catch(()=>{});
    return {...ffmpegQA,reset:sirenaFFmpegInit===null&&sirenaFFmpeg===null};
  });
  expect(r).toMatchObject({reset:true,workers:1,terminated:1,imports:1,revoked:["blob:qa:0","blob:qa:1"]});
});

test("Stop during module import resolves immediately and never creates a late worker",async({page})=>{
  await installMock(page,"importPending");
  const r=await page.evaluate(async()=>{
    const c=new AbortController(),pending=ensureSirenaFFmpeg(null,c.signal).catch(e=>e.name);
    c.abort();const reason=await pending;
    ffmpegQA.resolveImport({FFmpeg:class{constructor(){ffmpegQA.workers++;}}});
    await new Promise(resolve=>setTimeout(resolve,0));
    return {reason,workers:ffmpegQA.workers,fetches:ffmpegQA.fetches,reset:sirenaFFmpegInit===null&&sirenaFFmpeg===null};
  });
  expect(r).toEqual({reason:"AbortError",workers:0,fetches:[],reset:true});
});

test("Stop during core download revokes partial Blob even when late download resolves",async({page})=>{
  await installMock(page,"fetchPending");
  const r=await page.evaluate(async()=>{
    const c=new AbortController(),pending=ensureSirenaFFmpeg(null,c.signal).catch(e=>e.name);
    while(!ffmpegQA.resolveFetch)await new Promise(resolve=>setTimeout(resolve,0));
    c.abort();const reason=await pending;
    ffmpegQA.resolveFetch(new Response(new Uint8Array([1])));
    await new Promise(resolve=>setTimeout(resolve,0));
    return {reason,workers:ffmpegQA.workers,created:ffmpegQA.created,revoked:ffmpegQA.revoked,reset:sirenaFFmpegInit===null};
  });
  expect(r).toEqual({reason:"AbortError",workers:0,created:["blob:qa:0"],revoked:["blob:qa:0"],reset:true});
});

test("Stop during WASM instantiation kills worker and releases blobs; fresh retry is isolated",async({page})=>{
  await installMock(page,"workerPending");
  const r=await page.evaluate(async()=>{
    const c=new AbortController(),pending=ensureSirenaFFmpeg(null,c.signal).catch(e=>e.name);
    while(!ffmpegQA.resolveWorker)await new Promise(resolve=>setTimeout(resolve,0));
    c.abort();const reason=await pending;
    const first={reason,terminated:ffmpegQA.terminated,revoked:ffmpegQA.revoked.slice(),reset:sirenaFFmpegInit===null&&sirenaFFmpeg===null};
    ffmpegQA.resolveWorker(true);
    ffmpegQA.mode="success";const engine=await ensureSirenaFFmpeg();
    return {first,workers:ffmpegQA.workers,revoked:ffmpegQA.revoked,active:sirenaFFmpeg===engine};
  });
  expect(r.first).toEqual({reason:"AbortError",terminated:1,revoked:["blob:qa:0","blob:qa:1"],reset:true});
  expect(r).toMatchObject({workers:2,active:true,revoked:["blob:qa:0","blob:qa:1","blob:qa:2","blob:qa:3"]});
});

test("dynamic import error says reload, no second download or first engine",async({page})=>{
  await installMock(page,"importFail");
  const r=await page.evaluate(async()=>{
    const error=await ensureSirenaFFmpeg().catch(e=>e.message);
    return {error,imports:ffmpegQA.imports,workers:ffmpegQA.workers,fetches:ffmpegQA.fetches,reset:sirenaFFmpegInit===null};
  });
  expect(r).toMatchObject({error:expect.stringContaining("обновите страницу"),imports:1,workers:0,fetches:[],reset:true});
});

test("hung worker times out and releases resources without claiming an encode failure",async({page})=>{
  await installMock(page,"workerPending");
  const r=await page.evaluate(async()=>{
    const original=setTimeout;
    window.setTimeout=(fn,ms,...args)=>original(fn,ms===120000?40:ms,...args);
    try{
      const error=await ensureSirenaFFmpeg().catch(e=>e.message);
      return {error,terminated:ffmpegQA.terminated,revoked:ffmpegQA.revoked,reset:sirenaFFmpegInit===null};
    }finally{window.setTimeout=original;}
  });
  expect(r).toMatchObject({error:expect.stringContaining("слишком много времени"),terminated:1,revoked:["blob:qa:0","blob:qa:1"],reset:true});
});
