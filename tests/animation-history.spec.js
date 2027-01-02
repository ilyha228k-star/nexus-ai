const {test,expect}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path");
const fixture=fs.readFileSync(path.join(__dirname,"fixtures/video-30s.mp4")).toString("base64");
const HISTORY_KEY="sirena_animation_results_v1";

function installFirebaseMock(){
 const records=new Map(),listeners=new Map();let callback;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const user=uid=>uid?{uid,email:uid+"@example.test"}:null;
 const auth={currentUser:user(sessionStorage.getItem("testAccountUid")),onAuthStateChanged(fn){callback=fn;queueMicrotask(()=>fn(auth.currentUser));}};
 const snap=uid=>({exists:records.has(uid),data:()=>records.has(uid)?clone(records.get(uid)):undefined,metadata:{hasPendingWrites:false,fromCache:false}});
 const ref=uid=>({uid,collection:()=>({doc:()=>ref(uid)}),onSnapshot(fn){listeners.set(uid,fn);queueMicrotask(()=>fn(snap(uid)));return()=>listeners.delete(uid);}});
 const db={collection:()=>({doc:uid=>ref(uid)}),async runTransaction(fn){
  const pending=[];const result=await fn({get:async r=>snap(r.uid),set:(r,value)=>pending.push([r.uid,clone(value)])});
  for(const [uid,value] of pending){if(auth.currentUser?.uid!==uid)throw Error("Mock scope mismatch");records.set(uid,value);listeners.get(uid)?.(snap(uid));}
  return result;
 }};
 const firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>100};
 const authFactory=()=>auth;authFactory.GoogleAuthProvider=function(){};
 window.firebase={apps:[],initializeApp(){this.apps.push({});},auth:authFactory,firestore};
 window.mockHistoryAccount=uid=>{if(uid)sessionStorage.setItem("testAccountUid",uid);else sessionStorage.removeItem("testAccountUid");auth.currentUser=user(uid);callback(auth.currentUser);};
 window.mockHistoryCloud=()=>Object.fromEntries(records);
}
async function ready(page,uid=null){
 await expect.poll(()=>page.evaluate(()=>!!sirenaAuth)).toBe(true);
 await expect.poll(()=>page.evaluate(()=>sirenaLocalWorkspaceUid)).toBe(uid);
 await expect(page.locator("#accountSyncStatus")).toHaveAttribute("data-state",uid?"synced":"local");
}
test.beforeEach(async({page})=>{
 await page.addInitScript(installFirebaseMock);
 await page.route("https://**",route=>route.abort());
 await page.goto("/");
 await ready(page);
});
async function enterAnimations(page){
 const width=page.viewportSize()?.width||1280;
 if(width<=700)await page.locator("#menuBtn").click();
 await page.locator('[data-view="animationsView"]').click();
 await expect(page.locator("#animationsView")).toBeVisible();
}
async function installRenderMock(page){
 await page.evaluate(({fixture})=>{
  settings.motion="off";
  const blob=new Blob([Uint8Array.from(atob(fixture),c=>c.charCodeAt(0))],{type:"video/mp4"});
  window.makePlan=count=>({reply:JSON.stringify({scenes:Array.from({length:count},()=>({background:"#284557",layers:[{type:"circle",r:.1,fromX:.2,toX:.8}],caption:"Shot caption"})),continuity:"palette"})});
  const original=requestSirenaChatApi;
  window.requestSirenaChatApi=request=>request.videoPlan?Promise.resolve(makePlan(request.videoSceneCount)):original(request);
  window.ensureSirenaPythonWorker=async()=>true;
  window.runSirenaVideoRender=async args=>({name:args.filename,blob,bytes:blob.size,duration:args.scenes[0].duration,frames:args.scenes[0].duration*args.fps});
  window.runSirenaFFmpegForAgent=async()=>({name:"final.mp4",blob,bytes:blob.size,operation:"concat"});
 },{fixture});
}
async function generate(page,prompt){
 await installRenderMock(page);
 await page.locator("#cfFormat").selectOption("1:1");
 await page.locator("#cfDuration").selectOption("30 секунд");
 await page.locator("#cfVoice").uncheck();await page.locator("#cfCaptions").uncheck();
 await page.locator("#cfPrompt").fill(prompt);
 await page.locator("#cfCreate").click();
 await expect(page.locator("#cfSessionOutput video")).toHaveCount(1,{timeout:30000});
 await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить",{timeout:30000});
 return page.evaluate(async()=>{const r=await sirenaLargeFileOperation({operation:"list"});return r.files.find(f=>f.name==="final.mp4")?.id;});
}
async function openRecent(page){
 await page.locator("#cfRecentSessions").click();await expect(page.locator("#cfRecentRuns")).toBeVisible();
}
async function switchTo(page,uid){await page.evaluate(uid=>mockHistoryAccount(uid),uid);await ready(page,uid);}
function persistentEntry(page){return page.locator("#cfRecentRuns .cf-saved-run");}
const capture=(page,name)=>process.env.SIRENA_HISTORY_QA_DIR?page.screenshot({path:path.join(process.env.SIRENA_HISTORY_QA_DIR,name)}):Promise.resolve();
test("completed real fixture MP4 remains in same-device history after reload and can download",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await enterAnimations(page);const id=await generate(page,"Private raw prompt 83918");
 expect(typeof id).toBe("string");
 await page.reload();await ready(page);await enterAnimations(page);await openRecent(page);
 await capture(page,"reload-history.png");
 await expect(persistentEntry(page)).toHaveCount(1);
 const stored=await page.evaluate(key=>localStorage.getItem(sirenaStorageKey(key)),HISTORY_KEY);
 expect(stored).toContain(id);expect(stored).not.toContain("Private raw prompt 83918");
 await persistentEntry(page).click();
 const download=page.locator("#cfSessionOutput .sirena-generated-artifact-download");
 await expect(download).toBeVisible();
 const url=await download.getAttribute("href");
 expect(await download.evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())))).toEqual(Array.from(Buffer.from(fixture,"base64")));
 const event=page.waitForEvent("download");await download.click();expect((await event).suggestedFilename()).toBe("final.mp4");
 await capture(page,"reopened-video.png");
 await page.locator("#cfNewSession").click();
 expect(await page.evaluate(async url=>{try{await fetch(url);return false}catch{return true}},url)).toBe(true);
 await expect(page.locator("#chat")).toBeEmpty();
 await expect(page.locator("#chatHistory")).not.toContainText("Private raw prompt");
});

