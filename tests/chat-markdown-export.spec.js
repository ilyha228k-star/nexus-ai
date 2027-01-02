const {test,expect}=require('@playwright/test');
const fs=require('node:fs');

function mockFirebase(){
 const records=new Map(),listeners=new Map();let cb;
 const clone=v=>JSON.parse(JSON.stringify(v));
 const snapshot=u=>({exists:records.has(u),data:()=>clone(records.get(u)||{}),metadata:{hasPendingWrites:false,fromCache:false}});
 const auth={currentUser:null,onAuthStateChanged(f){cb=f;queueMicrotask(()=>f(auth.currentUser));}};
 const ref=u=>({uid:u,collection:()=>({doc:()=>ref(u)}),onSnapshot(f){listeners.set(u,f);queueMicrotask(()=>f(snapshot(u)));return()=>listeners.delete(u)}});
 const db={collection:()=>({doc:u=>ref(u)}),async runTransaction(f){const pending=[];const result=await f({get:async r=>snapshot(r.uid),set:(r,v)=>pending.push([r.uid,clone(v)])});for(const [u,v] of pending){if(auth.currentUser?.uid!==u)throw Error('scope');records.set(u,v);listeners.get(u)?.(snapshot(u));}return result;}};
 const authFactory=()=>auth,firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>100};
 window.firebase={apps:[],initializeApp(){this.apps.push({})},auth:authFactory,firestore};
 window.exportAuth={seed(u,v){records.set(u,clone(v));},switch(u,notify=true){auth.currentUser=u?{uid:u,email:u+'@test.invalid'}:null;if(notify)cb(auth.currentUser);},notify(){cb(auth.currentUser);}};
}
async function ready(page,uid=null){
 await page.waitForFunction(uid=>!!sirenaAuth&&!authInitPromise&&sirenaLocalWorkspaceUid===uid&&(!uid||(sirenaCloudSession?.ready&&!sirenaCloudSession.working)),uid);
}
async function setup(page,width=1280){
 await page.setViewportSize({width,height:844});
 await page.addInitScript(mockFirebase);
 await page.route('https://**',r=>r.abort());
 await page.goto('/');await ready(page);
 await page.evaluate(()=>{
  settings.motion='off';window.exportUrls=[];window.revokedExportUrls=[];window.exportTimers=[];
  const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL),timeout=window.setTimeout;
  URL.createObjectURL=blob=>{const url=create(blob);if(blob.type.startsWith('text/markdown'))exportUrls.push(url);return url;};
  URL.revokeObjectURL=url=>{if(exportUrls.includes(url))revokedExportUrls.push(url);revoke(url);};
  window.setTimeout=(fn,delay,...args)=>delay===30000&&exportUrls.length&&typeof fn==='function'?(exportTimers.push(()=>fn(...args)),-1):timeout(fn,delay,...args);
 });
}
const chat=(id,messages)=>({id,title:id,messages,updatedAt:100,multiAi:false});
async function menu(page){if(page.viewportSize().width<=700&&!(await page.locator('#sidebar').evaluate(el=>el.classList.contains('open'))))await page.locator('#menuBtn').click();}
async function download(page){await menu(page);const event=page.waitForEvent('download');await page.getByRole('button',{name:'Скачать чат (.md)'}).click();const file=await event;expect(file.suggestedFilename()).toMatch(/^sirena-chat-\d{4}-\d{2}-\d{2}T[\d-]+Z\.md$/);return fs.readFileSync(await file.path(),'utf8');}

