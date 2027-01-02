const {test,expect}=require('@playwright/test');
const file="sirena-project/src/main.js";
const source='const keep="PRIVATE_UNSELECTED";\nconst x=1;\nconst y="Привет 🚲";\nconst tail=9;';
const selection='const x=1;\nconst y="Привет 🚲";';
const task='Change x to 3';
async function setup(page,{mobile=false}={}){
 if(mobile)await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{const original=window.fetch.bind(window);window.fetch=(url,opts)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:['qwen','kimi-k31','glm53-flash','glm53-free'].map(id=>({id,configured:true}))}),{headers:{'Content-Type':'application/json'}})):original(url,opts);});
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="qwen"]').disabled);
 if(mobile)await page.locator('#menuBtn').click();
 await page.locator('[data-view="toolsView"]').click();
 await expect(page.locator('#workspacePatchOpen')).toBeVisible();
 await page.evaluate(({file,source})=>{sirenaWorkspaceOperation({operation:"write",path:file,content:source});sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(f=>f.path===file));},{file,source});
}
async function choose(page,text=selection){
 await page.locator('#workspaceFileContent').evaluate((editor,text)=>{const i=editor.value.indexOf(text);editor.focus();editor.setSelectionRange(i,i+text.length);},text);
 await page.locator('#workspacePatchOpen').click();
 await expect(page.locator('#workspacePatchPanel')).toBeVisible();
}
async function mockPatch(page,mode='valid'){
 await page.evaluate(mode=>{
  const original=window.fetch.bind(window);window.patchCalls=[];
  window.fetch=async(url,opts)=>{
   if(!String(url).endsWith('/chat'))return original(url,opts);
   window.patchCalls.push({body:JSON.parse(opts.body),redirect:opts.redirect,signal:opts.signal});
   const reply={success:true,provider:"qwen",model:"qwen/qwen3.8-27b",patch:{old:'const x=1;',new:'const x=3;'}};
   if(mode==='invalid')reply.patch={old:"out of selection",new:"x"};
   if(mode==='hold')return await new Promise(resolve=>{window.releasePatch=()=>resolve(new Response(JSON.stringify(reply),{headers:{"Content-Type":"application/json"}}));});
   return new Response(JSON.stringify(reply),{headers:{"Content-Type":"application/json"}});
  };
 },mode);
}
test('mobile explicit snapshot patch displays before/after, then applies only to unsaved editor; no history or other source sent',async({page})=>{
 await setup(page,{mobile:true});await mockPatch(page);
 const draft=source.replace("PRIVATE_UNSELECTED","DRAFT_PRIVATE_UNSELECTED");
 await page.locator('#workspaceFileContent').fill(draft);
 await choose(page);await expect(page.locator('#workspacePatchSource')).toHaveText(selection);
 await page.locator('#workspacePatchTask').fill(task);await page.locator('#workspacePatchSend').click();
 await expect(page.locator('#workspacePatchBefore')).toHaveText('const x=1;');
 await expect(page.locator('#workspacePatchAfter')).toHaveText('const x=3;');
 await expect(page.locator('#workspaceFileContent')).toHaveValue(draft);
 const before=await page.evaluate(file=>({calls:window.patchCalls.map(c=>({body:c.body,redirect:c.redirect})),stored:sirenaWorkspaceFiles.find(f=>f.path===file).content,history:JSON.stringify(chats)}),file);
 expect(before.calls).toEqual([{body:{workspace_patch:true,provider:"auto",task,selection},redirect:"error"}]);expect(before.stored).toBe(source);
 expect(before.history).not.toContain('const x=3;');
 await page.locator('#workspacePatchApply').click();await expect(page.locator('#workspacePatchPanel')).toBeHidden();
 await expect(page.locator('#workspaceFileContent')).toHaveValue(draft.replace('const x=1;','const x=3;'));
 await expect(page.locator('#workspaceStatus')).toContainText('только в черновик');
 expect(await page.evaluate(file=>({stored:JSON.parse(localStorage.getItem(sirenaWorkspaceStorageKey(SIRENA_WORKSPACE_KEY))).find(f=>f.path===file).content,preview:!!document.getElementById("workspacePreviewFrame"),history:JSON.stringify(chats)}),file)).toMatchObject({stored:source,preview:false,history:before.history});
});
test('no patch for invalid selection/private path, incompatible model, invalid reply or changed baseline',async({page})=>{
 await setup(page);await mockPatch(page,'invalid');
 await page.locator('#workspacePatchOpen').click();await expect(page.locator('#workspaceStatus')).toContainText('Выдели');
 await page.evaluate(()=>{settings.preferredProvider='kimi-k31';document.querySelector('#providerSelect').value='kimi-k31';});
 await page.locator('#workspaceFileContent').evaluate(el=>el.setSelectionRange(0,10));await page.locator('#workspacePatchOpen').click();
 await expect(page.locator('#workspaceStatus')).toContainText('Auto или Qwen');
 await page.evaluate(()=>{settings.preferredProvider='auto';document.querySelector('#providerSelect').value='auto';sirenaWorkspaceOperation({operation:'write',path:'sirena-project/.env',content:'DO_NOT_SEND'});sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(f=>f.path==='sirena-project/.env'));});
 await page.locator('#workspaceFileContent').evaluate(el=>el.setSelectionRange(0,el.value.length));await page.locator('#workspacePatchOpen').click();await expect(page.locator('#workspaceStatus')).toContainText('учётных данных');
 expect(await page.evaluate(()=>window.patchCalls.length)).toBe(0);
 await page.evaluate(file=>sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(f=>f.path===file)),file);
 await choose(page);await page.locator('#workspacePatchTask').fill(task);await page.locator('#workspacePatchSend').click();
 await expect(page.locator('#workspacePatchStatus')).toContainText('не найден');await expect(page.locator('#workspacePatchApply')).toBeDisabled();
 await expect(page.locator('#workspaceFileContent')).toHaveValue(source);
 await page.locator('#workspacePatchDiscard').click();await mockPatch(page);
 await choose(page);await page.locator('#workspacePatchTask').fill(task);await page.locator('#workspacePatchSend').click();
 await expect(page.locator('#workspacePatchApply')).toBeEnabled();
 await page.evaluate(file=>sirenaWorkspaceOperation({operation:'write',path:file,content:'remote edit'}),file);
 await page.locator('#workspacePatchApply').click();await expect(page.locator('#workspaceStatus')).toContainText('Правка не применена');
 await expect(page.locator('#workspaceFileContent')).toHaveValue(source);
 expect(await page.evaluate(file=>sirenaWorkspaceFiles.find(f=>f.path===file).content,file)).toBe('remote edit');
});
test('Stop and account boundary discard pending proposal even when the mock response arrives late',async({page})=>{
 await setup(page);await mockPatch(page,'hold');
 await choose(page);await page.locator('#workspacePatchTask').fill(task);await page.locator('#workspacePatchSend').click();await page.waitForFunction(()=>typeof window.releasePatch==='function');
 await page.locator('#workspacePatchDiscard').click();await expect(page.locator('#workspacePatchPanel')).toBeHidden();await page.evaluate(()=>window.releasePatch());await expect(page.locator('#workspaceFileContent')).toHaveValue(source);
 expect(await page.evaluate(()=>window.patchCalls[0].signal.aborted)).toBe(true);
 await mockPatch(page,'hold');await choose(page);await page.locator('#workspacePatchTask').fill(task);await page.locator('#workspacePatchSend').click();
 await page.waitForFunction(()=>window.patchCalls.length===1);
 await page.evaluate(()=>{document.dispatchEvent(new Event("sirena-account-changing"));sirenaWorkspaceEpoch++;window.releasePatch();});
 await expect(page.locator('#workspacePatchPanel')).toBeHidden();
 expect(await page.evaluate(()=>({state:sirenaWorkspacePatchState,aborted:window.patchCalls[0].signal.aborted,raw:document.querySelector('#workspacePatchBefore').textContent}))).toEqual({state:null,aborted:true,raw:''});
});
