const {test,expect}=require('@playwright/test');

function mockFirebase(){
 const records=new Map(),listeners=new Map();let cb;
 const clone=v=>JSON.parse(JSON.stringify(v));
 const snapshot=u=>({exists:records.has(u),data:()=>clone(records.get(u)||{}),metadata:{hasPendingWrites:false,fromCache:false}});
 const auth={currentUser:null,onAuthStateChanged(f){cb=f;queueMicrotask(()=>f(auth.currentUser));}};
 const ref=u=>({uid:u,collection:()=>({doc:()=>ref(u)}),onSnapshot(f){listeners.set(u,f);queueMicrotask(()=>f(snapshot(u)));return()=>listeners.delete(u)}});
 const db={collection:()=>({doc:u=>ref(u)}),async runTransaction(f){const pending=[];const result=await f({get:async r=>snapshot(r.uid),set:(r,v)=>pending.push([r.uid,clone(v)])});for(const [u,v] of pending){if(auth.currentUser?.uid!==u)throw Error('scope');records.set(u,v);listeners.get(u)?.(snapshot(u));}return result;}};
 const authFactory=()=>auth,firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>100};
 window.firebase={apps:[],initializeApp(){this.apps.push({})},auth:authFactory,firestore};
 window.summaryAuth={switch(u){auth.currentUser=u?{uid:u,email:u+'@test.invalid'}:null;cb(auth.currentUser);}};
}
async function ready(page,uid=null){await page.waitForFunction(uid=>!!sirenaAuth&&!authInitPromise&&sirenaLocalWorkspaceUid===uid&&(!uid||(sirenaCloudSession?.ready&&!sirenaCloudSession.working)),uid);}
async function setup(page,width){
 await page.setViewportSize({width,height:844});await page.addInitScript(mockFirebase);
 await page.route('https://**',r=>r.abort());await page.goto('/');await ready(page);
 await page.waitForFunction(()=>!!$('sirenaLargeSummary').textContent.includes('Локальные файлы: 0'));
 await page.evaluate(()=>{
  settings.motion='off';window.listRenders=0;const original=renderSirenaLargeFiles;
  window.renderSirenaLargeFiles=async(...args)=>{listRenders++;return original(...args);};
 });
}
async function goto(page,view){
 if(page.viewportSize().width<=700&&!(await page.locator('#sidebar').evaluate(el=>el.classList.contains('open'))))await page.locator('#menuBtn').click();
 await page.locator('[data-view="'+view+'"]').click();await expect(page.locator('#'+view)).toBeVisible();
}
async function save(page,name,size,type){return page.evaluate(async({name,size,type})=>sirenaLargeFileSave(new File([new Uint8Array(size).fill(37)],name,{type})),{name,size,type});}
function row(page,name){return page.locator('#sirenaLargeFiles > div').filter({hasText:name});}
const summary=page=>page.locator('#sirenaLargeSummary');

