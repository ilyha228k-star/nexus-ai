const {test,expect}=require('@playwright/test');
const files=[
 ['sirena-project/src/main.js','saved A'],
 ['sirena-project-2/src/main.js','saved B'],
 ['sirena-project/assets/Синий Кот.svg','<svg/>'],
 ['sirena-project/docs/readme.md','CONTENT_ONLY_NEEDLE'],
 ['root.txt','root saved']
];
function mockFirebase(){
 const records=new Map(),listeners=new Map();let cb;
 const clone=v=>JSON.parse(JSON.stringify(v));
 const snapshot=u=>({exists:records.has(u),data:()=>clone(records.get(u)||{}),metadata:{hasPendingWrites:false,fromCache:false}});
 const auth={currentUser:null,onAuthStateChanged(f){cb=f;queueMicrotask(()=>f(auth.currentUser));}};
 const ref=u=>({uid:u,collection:()=>({doc:()=>ref(u)}),onSnapshot(f){listeners.set(u,f);queueMicrotask(()=>f(snapshot(u)));return()=>listeners.delete(u)}});
 const db={collection:()=>({doc:u=>ref(u)}),async runTransaction(f){const pending=[];const result=await f({get:async r=>snapshot(r.uid),set:(r,v)=>pending.push([r.uid,clone(v)])});for(const [u,v] of pending){if(auth.currentUser?.uid!==u)throw Error('scope');records.set(u,v);listeners.get(u)?.(snapshot(u));}return result;}};
 const authFactory=()=>auth,firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>100};
 window.firebase={apps:[],initializeApp(){this.apps.push({})},auth:authFactory,firestore};
 window.pathFilterAuth={seed(u,v){records.set(u,clone(v));},switch(u){auth.currentUser=u?{uid:u,email:u+'@test.invalid'}:null;cb(auth.currentUser);}};
}
async function ready(page,uid=null){await page.waitForFunction(uid=>!!sirenaAuth&&!authInitPromise&&sirenaLocalWorkspaceUid===uid&&(!uid||(sirenaCloudSession?.ready&&!sirenaCloudSession.working)),uid);}
async function setup(page,width){
 await page.setViewportSize({width,height:844});await page.addInitScript(mockFirebase);await page.route('https://**',r=>r.abort());await page.goto('/');await ready(page);
 await page.evaluate(()=>settings.motion='off');
}
async function view(page,name){
 if(page.viewportSize().width<=700&&!(await page.locator('#sidebar').evaluate(el=>el.classList.contains('open'))))await page.locator('#menuBtn').click();
 await page.locator('[data-view="'+name+'"]').click();await expect(page.locator('#'+name)).toBeVisible();
}
const search=page=>page.getByRole('searchbox',{name:'Поиск по имени или пути файла'});
const count=page=>page.locator('#workspaceFileCount');
const rows=page=>page.locator('#workspaceFileList button[data-workspace-path]');
const paths=page=>rows(page).evaluateAll(nodes=>nodes.map(n=>n.dataset.workspacePath).sort());

test('320px local filename/path filter distinguishes projects, Unicode and Windows input without reading contents or changing draft',async({page})=>{
 await setup(page,320);
 await page.evaluate(files=>{for(const [path,content] of files)sirenaWorkspaceOperation({operation:'write',path,content});},files);
 await view(page,'toolsView');await expect(count(page)).toHaveText('5 файлов');
 await page.getByRole('button',{name:'sirena-project/src/main.js',exact:true}).click();
 await page.locator('#workspaceFileContent').fill('unsaved draft 🚲');
 await page.locator('#workspaceFileContent').evaluate(el=>el.setSelectionRange(2,7,'backward'));
 const original=await page.evaluate(()=>({selected:sirenaWorkspaceSelected,path:$('workspaceFilePath').value,text:$('workspaceFileContent').value,start:$('workspaceFileContent').selectionStart,end:$('workspaceFileContent').selectionEnd,direction:$('workspaceFileContent').selectionDirection,baseline:JSON.stringify(sirenaWorkspaceEditorBaseline),stored:JSON.stringify(sirenaWorkspaceFiles),saved:localStorage.getItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)),projectZip:$('workspaceDownloadProjectZip').disabled}));
 // Make accidental content scans, data writes and unrelated undo refresh visible.
 await page.evaluate(()=>{
  window.pathFilterReads=0;window.pathFilterWrites=0;window.pathFilterUndoChecks=0;
  for(const file of sirenaWorkspaceFiles){const value=file.content;Object.defineProperty(file,'content',{get(){pathFilterReads++;return value;},enumerable:true,configurable:true});}
  const native=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY))pathFilterWrites++;return native.call(this,key,value);};
  const refresh=refreshSirenaWorkspacePatchUndo;window.refreshSirenaWorkspacePatchUndo=()=>{pathFilterUndoChecks++;return refresh();};
 });
 const dialogs=[],posts=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});page.on('request',r=>{if(r.method()==='POST')posts.push(r.url());});
 await search(page).fill('MAIN.JS');await expect(count(page)).toHaveText('Показано 2 из 5 файлов');
 expect(await paths(page)).toEqual(['sirena-project-2/src/main.js','sirena-project/src/main.js']);
 await expect(page.getByRole('button',{name:'sirena-project/src/main.js',exact:true})).toHaveAttribute('aria-pressed','true');
 await search(page).fill('  SIRENA-PROJECT-2\\SRC\\MAIN.JS  ');expect(await paths(page)).toEqual(['sirena-project-2/src/main.js']);
 await expect(count(page)).toHaveText('Показано 1 из 5 файлов');
 await search(page).fill('сИНИЙ коТ');expect(await paths(page)).toEqual(['sirena-project/assets/Синий Кот.svg']);
 await search(page).fill('CONTENT_ONLY_NEEDLE');await expect(rows(page)).toHaveCount(0);await expect(page.locator('#workspaceFileList')).toContainText('Файлы по этому запросу не найдены.');
 await expect(count(page)).toHaveText('Показано 0 из 5 файлов');
 await expect(search(page)).toBeFocused();
 expect(await page.evaluate(()=>{
  const input=$('workspaceFileSearch'),r=input.getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth+1&&r.left>=-1&&r.right<=innerWidth+1&&getComputedStyle(input).fontSize==='16px';
 })).toBe(true);
 await search(page).fill('');await expect(count(page)).toHaveText('5 файлов');expect(await paths(page)).toEqual(files.map(([path])=>path).sort());
 expect(await page.evaluate(()=>[pathFilterReads,pathFilterWrites,pathFilterUndoChecks])).toEqual([0,0,0]);
 expect(dialogs).toEqual([]);expect(posts).toEqual([]);
 expect(await page.evaluate(()=>({selected:sirenaWorkspaceSelected,path:$('workspaceFilePath').value,text:$('workspaceFileContent').value,start:$('workspaceFileContent').selectionStart,end:$('workspaceFileContent').selectionEnd,direction:$('workspaceFileContent').selectionDirection,baseline:JSON.stringify(sirenaWorkspaceEditorBaseline),stored:JSON.stringify(sirenaWorkspaceFiles),saved:localStorage.getItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY)),projectZip:$('workspaceDownloadProjectZip').disabled}))).toEqual(original);
 // Only explicit navigation still invokes the existing unsaved editor guard.
 await search(page).fill('project-2');await page.getByRole('button',{name:'sirena-project-2/src/main.js',exact:true}).click();
 expect(dialogs).toEqual(['Есть несохранённые изменения. Продолжить без сохранения?']);
 await expect(page.locator('#workspaceFilePath')).toHaveValue('sirena-project/src/main.js');await expect(page.locator('#workspaceFileContent')).toHaveValue('unsaved draft 🚲');
});