test("missing local file gives honest message, never starts generation or shows another file",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await enterAnimations(page);const id=await generate(page,"Private deleted fixture");
 await page.evaluate(id=>sirenaLargeFileOperation({operation:"delete",id}),id);
 await page.reload();await ready(page);await enterAnimations(page);await openRecent(page);
 let modelRequests=0;await page.route("**/chat-stream",route=>{modelRequests++;return route.abort();});
 await persistentEntry(page).click();
 await expect(page.locator(".cf-recent-notice")).toContainText("Видео недоступно");
 await expect(page.locator(".cf-recent-notice")).toContainText("Повторный рендер не запускался");
 await expect(page.locator("#cfSessionOutput video")).toHaveCount(0);
 await expect(page.locator("#cfSessionOutput .sirena-generated-artifact-download")).toHaveCount(0);
 expect(modelRequests).toBe(0);
 await capture(page,"missing-file.png");
});

test("same-account reload restores only its own history; late reads from previous account cannot publish URLs",async({page})=>{
 await switchTo(page,"alice-history");
 await enterAnimations(page);const id=await generate(page,"Alice private prompt 01919");
 await page.reload();await ready(page,"alice-history");await enterAnimations(page);await openRecent(page);
 await expect(persistentEntry(page)).toHaveCount(1);
 await page.evaluate(()=>{
   const original=sirenaLargeFileReadBlob;
   window.sirenaLargeFileReadBlob=async (...args)=>{
     const file=await original(...args);
     return new Promise(resolve=>{window.releaseOldHistory=()=>resolve(file);});
   };
 });
 await persistentEntry(page).click();
 await page.waitForFunction(()=>!!window.releaseOldHistory);
 await switchTo(page,"bob-history");
 await expect(page.locator("#cfSessionOutput")).toBeHidden();
 expect(await page.evaluate(key=>localStorage.getItem(sirenaStorageKey(key)),HISTORY_KEY)).toBe(null);
 // Auth transition restores the selected view; open explicitly if needed.
 if(!await page.locator("#animationsView").isVisible())await enterAnimations(page);
 await openRecent(page);await expect(persistentEntry(page)).toHaveCount(0);
 // No Alice metadata or prompt is part of the Firebase mock cloud snapshot.
 expect(await page.evaluate(()=>JSON.stringify(mockHistoryCloud()))).not.toContain(id);
 expect(await page.evaluate(()=>JSON.stringify(mockHistoryCloud()))).not.toContain("Alice private prompt 01919");
 await switchTo(page,"alice-history");
 // Even switching back to the same UID cannot resurrect a read from the old epoch.
 await page.evaluate(()=>releaseOldHistory());
 await expect(page.locator("#cfSessionOutput")).toBeHidden();
 await page.reload();await ready(page,"alice-history");await enterAnimations(page);await openRecent(page);
 await expect(persistentEntry(page)).toHaveCount(1);
 await persistentEntry(page).click();
 const link=page.locator("#cfSessionOutput .sirena-generated-artifact-download");
 await expect(link).toBeVisible();const url=await link.getAttribute("href");
 await switchTo(page,"bob-history");
 expect(await page.evaluate(async url=>{try{await fetch(url);return false}catch{return true}},url)).toBe(true);
 await expect(page.locator("#cfSessionOutput")).toBeHidden();
 await expect(page.locator("#cfSessionOutput video")).toHaveCount(0);
});

