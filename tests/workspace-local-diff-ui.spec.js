const {test,expect}=require('@playwright/test');
const file='sirena-project/src/main.js',source='const before = "Привет 🚲";\nconst x=1;\nconst end = true;\n';
async function setup(page,{mobile=false}={}){
 if(mobile)await page.setViewportSize({width:320,height:740});
 await page.addInitScript(()=>{const orig=window.fetch.bind(window);window.fetch=(url,opts)=>String(url).endsWith('/providers')?Promise.resolve(new Response(JSON.stringify({providers:['qwen','kimi-k31','glm53-flash','glm53-free'].map(id=>({id,configured:true})),private_mode:false}),{headers:{'Content-Type':'application/json'}})):orig(url,opts);});
 await page.route('https://**',r=>r.abort());await page.goto('/');
 await page.waitForFunction(()=>!document.querySelector('#providerSelect [value="qwen"]').disabled);
 if(mobile)await page.locator('#menuBtn').click();
 await page.locator('[data-view="toolsView"]').click();
 await expect(page.locator('#workspaceDiffOpen')).toBeVisible();
 await page.waitForFunction(()=>sirenaWorkspaceDiffScopeCurrent());
 await page.evaluate(({file,source})=>{
   sirenaWorkspaceOperation({operation:'write',path:file,content:source});sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(f=>f.path===file));
   const original=window.fetch.bind(window);window.diffNetwork=[];
   window.fetch=(url,opts)=>{window.diffNetwork.push(String(url));return original(url,opts);};
 },{file,source});
}
const editor=page=>page.locator('#workspaceFileContent');
const open=page=>page.locator('#workspaceDiffOpen').click();
test('mobile local literal diff preserves draft, saved value and selection; keyboard close removes rows',async({page})=>{
 await setup(page,{mobile:true});
 await open(page);await expect(page.locator('#workspaceDiffInfo')).toContainText('совпадает');
 const draft=source.replace('const x=1;','const x=3;\n<svg onload="window.DIFF_EXECUTED=true"> 🚲');
 await editor(page).fill(draft);
 await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await editor(page).evaluate(el=>el.setSelectionRange(3,12,'backward'));
 await open(page);
 await expect(page.locator('#workspaceDiffInfo')).toHaveText('Добавлено строк: 2 · удалено строк: 1');
 await expect(page.locator('#workspaceDiffRows')).toContainText('<svg onload="window.DIFF_EXECUTED=true"> 🚲');
 expect(await page.locator('#workspaceDiffRows svg').count()).toBe(0);
 expect(await page.evaluate(()=>!!window.DIFF_EXECUTED)).toBe(false);
 expect(await page.evaluate(file=>({saved:sirenaWorkspaceFiles.find(f=>f.path===file).content,draft:document.querySelector('#workspaceFileContent').value,selection:[document.querySelector('#workspaceFileContent').selectionStart,document.querySelector('#workspaceFileContent').selectionEnd,document.querySelector('#workspaceFileContent').selectionDirection],calls:window.diffNetwork}),file))
  .toEqual({saved:source,draft,selection:[3,12,'backward'],calls:[]});
 const dimensions=await page.locator('#workspaceDiffPanel').evaluate(el=>({width:el.getBoundingClientRect().width,screen:innerWidth,scroll:document.documentElement.scrollWidth}));
 expect(dimensions.width).toBeLessThanOrEqual(dimensions.screen);expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.screen+1);
 await expect(page.locator('#workspaceDiffClose')).toBeFocused();
 await page.keyboard.press('Escape');await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await expect(page.locator('#workspaceDiffRows')).toBeEmpty();await expect(page.locator('#workspaceDiffOpen')).toBeFocused();
});
test('latest saved record comparison warns stale baseline; further update invalidates; no save/revert',async({page})=>{
 await setup(page);const draft=source.replace('x=1','x=2');await editor(page).fill(draft);
 await open(page);await expect(page.locator('#workspaceDiffPanel')).toBeVisible();
 const remote=source.replace('x=1','x=7');
 await page.evaluate(({file,remote})=>sirenaWorkspaceOperation({operation:'write',path:file,content:remote}),{file,remote});
 await expect(page.locator('#workspaceDiffPanel')).toBeHidden();await expect(page.locator('#workspaceDiffRows')).toBeEmpty();
 await open(page);await expect(page.locator('#workspaceDiffWarning')).toContainText('Сохранённая версия изменилась после открытия');
 await expect(page.locator('#workspaceDiffRows')).toContainText('const x=7;');await expect(page.locator('#workspaceDiffRows')).toContainText('const x=2;');
 await expect(editor(page)).toHaveValue(draft);
 expect(await page.evaluate(file=>sirenaWorkspaceFiles.find(f=>f.path===file).content,file)).toBe(remote);
 await page.locator('#workspaceFilePath').fill('another.js');await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await open(page);await expect(page.locator('#workspaceStatus')).toContainText('без изменения пути');
});
test('large coarse/truncated comparison, view and account invalidation, new file refusal',async({page})=>{
 await setup(page);
 const a=Array.from({length:1000},(_,i)=>'saved '+i).join('\n'),b=Array.from({length:1000},(_,i)=>'draft '+i).join('\n');
 await page.evaluate(({file,a})=>{sirenaWorkspaceOperation({operation:'write',path:file,content:a});sirenaWorkspaceEditorSelect(sirenaWorkspaceFiles.find(f=>f.path===file));},{file,a});
 await editor(page).fill(b);await open(page);
 await expect(page.locator('#workspaceDiffInfo')).toContainText('добавления и удаления не подсчитаны');
 await expect(page.locator('#workspaceDiffWarning')).toContainText('Не показано строк: 1750');
 await expect(page.locator('.workspace-diff-line')).toHaveCount(250);
 await page.evaluate(()=>showView('chatView'));await expect(page.locator('#workspaceDiffRows')).toBeEmpty();
 await page.evaluate(()=>showView('toolsView'));await open(page);await expect(page.locator('#workspaceDiffPanel')).toBeVisible();
 // Simulate oversized legacy hydration outside normal Workspace writes. The
 // compare guard must clear/refuse before serializing the full record.
 await page.evaluate(file=>{
  const index=sirenaWorkspaceFiles.findIndex(f=>f.path===file),original=sirenaWorkspaceFiles[index];
  window.restoreDiffRecord=()=>{sirenaWorkspaceFiles[index]=original;JSON.stringify=window.originalDiffStringify;};
  const oversized={...original,content:'x'.repeat(300001)};sirenaWorkspaceFiles[index]=oversized;
  window.originalDiffStringify=JSON.stringify;
  JSON.stringify=function(value,...args){if(value===oversized)throw Error('OVERSIZED_SERIALIZED');return window.originalDiffStringify.call(JSON,value,...args);};
  refreshSirenaWorkspaceDiff();
 },file);
 await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await open(page);await expect(page.locator('#workspaceStatus')).toContainText('300 000 символов');
 await page.evaluate(()=>window.restoreDiffRecord());
 await open(page);await expect(page.locator('#workspaceDiffPanel')).toBeVisible();
 await page.evaluate(()=>document.dispatchEvent(new Event('sirena-account-changing')));
 await expect(page.locator('#workspaceDiffRows')).toBeEmpty();await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await page.evaluate(()=>sirenaWorkspaceEditorSelect(null,'uncreated.lua'));
 await editor(page).fill('return true');await open(page);await expect(page.locator('#workspaceStatus')).toContainText('сохранённый текстовый файл');
});

