const {test,expect}=require("@playwright/test");
function installMock(){
 const records=new Map(),listeners=new Map();let callback;
 const clone=value=>JSON.parse(JSON.stringify(value));
 const snapshot=uid=>({exists:records.has(uid),data:()=>clone(records.get(uid)||{}),metadata:{hasPendingWrites:false,fromCache:false}});
 const auth={currentUser:null,onAuthStateChanged(fn){callback=fn;queueMicrotask(()=>fn(auth.currentUser));}};
 const ref=uid=>({uid,collection:()=>({doc:()=>ref(uid)}),onSnapshot(fn){listeners.set(uid,fn);queueMicrotask(()=>fn(snapshot(uid)));return()=>listeners.delete(uid)}});
 const db={collection:()=>({doc:uid=>ref(uid)}),async runTransaction(fn){
  const pending=[],result=await fn({get:async r=>snapshot(r.uid),set:(r,v)=>pending.push([r.uid,clone(v)])});
  for(const [uid,data] of pending){if(auth.currentUser?.uid!==uid)throw Error("scope mismatch");records.set(uid,data);listeners.get(uid)?.(snapshot(uid));}return result;
 }};
 const authFactory=()=>auth,firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>100};
 window.firebase={apps:[],initializeApp(){this.apps.push({})},auth:authFactory,firestore};
 window.mockAccount={
  switch(uid){auth.currentUser=uid?{uid,email:uid+"@test.invalid"}:null;callback(auth.currentUser)},
  seed(uid,data){records.set(uid,clone(data));listeners.get(uid)?.(snapshot(uid))},
  read:uid=>clone(records.get(uid)||{})
 };
 const ids=["qwen","kimi-k31","glm53-flash","glm53-free"];
 let enabled=ids.slice(),pending=null,defer=false;
 const response=list=>new Response(JSON.stringify({providers:ids.map(id=>({id,configured:list.includes(id),experimental:id!=="qwen"}))}),{headers:{"Content-Type":"application/json"}});
 const original=fetch.bind(window);
 window.fetch=(url,...args)=>{
  if(String(url).endsWith("/providers")){
   if(defer){defer=false;return new Promise(resolve=>pending=resolve)}
   return Promise.resolve(response(enabled));
  }
  return original(url,...args);
 };
 window.mockProviders={
  set(list){enabled=list.slice()},deferNext(){defer=true},
  waiting:()=>!!pending,release(list){const fn=pending;pending=null;fn(response(list))}
 };
}
test.beforeEach(async({page})=>{
 await page.addInitScript(installMock);
 await page.addInitScript(()=>{if(!localStorage.getItem("nexus_settings"))localStorage.setItem("nexus_provider","kimi-k31")});
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.waitForFunction(()=>!!sirenaAuth&&!$("providerSelect").querySelector('[value="kimi-k31"]').disabled);
});
async function change(page,provider,effort){
 await page.evaluate(([p,e])=>{
  $("providerSelect").value=p;$("providerSelect").dispatchEvent(new Event("change"));
  $("thinkingLevel").value=e;$("thinkingLevel").dispatchEvent(new Event("change"));
 },[provider,effort]);
}
async function switchTo(page,uid){
 await page.evaluate(uid=>mockAccount.switch(uid),uid);
 if(uid)await page.waitForFunction(uid=>sirenaLocalWorkspaceUid===uid&&sirenaCloudSession?.ready&&!sirenaCloudSession.working&&typeof sirenaCloudSession.unsubscribe==="function"&&$("accountSyncStatus")?.dataset.state==="synced",uid);
 else await page.waitForFunction(()=>sirenaLocalWorkspaceUid===null&&$("accountSyncStatus")?.dataset.state==="local");
}
async function selected(page){
 return page.evaluate(()=>[getSelectedProvider(),$("thinkingLevel").value,$("settingsProvider").value]);
}
test("guest legacy model migrates only to guest; Alice/Bob preference and effort isolated on switch and relogin",async({page})=>{
 expect(await selected(page)).toEqual(["kimi-k31","medium","kimi-k31"]);
 await change(page,"kimi-k31","high");
 await switchTo(page,"alice");
 expect(await selected(page)).toEqual(["auto","medium","auto"]);
 await change(page,"qwen","low");
 expect(await page.evaluate(()=>saveCloudWorkspace())).toBe(true);
 const alice=await page.evaluate(()=>mockAccount.read("alice").settings);
 expect(alice.preferredProvider).toBe("qwen");expect(alice.thinkingLevel).toBe("low");
 await page.evaluate(()=>mockAccount.seed("bob",{settings:{preferredProvider:"glm53-flash",thinkingLevel:"high"}}));
 await switchTo(page,"bob");
 expect(await selected(page)).toEqual(["glm53-flash","high","glm53-flash"]);
 await change(page,"glm53-free","medium");
 expect(await page.evaluate(()=>saveCloudWorkspace())).toBe(true);
 await switchTo(page,null);
 expect(await selected(page)).toEqual(["kimi-k31","high","kimi-k31"]);
 await switchTo(page,"alice");
 expect(await selected(page)).toEqual(["qwen","low","qwen"]);
 await switchTo(page,"bob");
 expect(await selected(page)).toEqual(["glm53-free","medium","glm53-free"]);
});
test("unavailable preferred provider uses effective Auto and later restores without overwriting preference",async({page})=>{
 await change(page,"kimi-k31","high");
 await page.evaluate(async()=>{mockProviders.set(["qwen"]);await loadProviders()});
 expect(await selected(page)).toEqual(["auto","high","auto"]);
 expect(await page.evaluate(()=>settings.preferredProvider)).toBe("kimi-k31");
 await page.evaluate(async()=>{mockProviders.set(["qwen","kimi-k31"]);await loadProviders()});
 expect(await selected(page)).toEqual(["kimi-k31","high","kimi-k31"]);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("nexus_settings")).preferredProvider)).toBe("kimi-k31");
});
test("stale capability response cannot override newer response or active account preference",async({page})=>{
 await page.evaluate(()=>{mockProviders.deferNext();window._oldProviderLoad=loadProviders();});
 await page.waitForFunction(()=>mockProviders.waiting());
 await page.evaluate(()=>mockAccount.seed("alice",{settings:{preferredProvider:"glm53-flash",thinkingLevel:"low"}}));
 await switchTo(page,"alice");
 await page.evaluate(async()=>{mockProviders.set(["qwen","glm53-flash"]);await loadProviders()});
 expect(await selected(page)).toEqual(["glm53-flash","low","glm53-flash"]);
 await page.evaluate(async()=>{mockProviders.release(["qwen"]);await _oldProviderLoad});
 expect(await selected(page)).toEqual(["glm53-flash","low","glm53-flash"]);
 expect(await page.evaluate(()=>settings.preferredProvider)).toBe("glm53-flash");
});
test("new preference keys migrate old cloud hash baseline and incoming remote settings update selectors",async({page})=>{
 await switchTo(page,"alice");
 // Simulate schema-v2 baseline from before these two additive default settings.
 await page.evaluate(()=>{delete sirenaCloudSession.base.settings.preferredProvider;delete sirenaCloudSession.base.settings.thinkingLevel;persistSirenaSyncBaseline(sirenaCloudSession)});
 await change(page,"qwen","low");
 expect(await page.evaluate(()=>saveCloudWorkspace())).toBe(true);
 expect(await page.evaluate(()=>mockAccount.read("alice").settings.preferredProvider)).toBe("qwen");
 await page.evaluate(()=>{const data=mockAccount.read("alice");data.settings.preferredProvider="glm53-flash";data.settings.thinkingLevel="high";mockAccount.seed("alice",data)});
 await page.waitForFunction(()=>getSelectedProvider()==="glm53-flash"&&$("thinkingLevel").value==="high");
 expect(await selected(page)).toEqual(["glm53-flash","high","glm53-flash"]);
});