test("retains five completed records, never deletes actual files, and rejects corrupt/cross-scope metadata",async({page})=>{
 await enterAnimations(page);
 await page.evaluate(({fixture})=>{
   settings.motion="off";
   const blob=new Blob([Uint8Array.from(atob(fixture),c=>c.charCodeAt(0))],{type:"video/mp4"});
   window.historySavedIds=[];
   // The reload test uses the real validated video-job path; this bound test
   // uses a local fixture bridge but still saves all six actual IDB files.
   window.createSirenaVideoJob=(options,output,status,signal)=>{
     const job={completionMessage:"Тестовый результат",async run(){
       const saved=await sirenaLargeFileSave(new File([blob],"fixture-"+historySavedIds.length+".mp4",{type:"video/mp4"}),signal);
       historySavedIds.push(saved.id);
       const card=document.createElement("article");card.className="sirena-generated-artifact";
       const heading=document.createElement("strong");heading.className="sirena-generated-artifact-title";heading.textContent="Видеочерновик";
       const video=document.createElement("video");video.className="sirena-generated-artifact-video";video.src=URL.createObjectURL(blob);
       const link=document.createElement("a");link.href=video.src;link.download=saved.name;card.append(heading,video,link);output.append(card);
       job.final={id:saved.id,audio:false};
     }};
     return job;
   };
 },{fixture});
 for(let i=0;i<6;i++){
   await page.locator("#cfPrompt").fill("Raw private "+i);
   await page.locator("#cfCreate").click();
   await expect(page.locator("#cfStatus")).toHaveText("Тестовый результат");
 }
 const info=await page.evaluate(async key=>{
   const files=(await sirenaLargeFileOperation({operation:"list"})).files;
   return {ids:historySavedIds,files:files.map(f=>f.id),meta:JSON.parse(localStorage.getItem(sirenaStorageKey(key)))};
 },HISTORY_KEY);
 expect(info.meta).toHaveLength(5);
 expect(info.meta.map(r=>r.fileId)).toEqual(info.ids.slice(1).reverse());
 expect(info.files).toEqual(expect.arrayContaining(info.ids));
 expect(JSON.stringify(info.meta)).not.toContain("Raw private");
 expect(info.meta.every(r=>Object.keys(r).sort().join(",")==="audio,createdAt,fileId,label,style")).toBe(true);
 await page.reload();await ready(page);await enterAnimations(page);await openRecent(page);
 await expect(persistentEntry(page)).toHaveCount(5);
 // A malformed storage item cannot inject executable UI; a fake file may
 // appear only as a generic result and must fail the IDB read honestly.
 await page.evaluate(key=>{localStorage.setItem(sirenaStorageKey(key),JSON.stringify([{fileId:"<script>",createdAt:Date.now(),style:"bad",label:"<script>"},{fileId:"missing-id",createdAt:Date.now(),style:"<script>",label:"<script>"}]));},HISTORY_KEY);
 await page.locator("#cfRecentSessions").click();await openRecent(page);
 await expect(persistentEntry(page)).toHaveCount(1);
 await expect(persistentEntry(page)).toContainText("Сохранённый результат");
 await expect(persistentEntry(page)).not.toContainText("<script>");
});

test("leaving Animations cancels an in-flight saved-file open without affecting main chat",async({page})=>{
 await enterAnimations(page);await generate(page,"Private navigation fixture");
 await page.reload();await ready(page);await enterAnimations(page);await openRecent(page);
 await expect(persistentEntry(page)).toHaveCount(1);
 await page.evaluate(()=>{
  const original=sirenaLargeFileReadBlob;
  window.sirenaLargeFileReadBlob=async(...args)=>{
   const file=await original(...args);
   return new Promise(resolve=>{window.releaseNavHistory=()=>{window.sirenaLargeFileReadBlob=original;resolve(file);};});
  };
 });
 await persistentEntry(page).click();await page.waitForFunction(()=>!!window.releaseNavHistory);
 await page.locator('[data-view="chatView"]').click();
 await page.locator("#prompt").fill("Ordinary private draft");
 await page.evaluate(()=>releaseNavHistory());
 await expect(page.locator("#chat")).toBeEmpty();
 await expect(page.locator("#prompt")).toHaveValue("Ordinary private draft");
 await enterAnimations(page);
 await expect(page.locator("#cfRecentRuns")).toBeHidden();
 await expect(page.locator("#cfSessionOutput")).toBeHidden();
 await openRecent(page);await persistentEntry(page).click();
 await expect(page.locator("#cfSessionOutput video")).toHaveCount(1);
});