test('AI apply and explicit undo invalidate only the comparison, preserve original unsaved draft',async({page})=>{
 await setup(page);
 const draft=source.replace('before','draft');
 await editor(page).fill(draft);await open(page);
 await editor(page).evaluate(el=>{const old='const x=1;';const i=el.value.indexOf(old);el.setSelectionRange(i,i+old.length);});
 await page.evaluate(()=>{
  const original=window.fetch.bind(window);
  window.fetch=(url,opts)=>String(url).endsWith('/chat')?Promise.resolve(new Response(JSON.stringify({success:true,provider:'qwen',model:'qwen/qwen3.8-27b',patch:{old:'const x=1;',new:'const x=2;'}}),{headers:{'Content-Type':'application/json'}})):original(url,opts);
 });
 await page.locator('#workspacePatchOpen').click();
 await page.locator('#workspacePatchTask').fill('change x');
 await page.locator('#workspacePatchSend').click();
 await expect(page.locator('#workspacePatchApply')).toBeEnabled();
 await page.locator('#workspacePatchApply').click();
 await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await expect(editor(page)).toHaveValue(draft.replace('x=1','x=2'));
 await open(page);await expect(page.locator('#workspaceDiffPanel')).toBeVisible();
 await page.locator('#workspacePatchUndo').click();
 await expect(page.locator('#workspaceDiffPanel')).toBeHidden();
 await expect(editor(page)).toHaveValue(draft);
 expect(await page.evaluate(file=>sirenaWorkspaceFiles.find(f=>f.path===file).content,file)).toBe(source);
});
