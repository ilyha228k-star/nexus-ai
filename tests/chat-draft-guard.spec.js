const {test,expect}=require('@playwright/test');
const message='Черновик и вложения не сохранены. Перейти в другой чат и удалить их?';
async function setup(page,width){
 await page.setViewportSize({width,height:844});
 await page.route('https://**',r=>r.abort());
 await page.goto('/');
 await page.evaluate(()=>{
  settings.motion='off';
  chats=[{id:'A',title:'Chat A',updatedAt:2,messages:[{role:'user',text:'Question A'},{role:'assistant',text:'History A'}]},{id:'B',title:'Chat B',updatedAt:1,messages:[{role:'user',text:'Question B'},{role:'assistant',text:'History B'}]}];
  openChat('A');
  window.mockCalls=0;
  window.requestSirenaChatApi=({signal})=>{
   mockCalls++;
   return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  };
 });
 const responses=[],dialogs=[];
 page.on('dialog',async dialog=>{
  dialogs.push({type:dialog.type(),message:dialog.message()});
  if(responses.shift())await dialog.accept();else await dialog.dismiss();
 });
 return {responses,dialogs};
}
async function state(page){return page.evaluate(()=>({id:currentChatId,text:$('prompt').value,files:selectedAttachments.map(f=>f.name),view:document.querySelector('.view.active').id,multi:multiAiMode,busy,aborted:window.qaController?.signal.aborted??null,calls:mockCalls}));}
async function drawer(page){if(page.viewportSize().width<=700&&!(await page.locator('#sidebar').evaluate(el=>el.classList.contains('open'))))await page.locator('#menuBtn').click();}
async function history(page,title){await drawer(page);await page.getByRole('button',{name:title,exact:true}).click();}
async function attachFile(page){await page.locator('#fileInput').setInputFiles({name:'draft.txt',mimeType:'text/plain',buffer:Buffer.from('private test only')});}
function checkDialogs(dialogs,n){expect(dialogs).toEqual(Array.from({length:n},()=>({type:'confirm',message})));}

test('mobile history switch warns only for a different chat, cancel preserves draft and active request, confirm clears',async({page})=>{
 const {responses,dialogs}=await setup(page,390);
 await page.locator('#prompt').fill('running request');await page.locator('#sendBtn').click();
 await page.waitForFunction(()=>mockCalls===1&&busy);await page.evaluate(()=>window.qaController=currentController);
 await page.locator('#prompt').fill('Не отправлено');await attachFile(page);
 const original=await state(page);expect(original).toMatchObject({id:'A',text:'Не отправлено',files:['draft.txt'],busy:true,aborted:false,calls:1});
 await history(page,'Chat A');checkDialogs(dialogs,0);expect(await state(page)).toEqual(original);
 await history(page,'Chat B');checkDialogs(dialogs,1);expect(await state(page)).toEqual(original);
 expect(await page.evaluate(()=>currentController===qaController)).toBe(true);
 await expect(page.locator('#chat')).toContainText('History A');
 responses.push(true);await history(page,'Chat B');checkDialogs(dialogs,2);
 expect(await state(page)).toMatchObject({id:'B',text:'',files:[],busy:false,aborted:true,calls:1});
 await expect(page.locator('#chat')).toContainText('History B');
 await history(page,'Chat A');checkDialogs(dialogs,2); // empty B draft needs no confirmation
 expect(await state(page)).toMatchObject({id:'A',text:'',files:[],calls:1});
});

test('explicit New guards capture-phase buttons once, file-only and text-only drafts, while same-account hydration and privacy reset do not prompt',async({page})=>{
 const {responses,dialogs}=await setup(page,1280);
 await page.locator('#prompt').fill('text only');const original=await state(page);
 await page.locator('#newChatBtn').click();checkDialogs(dialogs,1);expect(await state(page)).toEqual(original);
 await page.locator('#prompt').fill('');await attachFile(page);
 const withFile=await state(page);await page.locator('#newChatSidebar').click();checkDialogs(dialogs,2);expect(await state(page)).toEqual(withFile);
 responses.push(true);await page.locator('#newChatSidebar').click();checkDialogs(dialogs,3);
 expect(await state(page)).toMatchObject({id:null,text:'',files:[],calls:0});
 await page.locator('#newChatBtn').click();checkDialogs(dialogs,3);
 await page.locator('#prompt').fill('draft survives sync');await attachFile(page);
 await page.evaluate(()=>displaySirenaScopedChat({chats,currentChatId:'A'},'chatView',null,true));
 checkDialogs(dialogs,3);expect(await state(page)).toMatchObject({id:null,text:'draft survives sync',files:['draft.txt']});
 await page.evaluate(()=>clearSirenaPrivateUI());checkDialogs(dialogs,3);
 expect(await state(page)).toMatchObject({id:null,text:'',files:[],calls:0});
});

test('Multi-AI navigation protects an explicit Workshop snapshot but a same-draft mode change stays unprompted',async({page})=>{
 const {responses,dialogs}=await setup(page,1280);
 await page.locator('[data-view="toolsView"]').click();
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:'write',path:'draft-project/main.js',content:'const example=1;'}));
 await page.getByRole('button',{name:'draft-project/main.js',exact:true}).click();
 await page.locator('#workspaceAttachText').click();
 await expect(page.locator('#attachmentPreview')).toContainText('draft-project/main.js');
 const original=await state(page);
 expect(await page.evaluate(()=>Boolean(sirenaWorkspaceSnapshotInfo(selectedAttachments[0])))).toBe(true);
 await page.locator('#sidebarMultiAi').click();checkDialogs(dialogs,1);expect(await state(page)).toEqual(original);
 await page.locator('#attachTrigger').click();await page.locator('#multiAiOption').click();checkDialogs(dialogs,2);
 expect(await state(page)).toEqual(original);await expect(page.locator('#attachPicker')).toHaveClass(/open/);
 responses.push(true);await page.locator('#multiAiOption').click();checkDialogs(dialogs,3);
 expect(await state(page)).toMatchObject({id:null,text:'',files:[],multi:true,calls:0});
 await page.locator('#prompt').fill('Team draft');
 const team=await state(page);await page.locator('[data-view="chatView"]').click();checkDialogs(dialogs,4);expect(await state(page)).toEqual(team);
 // Attach menu toggles Multi-AI in the same blank chat, without data loss.
 await page.locator('#attachTrigger').click();await page.locator('#multiAiOption').click();checkDialogs(dialogs,4);
 expect(await state(page)).toMatchObject({id:null,text:'Team draft',files:[],multi:false,calls:0});
});