test("guest model/effort survive reload and legacy key is removed only after migration",async({page})=>{
 expect(await page.evaluate(()=>localStorage.getItem("nexus_provider"))).toBeNull();
 await change(page,"glm53-free","high");
 await page.reload();
 await page.waitForFunction(()=>!$("providerSelect").querySelector('[value="glm53-free"]').disabled);
 expect(await selected(page)).toEqual(["glm53-free","high","glm53-free"]);
});
test("late latest capability response after scope transition reads current preference, not former account",async({page})=>{
 await page.evaluate(()=>{mockProviders.deferNext();window._oldProviderLoad=loadProviders()});
 await page.waitForFunction(()=>mockProviders.waiting());
 await page.evaluate(()=>mockAccount.seed("alice",{settings:{preferredProvider:"glm53-flash",thinkingLevel:"low"}}));
 await switchTo(page,"alice");
 await change(page,"qwen","high");
 await page.evaluate(async()=>{mockProviders.release(["qwen"]);await _oldProviderLoad});
 expect(await selected(page)).toEqual(["qwen","high","qwen"]);
 expect(await page.evaluate(()=>settings.preferredProvider)).toBe("qwen");
 await switchTo(page,null);
 expect(await selected(page)).toEqual(["auto","medium","auto"]);
 expect(await page.evaluate(()=>settings.preferredProvider)).toBe("kimi-k31");
 await page.evaluate(async()=>{mockProviders.set(["qwen","kimi-k31"]);await loadProviders()});
 expect(await selected(page)).toEqual(["kimi-k31","medium","kimi-k31"]);
});
test("additive cloud settings merge independent model/effort edits and reject conflicting model edits",async({page})=>{
 const result=await page.evaluate(async()=>{
  const baseline=normalizeSirenaCloudSnapshot({});
  const base=await sirenaSnapshotBaseline(baseline);
  delete base.settings.preferredProvider;delete base.settings.thinkingLevel;
  const local=normalizeSirenaCloudSnapshot({settings:{preferredProvider:"qwen"}});
  const remote=normalizeSirenaCloudSnapshot({settings:{thinkingLevel:"high"}});
  const merged=(await mergeSirenaCloudSnapshots(local,remote,base)).data.settings;
  let conflict;
  try{await mergeSirenaCloudSnapshots(local,normalizeSirenaCloudSnapshot({settings:{preferredProvider:"glm53-flash"}}),base)}catch(e){conflict=e.code}
  return {provider:merged.preferredProvider,effort:merged.thinkingLevel,conflict};
 });
 expect(result).toEqual({provider:"qwen",effort:"high",conflict:"sirena/conflict"});
});