test('same scoped filter survives Workshop and legacy Plugins navigation, actual account switch clears query and old paths',async({page})=>{
 await setup(page,1280);
 await page.evaluate(()=>{
  pathFilterAuth.seed('Alice',{files:[{path:'Alice-private/one.js',content:'a'},{path:'Alice-private/two.js',content:'aa'}]});
  pathFilterAuth.seed('Bob',{files:[{path:'Bob-only/other.js',content:'b'}]});pathFilterAuth.switch('Alice');
 });
 await ready(page,'Alice');await view(page,'toolsView');await expect(count(page)).toHaveText('2 файлов');
 await search(page).fill('Alice-private/one');expect(await paths(page)).toEqual(['Alice-private/one.js']);
 await view(page,'extensionsView');await page.locator('[data-extension-tab="plugins"]').click();await expect(search(page)).toBeVisible();
 await expect(search(page)).toHaveValue('Alice-private/one');expect(await paths(page)).toEqual(['Alice-private/one.js']);
 await view(page,'toolsView');await expect(search(page)).toHaveValue('Alice-private/one');
 await page.evaluate(()=>window.oldPathFilterRow=document.querySelector("#workspaceFileList button"));
 // Existing account-change event clears the field before next account renders.
 await page.evaluate(()=>pathFilterAuth.switch('Bob'));await ready(page,'Bob');
 await expect(search(page)).toHaveValue('');await expect(count(page)).toHaveText('1 файлов');
 expect(await paths(page)).toEqual(['Bob-only/other.js']);await expect(page.locator('#workspaceFileList')).not.toContainText('Alice-private');
 await page.evaluate(()=>oldPathFilterRow.click());
 expect(await page.locator('#workspaceFilePath').inputValue()).not.toContain('Alice-private');
});


test('pending auth bootstrap blocks path enumeration and recovers current query only when scope is ready',async({page})=>{
 await setup(page,1280);
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:'write',path:'guest-local/alpha.js',content:'fixture'}));
 await view(page,'toolsView');await expect(count(page)).toHaveText('1 файлов');
 await page.evaluate(()=>{
  const file=sirenaWorkspaceFiles[0],path=file.path;window.qaPendingPathReads=0;
  Object.defineProperty(file,'path',{get(){qaPendingPathReads++;return path;},enumerable:true,configurable:true});
  authInitPromise=new Promise(resolve=>window.finishPathBootstrap=()=>{authInitPromise=null;resolve(true);});
 });
 await search(page).fill('ALPHA');await expect(rows(page)).toHaveCount(0);await expect(count(page)).toHaveText('Подключается аккаунт…');
 expect(await page.evaluate(()=>qaPendingPathReads)).toBe(0);
 await page.evaluate(()=>finishPathBootstrap());await expect(count(page)).toHaveText('Показано 1 из 1 файлов');expect(await paths(page)).toEqual(['guest-local/alpha.js']);
 await page.evaluate(()=>{setAccountSyncStatus('test working','working');qaPendingPathReads=0;});
 await search(page).fill('guest-local');await expect(rows(page)).toHaveCount(0);expect(await page.evaluate(()=>qaPendingPathReads)).toBe(0);
 await page.evaluate(()=>setAccountSyncStatus('test local','local'));await expect(count(page)).toHaveText('Показано 1 из 1 файлов');
 expect(await paths(page)).toEqual(['guest-local/alpha.js']);
});