test('320px Workshop refreshes stale direct results once, totals payload bytes and deletes only selected file after confirmation',async({page})=>{
 await setup(page,320);
 // Save the same way the animation media bridge and upload code store local
 // files, without forcing a list redraw. Synthetic bytes only, no model call.
 const outputA=await save(page,'result-a.mp4',1024,'video/mp4');
 const outputB=await save(page,'result-b.mp4',2048,'video/mp4');
 const original=await save(page,'uploaded-original.png',4096,'image/png');
 expect(await page.evaluate(()=>listRenders)).toBe(0);
 await goto(page,'toolsView');
 await expect(summary(page)).toHaveText('Локальные файлы: 3 · 7.0 КБ (сумма размеров файлов, не свободное место на диске).');
 expect(await page.evaluate(()=>listRenders)).toBe(1);
 await expect(row(page,'result-a.mp4')).toContainText('1.0 КБ');await expect(row(page,'uploaded-original.png')).toContainText('4.0 КБ');
 await row(page,'result-a.mp4').scrollIntoViewIfNeeded();
 expect(await page.evaluate(()=>{
  const list=$('sirenaLargeFiles').getBoundingClientRect();const nodes=[...$('sirenaLargeFiles').querySelectorAll('div,button,span')];
  return document.documentElement.scrollWidth<=innerWidth+1&&list.left>=-1&&list.right<=innerWidth+1&&nodes.every(n=>{const r=n.getBoundingClientRect();return r.left>=list.left-1&&r.right<=list.right+1;});
 })).toBe(true);
 const dialogs=[];page.once('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
 await row(page,'result-a.mp4').getByRole('button',{name:'Удалить'}).click();
 expect(dialogs).toEqual(['Удалить локальный файл result-a.mp4?']);
 await expect(summary(page)).toContainText('3 · 7.0 КБ');
 page.once('dialog',d=>d.accept());await row(page,'result-a.mp4').getByRole('button',{name:'Удалить'}).click();
 await expect(summary(page)).toHaveText('Локальные файлы: 2 · 6.0 КБ (сумма размеров файлов, не свободное место на диске).');
 await expect(row(page,'result-a.mp4')).toHaveCount(0);
 expect(await page.evaluate(async ids=>{
  const list=(await sirenaLargeFileOperation({operation:'list'})).files;
  const uploaded=await sirenaLargeFileReadBlob(ids.original);
  return {ids:list.map(f=>f.id).sort(),uploadBytes:uploaded.blob.size,first:new Uint8Array(await uploaded.blob.arrayBuffer())[0]};
 },{original:original.id})).toEqual({ids:[outputB.id,original.id].sort(),uploadBytes:4096,first:37});
 expect(await page.evaluate(()=>listRenders)).toBe(2);
 // Re-selecting the identical view does not issue another list read.
 await goto(page,'toolsView');expect(await page.evaluate(()=>listRenders)).toBe(2);
 // The legacy plugins host shows the same panel and updates it on entry.
 await save(page,'new-generated.mp4',512,'video/mp4');
 await goto(page,'extensionsView');expect(await page.evaluate(()=>listRenders)).toBe(2); // Skills tab is not a file panel.
 await page.locator('[data-extension-tab="plugins"]').click();await expect(summary(page)).toContainText('3 · 6.5 КБ');
 await expect(row(page,'new-generated.mp4')).toBeVisible();expect(await page.evaluate(()=>listRenders)).toBe(3);
 await page.locator('[data-extension-tab="plugins"]').click();expect(await page.evaluate(()=>listRenders)).toBe(3);
});

test('real mocked accounts: stale delayed read cannot restore old list/total; failed metadata read clears total',async({page})=>{
 await setup(page,1280);
 await page.evaluate(()=>summaryAuth.switch('Alice'));await ready(page,'Alice');
 await save(page,'alice-private.mp4',1024,'video/mp4');await goto(page,'toolsView');
 await expect(summary(page)).toContainText('1 · 1.0 КБ');await expect(row(page,'alice-private.mp4')).toBeVisible();
 // Hold exactly one old-namespace open to simulate a delayed IndexedDB read.
 await page.evaluate(()=>{
  const native=sirenaLargeDb;const aScope=sirenaWorkspaceStorageKey(SIRENA_LARGE_DB);window.nativeSummaryDb=native;window.holdSummaryOnce=true;
  window.sirenaLargeDb=async scope=>{const db=await native(scope);if(scope===aScope&&holdSummaryOnce){holdSummaryOnce=false;return new Promise(resolve=>window.releaseAliceSummary=()=>resolve(db));}return db;};
 });
 await goto(page,'chatView');await goto(page,'toolsView');await page.waitForFunction(()=>typeof releaseAliceSummary==='function');
 await expect(summary(page)).toBeEmpty();
 await page.evaluate(()=>summaryAuth.switch('Bob'));await ready(page,'Bob');
 await expect(summary(page)).toContainText('0 · 0 Б');
 await save(page,'bob-only.mp4',2048,'video/mp4');await goto(page,'chatView');await goto(page,'toolsView');
 await expect(summary(page)).toContainText('1 · 2.0 КБ');await expect(row(page,'bob-only.mp4')).toBeVisible();
 await page.evaluate(()=>releaseAliceSummary());
 // Await a later actual metadata render to give the delayed old transaction a chance to complete.
 await page.evaluate(async()=>{await new Promise(resolve=>setTimeout(resolve,50));});
 await expect(summary(page)).toContainText('1 · 2.0 КБ');await expect(row(page,'alice-private.mp4')).toHaveCount(0);
 await page.evaluate(async()=>{window.sirenaLargeDb=async()=>{throw Error('mock storage failure')};await renderSirenaLargeFiles();});
 await expect(summary(page)).toBeEmpty();await expect(page.locator('#sirenaLargeFiles')).toContainText('Локальное хранилище недоступно');
 await page.evaluate(async()=>{window.sirenaLargeDb=nativeSummaryDb;await renderSirenaLargeFiles();});
 await expect(summary(page)).toContainText('1 · 2.0 КБ');
 await page.evaluate(()=>summaryAuth.switch(null));await ready(page);await expect(summary(page)).toContainText('0 · 0 Б');
 await expect(row(page,'bob-only.mp4')).toHaveCount(0);
});


test('pending auth bootstrap and guest working status block metadata reads before they start',async({page})=>{
 await setup(page,1280);await save(page,'guest-before-auth.mp4',1024,'video/mp4');await goto(page,'toolsView');
 await expect(summary(page)).toContainText('1 · 1.0 КБ');
 await page.evaluate(()=>{
  const native=sirenaLargeDb;window.qaSummaryDbReads=0;window.sirenaLargeDb=async scope=>{qaSummaryDbReads++;return native(scope);};
  authInitPromise=new Promise(resolve=>window.finishSummaryBootstrap=()=>{authInitPromise=null;resolve(true);});
  void renderSirenaLargeFiles();
 });
 await expect(summary(page)).toBeEmpty();await expect(page.locator('#sirenaLargeFiles')).toContainText('Подключается аккаунт');
 expect(await page.evaluate(()=>qaSummaryDbReads)).toBe(0);
 await page.evaluate(()=>finishSummaryBootstrap());await expect(summary(page)).toContainText('1 · 1.0 КБ');
 expect(await page.evaluate(()=>qaSummaryDbReads)).toBe(1);
 await page.evaluate(async()=>{setAccountSyncStatus('mock working','working');await renderSirenaLargeFiles();});
 await expect(summary(page)).toBeEmpty();expect(await page.evaluate(()=>qaSummaryDbReads)).toBe(1);
 await page.evaluate(()=>setAccountSyncStatus('mock local','local'));await goto(page,'chatView');await goto(page,'toolsView');
 await expect(summary(page)).toContainText('1 · 1.0 КБ');expect(await page.evaluate(()=>qaSummaryDbReads)).toBe(2);
});