test('320px menu downloads exact visible Markdown/Unicode, incomplete fences, no metadata/private paths or other chats; URL is revoked',async({page})=>{
 await setup(page,320);
 const user='Привет 🚲\n\n```js\nconst literal = "\\n";\n```';
 const partial='Начало ответа\n```python\nprint("тест")';
 const legacy='[SIRENA ANIMATIONS — CONTENT FLOW]\nИДЕЯ ПОЛЬЗОВАТЕЛЯ (СОХРАНИ СМЫСЛ И ДЕТАЛИ): Сова летит\nВИЗУАЛЬНЫЙ СТИЛЬ: HIDDEN_LEGACY_BRIEF';
 await page.evaluate(({a,b})=>{chats=[a,b];openChat(a.id);},{a:chat('A',[
  {role:'user',text:user,attachments:[{name:'PRIVATE_WORKSHOP_PATH/main.js',localId:'PRIVATE_FILE_ID',data:'PRIVATE_RAW_BYTES'}]},
  {role:'assistant',text:partial,incomplete:true,provider:'PRIVATE_PROVIDER',agents:[{text:'PRIVATE_AGENT_REASONING'}],tool_calls:[{result:'PRIVATE_TOOL_SECRET'}]},
  {role:'user',text:'Вложения: PRIVATE_ATTACHMENT_PATH.txt',attachments:[{name:'PRIVATE_ATTACHMENT_PATH.txt'}]},
  {role:'user',text:legacy},
  {role:'assistant',text:'Последний ответ 🐈',system:'PRIVATE_SYSTEM',reasoning:'PRIVATE_REASONING'},
  {role:'system',text:'PRIVATE_SYSTEM_ROW'}
 ]),b:chat('B',[{role:'user',text:'PRIVATE_OTHER_CHAT'}])});
 await page.locator('#prompt').fill('PRIVATE_UNSENT_DRAFT');
 await menu(page);
 const btn=page.getByRole('button',{name:'Скачать чат (.md)'});await expect(btn).toBeVisible();
 // Wait for the existing mobile drawer slide, not just CSS visibility.
 await expect.poll(async()=>{const r=await btn.boundingBox();return !!r&&r.x>=0&&r.x+r.width<=320&&r.height>=44;}).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 const posts=[];page.on('request',r=>{if(r.method()==='POST')posts.push(r.url());});
 const markdown=await download(page);
 expect(markdown).toContain('## Пользователь\n\nВложения: 1 (файлы не включены)\n\n'+user+'\n\n## SIRENA (ответ не завершён)\n\n'+partial+'\n```\n\n## Пользователь');
 expect(markdown).toContain('## Пользователь\n\nВложения: 1 (файлы не включены)\n\n## Пользователь\n\nСова летит\n\n## SIRENA\n\nПоследний ответ 🐈');
 expect(markdown).not.toMatch(/PRIVATE_|HIDDEN_LEGACY_BRIEF|\[SIRENA ANIMATIONS/);
 expect((markdown.match(/^## Пользователь$/gm)||[]).length).toBe(3);
 expect(posts).toEqual([]);expect(await page.locator('#prompt').inputValue()).toBe('PRIVATE_UNSENT_DRAFT');
 expect(await page.evaluate(()=>exportUrls.length)).toBe(1);
 expect(await page.evaluate(async()=>{const u=exportUrls[0];if(!(await fetch(u)).ok)return false;exportTimers.forEach(fn=>fn());try{await fetch(u);return false;}catch{return revokedExportUrls.includes(u);}})).toBe(true);
 // No export action in a tool/other view, no header clutter.
 await menu(page);await page.locator('[data-view="toolsView"]').click();await menu(page);await expect(btn).toBeHidden();
});

test('real mocked account switch/mismatch refuses stale export, revokes old URL and downloads only current account',async({page})=>{
 await setup(page);
 await page.evaluate(({a,b})=>{exportAuth.seed('Alice',{chats:[a]});exportAuth.seed('Bob',{chats:[b]});exportAuth.switch('Alice');},{a:chat('A',[{role:'user',text:'ALICE_ONLY'}]),b:chat('B',[{role:'user',text:'BOB_ONLY'}])});
 await ready(page,'Alice');await expect(page.locator('#chat')).toContainText('ALICE_ONLY');
 expect(await download(page)).toContain('ALICE_ONLY');
 await page.evaluate(()=>exportAuth.switch('Bob',false));
 const dialogs=[];page.once('dialog',async d=>{dialogs.push(d.message());await d.accept();});
 await page.getByRole('button',{name:'Скачать чат (.md)'}).click();
 expect(dialogs[0]).toContain('обновления аккаунта');expect(await page.evaluate(()=>exportUrls.length)).toBe(1);
 await page.evaluate(()=>exportAuth.notify());await ready(page,'Bob');await expect(page.locator('#chat')).toContainText('BOB_ONLY');
 expect(await page.evaluate(async()=>{try{await fetch(exportUrls[0]);return false}catch{return revokedExportUrls.includes(exportUrls[0])}})).toBe(true);
 const bob=await download(page);expect(bob).toContain('BOB_ONLY');expect(bob).not.toContain('ALICE_ONLY');
 await page.evaluate(()=>exportAuth.switch(null));await ready(page);await expect(page.getByRole('button',{name:'Скачать чат (.md)'})).toBeHidden();
});

test('storage quota failure keeps export available, but an active request must finish or stop first',async({page})=>{
 await setup(page);
 await page.evaluate(()=>{
  const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='nexus_chats')throw new DOMException('test quota','QuotaExceededError');return original.call(this,key,value)};
  addMessage('user','Keep in-memory');addMessage('assistant','Reply remains local');
 });
 await expect(page.getByRole('status').filter({hasText:'Не удалось сохранить'})).toContainText('Скачать .md');
 const btn=page.getByRole('button',{name:'Скачать чат (.md)'});await expect(btn).toBeEnabled();
 const markdown=await download(page);expect(markdown).toContain('Keep in-memory');expect(markdown).toContain('Reply remains local');
 await page.evaluate(()=>{window.requestSirenaChatApi=({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));});
 await page.locator('#prompt').fill('Active turn');await page.locator('#sendBtn').click();await expect(btn).toBeDisabled();
 await page.locator('#sendBtn').click();await expect(btn).toBeEnabled();
 expect(await download(page)).toContain('Active turn');
});
