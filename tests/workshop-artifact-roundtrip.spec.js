const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');
const fixture=[
 ['html','site/index.html','<link rel="stylesheet" href="styles/main.css"><h1 id="result">Start</h1><img id="icon" src="assets/иконка.svg"><script src="js/main.js"></script><script src="../../secret.js"></script><script src="https://cdn.jsdelivr.net/npm/test.js"></script>'],
 ['css','site/styles/main.css','h1{color:rgb(1,2,3);background-image:url("../assets/%D0%B8%D0%BA%D0%BE%D0%BD%D0%BA%D0%B0.svg")}'],
 ['js','site/js/main.js','document.querySelector("#result").textContent="Works";document.body.dataset.count=String(Number(document.body.dataset.count||0)+1);try{parent.document.body.dataset.compromised="yes"}catch(e){}'],
 ['js','site/decoy.js','document.querySelector("#result").textContent="Wrong";'],
 ['svg','site/assets/иконка.svg','<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="red"/></svg>'],
 ['base64','site/assets/data.bin','AP8Dag==']
];
const reply=fixture.map(([lang,name,source])=>'```'+lang+' '+name+'\n'+source+'\n```').join('\n');
async function openWorkshop(page){await page.locator('[data-view="toolsView"]').click();await expect(page.locator('#workspaceFilePath')).toBeVisible()}
async function previewCheck(page,frame){
 await expect(frame.locator('#result')).toHaveText('Works');
 await expect(frame.locator('body')).toHaveAttribute('data-count','1');
 expect(await frame.locator('#result').evaluate(e=>getComputedStyle(e).color)).toBe('rgb(1, 2, 3)');
 expect(await frame.locator('#result').evaluate(e=>getComputedStyle(e).backgroundImage)).toContain('data:image/svg+xml;base64,');
 await expect.poll(()=>frame.locator('#icon').evaluate(e=>e.naturalWidth)).toBe(12);
 expect(await page.locator('body').getAttribute('data-compromised')).toBeNull();
}
test.beforeEach(async({page})=>{await page.route('https://**',r=>r.abort());await page.goto('/');});
test('actual chat mocked provider artifact previews only its own relative project, imports, edits, exports ZIP and reopens in fresh account storage',async({page,browser})=>{
 test.setTimeout(120000); // two complete browser contexts and downloads
 const external=[];await page.route('https://cdn.jsdelivr.net/npm/test.js',r=>{external.push(r.request().url());return r.fulfill({contentType:'text/javascript',body:'document.querySelector("#result").textContent="CDN"'})});
 await page.route('**/chat-stream',r=>r.fulfill({contentType:'text/event-stream',body:'data: {"meta":{"provider":"qwen","model":"mock"}}\n\ndata: '+JSON.stringify({t:reply})+'\n\ndata: {"done":true}\n\n'}));
 await openWorkshop(page);
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:'write',path:'secret.js',content:'document.querySelector("#result").textContent="SECRET"'}));
 await page.locator('#workspacePreviewCdn').check();await page.locator('[data-view="chatView"]').click();
 await page.fill('#prompt','Сделай проект');await page.click('#sendBtn');
 const card=page.locator('.html-preview-card').last();
 await expect(card.getByRole('button',{name:'Открыть в Мастерской'})).toBeVisible();
 await expect(card.locator('iframe')).toHaveCount(0);
 await card.getByRole('button',{name:'Запустить предпросмотр'}).click();
 await previewCheck(page,card.frameLocator('iframe'));
 await expect(card.locator('iframe')).toHaveAttribute('sandbox','allow-scripts');
 expect(external).toEqual([]);
 // Original chat preview namespace is distinct from workspace regardless of CDN checkbox.
 await card.getByRole('button',{name:'Остановить предпросмотр'}).click();
 await card.getByRole('button',{name:'Открыть в Мастерской'}).click();
 await expect(page.locator('#workspaceStatus')).toContainText('Импортировано файлов: 6');
 await expect(page.locator('#workspaceFilePath')).toHaveValue('sirena-project/site/index.html');
 await page.locator('#workspacePreviewCdn').uncheck();
 await page.locator('#workspacePreviewFile').click();await previewCheck(page,page.frameLocator('#workspacePreviewFrame'));
 await page.getByRole('button',{name:'sirena-project/site/js/main.js',exact:true}).click();
 await page.locator('#workspaceFileContent').fill('document.querySelector("#result").textContent="Edited";');
 await page.locator('#workspaceSaveFile').click();
 await page.getByRole('button',{name:'sirena-project/site/index.html',exact:true}).click();
 await page.locator('#workspacePreviewFile').click();await expect(page.frameLocator('#workspacePreviewFrame').locator('#result')).toHaveText('Edited');
 // Actual scoped ZIP download, excluding another workspace file.
 const dl=page.waitForEvent('download');await page.locator('#workspaceDownloadProjectZip').click();
 const archive=await fs.readFile(await (await dl).path());
 const fresh=await browser.newPage();
 try{await fresh.route('https://**',r=>r.abort());await fresh.goto(new URL('/',page.url()).href);await openWorkshop(fresh);
  await fresh.locator('#workspaceZipInput').setInputFiles({name:'sirena-workspace.zip',mimeType:'application/zip',buffer:archive});
  await expect(fresh.locator('#workspaceStatus')).toContainText('Импортировано файлов: 6');
  await expect(fresh.locator('#workspaceFilePath')).toHaveValue('sirena-project/site/index.html');
  await fresh.locator('#workspacePreviewFile').click();await expect(fresh.frameLocator('#workspacePreviewFrame').locator('#result')).toHaveText('Edited');
  const binary=fresh.getByRole('button',{name:'sirena-project/site/assets/data.bin',exact:true});await binary.click();
  const out=fresh.waitForEvent('download');await fresh.locator('#workspaceDownloadFile').click();expect(await fs.readFile(await (await out).path())).toEqual(Buffer.from([0,255,3,106]));
 }finally{await fresh.close();}
});
test('explicit import preserves old projects, cancels dirty draft and rejects archive corruption, traversal and limit atomically',async({page})=>{
 test.setTimeout(90000);
 await openWorkshop(page);
 await page.evaluate(()=>{
  sirenaWorkspaceOperation({operation:'write',path:'sirena-project/site/index.html',content:'old'});
  sirenaWorkspaceOperation({operation:'write',path:'draft.txt',content:'saved'});
 });
 await page.getByRole('button',{name:'draft.txt',exact:true}).click();await page.locator('#workspaceFileContent').fill('draft');
 await page.locator('[data-view="chatView"]').click();
 await page.evaluate(text=>{const t=document.createElement('div');t.id='probe';document.querySelector('#chat').append(t);renderSirenaArtifacts(t,'assistant',text)},reply);
 const open=page.locator('#probe').getByRole('button',{name:'Открыть в Мастерской'});
 page.once('dialog',d=>d.dismiss());await open.click();await expect(open).toBeVisible();
 expect(await page.evaluate(()=>sirenaWorkspaceFiles.length)).toBe(2);
 page.once('dialog',d=>d.accept());await open.click();
 await expect(page.locator('#workspaceFilePath')).toHaveValue('sirena-project-2/site/index.html');
 expect(await page.evaluate(()=>sirenaWorkspaceOperation({operation:'read',path:'sirena-project/site/index.html'}).content)).toBe('old');
 const negative=await page.evaluate(async()=>{
  const baseline=JSON.stringify(sirenaWorkspaceFiles),bad=[];
  const file=(name,source='x',encoding='utf8')=>({name,source,encoding});
  for(const files of [[file('../bad.js')],[file('a'),file('a/b')],[file('dup'),file('DUP')],[file('large','x'.repeat(300000))]]){
   try{sirenaWorkspaceImportArtifacts(files);bad.push(false)}catch(_){bad.push(true)}
  }
  const archive=async files=>new Uint8Array(await sirenaZipBlob(files).arrayBuffer());
  const corrupt=await archive([file('good.txt')]);corrupt[38]^=1;
  const unsafe=await archive([file('../bad.js')]);
  const wrongMethod=await archive([file('good.txt')]);wrongMethod[8]=8;
  for(const bytes of [corrupt,unsafe,wrongMethod,corrupt.subarray(0,20)])try{sirenaReadStoredZip(bytes);bad.push(false)}catch(_){bad.push(true)}
  return {bad,unchanged:JSON.stringify(sirenaWorkspaceFiles)===baseline};
 });
 expect(negative.bad.every(Boolean)).toBe(true);expect(negative.unchanged).toBe(true);
});
