const { test } = require("@playwright/test");
const assert = require("node:assert/strict");

// Real app entry regression tests; external Firebase/provider network is mocked.
function usePage(label, fn, init) {
  test(label, async ({page, context, baseURL}) => {
    if (init) await context.addInitScript(init);
    const state = {requests:[],reply:'data: {"t":"ok"}\n\ndata: {"done":true}\n\n'};
    const base = new URL(baseURL).origin;
    await page.route("**/*", async route => {
      const u = new URL(route.request().url());
      if (u.origin === base) return route.continue();
      state.requests.push(u.href);
      if (u.pathname === "/chat-stream") return route.fulfill({contentType:"text/event-stream",headers:{"Access-Control-Allow-Origin":"*"},body:state.reply});
      if (u.pathname === "/chat") return route.fulfill({json:{success:true,reply:"fallback"},headers:{"Access-Control-Allow-Origin":"*"}});
      return route.abort();
    });
    await page.goto("/");
    await page.waitForFunction(()=>typeof sendMessage==="function" && typeof newChat==="function");
    await fn(page,state);
  });
}
const send=async(page,text)=>{
  await page.fill("#prompt",text);
  await page.evaluate(()=>sendMessage());
  await page.waitForFunction(()=>!busy && currentController===null);
};
function mockFirebase(){
  const records=new Map(),listeners=new Map();let cb;
  const clone=v=>JSON.parse(JSON.stringify(v));
  const snapshot=u=>({exists:records.has(u),data:()=>clone(records.get(u)||{}),metadata:{hasPendingWrites:false,fromCache:false}});
  const auth={currentUser:null,onAuthStateChanged(f){cb=f;queueMicrotask(()=>f(auth.currentUser));}};
  const ref=u=>({uid:u,collection:()=>({doc:()=>ref(u)}),onSnapshot(f){listeners.set(u,f);queueMicrotask(()=>f(snapshot(u)));return()=>listeners.delete(u)}});
  const db={collection:()=>({doc:u=>ref(u)}),async runTransaction(f){const pending=[];const result=await f({get:async r=>snapshot(r.uid),set:(r,v)=>pending.push([r.uid,clone(v)])});for(const [u,v] of pending){assertScope(u);records.set(u,v);listeners.get(u)?.(snapshot(u));}return result;}};
  function assertScope(u){if(auth.currentUser?.uid!==u)throw Error("scope mismatch");}
  const authFactory=()=>auth,firestore=()=>db;firestore.FieldValue={serverTimestamp:()=>100};
  window.firebase={apps:[],initializeApp(){this.apps.push({})},auth:authFactory,firestore};
  window.testAuth={switch(u){auth.currentUser=u?{uid:u,email:u+"@test.invalid"}:null;cb(auth.currentUser)},seed(u,v){records.set(u,clone(v));listeners.get(u)?.(snapshot(u))},read:u=>clone(records.get(u)||{})};
}
const chat=(id,text)=>({id,title:text,messages:[{role:"user",text}],updatedAt:100,multiAi:false});
usePage("truncated text-only SSE marked incomplete, no fallback, restored after reload",async(page,state)=>{
    state.reply='data: {"t":"Начало"}\n\n';
    await send(page,"Запомни: мой проект TEST использует Linux");
    const x=await page.evaluate(()=>({entry:chats[0]?.messages.at(-1),history:getCurrentChatHistory(),memories:sirenaMemories.length,ui:$("chat").textContent}));
    assert.equal(x.entry.text,"Начало");assert.equal(x.entry.incomplete,true);
    assert.ok(x.history.at(-1).text.includes("прерван"));assert.equal(x.memories,0);
    assert.ok(x.ui.includes("Соединение прервалось"));assert.equal(state.requests.filter(u=>new URL(u).pathname==="/chat").length,0);
    await page.reload();await page.waitForFunction(()=>document.querySelector(".provider-tag"));assert.match(await page.locator(".provider-tag").textContent(),/Ответ не завершён/);
  });
usePage("complete text-only SSE accepted without invented provider metadata",async(page,state)=>{
    state.reply='data: {"t":"Готово"}\n\ndata: {"done":true}\n\n';
    await send(page,"Привет");
    const x=await page.evaluate(()=>chats[0].messages.at(-1));
    assert.equal(x.text,"Готово");assert.equal(x.incomplete,undefined);assert.equal(x.provider,undefined);
  });
usePage("malformed model base64 archive cannot discard response/history",async(page,state)=>{
    const text="Вот код\n\n```base64 broken.bin\ninvalid!\n```";
    state.reply="data: "+JSON.stringify({t:text})+"\n\ndata: {\"done\":true}\n\n";
    await send(page,"Сборка");
    assert.equal(await page.evaluate(()=>chats[0].messages.at(-1).text),text);
    assert.match(await page.locator("#chat").textContent(),/Исходный текст сохранён/);
    await page.reload();await page.waitForFunction(()=>document.querySelector("#chat").textContent.includes("Вот код"));
  });
usePage("valid artifact ZIP and file URLs are released on navigation",async(page,state)=>{
    const text="```txt file.txt\nHello\n```";
    state.reply="data: "+JSON.stringify({t:text})+"\n\ndata: {\"done\":true}\n\n";
    await send(page,"Файл");
    const urls=await page.locator("#chat a[download]").evaluateAll(nodes=>nodes.map(n=>n.href));
    assert.equal(urls.length,2);
    const before=await page.evaluate(async urls=>Promise.all(urls.map(u=>fetch(u).then(r=>r.ok))),urls);
    assert.deepEqual(before,[true,true]);
    await page.evaluate(()=>newChat());
    const after=await page.evaluate(async urls=>Promise.all(urls.map(u=>fetch(u).then(()=>false,()=>true))),urls);
    assert.deepEqual(after,[true,true]);
  });
usePage("static HTML attachment preview blocks remote requests while rendering local content",async(page,state)=>{
    const html='<h1>Локально</h1><img src="https://tracker.invalid/pixel"><link rel="stylesheet" href="https://tracker.invalid/style.css">';
    await page.evaluate(html=>addMessage("user","Файл",true,null,[new File([html],"test.html",{type:"text/html"})]),html);
    await page.frameLocator("#chat iframe").locator("h1").waitFor();
    assert.equal(await page.frameLocator("#chat iframe").locator("h1").textContent(),"Локально");
    await page.waitForTimeout(350);
    assert.equal(state.requests.filter(u=>u.includes("tracker.invalid")).length,0);
  });
usePage("corrupt optional legacy attachment and metadata cannot hide valid chat/history",async(page)=>{
    await page.evaluate(()=>{
      const stored={id:"legacy",title:"Legacy",updatedAt:100,multiAi:false,messages:[
        {role:"user",text:"Сохрани старый запрос",attachments:[null]},
        {role:"assistant",text:"Сохрани старый ответ",provider:"qwen",agents:[null,{id:"a",text:"ok",tool_calls:[null]}],rounds:{},tool_calls:[null]}
      ]};
      localStorage.setItem("nexus_chats",JSON.stringify([stored]));
    });
    await page.reload();
    await page.waitForFunction(()=>$("chat").textContent.includes("Сохрани старый ответ"));
    assert.match(await page.locator("#chat").textContent(),/Недоступный файл/);
    assert.equal(await page.getByText("Повторить",{exact:true}).count(),0);
    await page.fill("#chatSearch","Сохрани");
    assert.equal(await page.locator(".history-item").count(),1);
    const h=await page.evaluate(()=>getCurrentChatHistory());
    assert.equal(h.length,2);
  });
usePage("same-account remote update preserves blank draft with file and Multi-AI mode",async(page)=>{
    await page.waitForFunction(()=>!!sirenaAuth);
    await page.evaluate(c=>{testAuth.seed("alice",{chats:[c]});testAuth.switch("alice")},chat("old","Old"));
    // Do not mutate mock remote data until the initial transaction/UI apply is
    // settled and the actual listener has been registered.
    await page.waitForFunction(()=>sirenaCloudSession?.ready && !sirenaCloudSession.working &&
      typeof sirenaCloudSession.unsubscribe==="function" && $("accountSyncStatus")?.dataset.state==="synced" &&
      currentChatId==="old");
    await page.evaluate(()=>{newChat();activateMultiAi();$("prompt").value="Мой новый черновик";selectedAttachments.push(new File(["abc"],"draft.txt",{type:"text/plain"}));renderAttachments();});
    await page.evaluate(c=>{const d=testAuth.read("alice");d.chats.push(c);testAuth.seed("alice",d)},chat("remote","Remote"));
    await page.waitForFunction(()=>chats.some(c=>c.id==="remote"));
    const x=await page.evaluate(()=>({id:currentChatId,draft:$("prompt").value,files:selectedAttachments.map(f=>f.name),multi:multiAiMode}));
    assert.deepEqual(x,{id:null,draft:"Мой новый черновик",files:["draft.txt"],multi:true});
    await page.evaluate(()=>testAuth.switch(null));await page.waitForFunction(()=>sirenaLocalWorkspaceUid===null);
    assert.equal(await page.evaluate(()=>$("prompt").value),"");assert.equal(await page.evaluate(()=>selectedAttachments.length),0);
  },mockFirebase);
usePage("remote deletion of current chat moves unsent draft to blank, not another conversation",async(page)=>{
    await page.waitForFunction(()=>!!sirenaAuth);
    await page.evaluate(c=>{testAuth.seed("alice",{chats:c});testAuth.switch("alice")},[chat("old","Old"),chat("other","Other")]);
    // Do not mutate mock remote data until the initial transaction/UI apply is
    // settled and the actual listener has been registered.
    await page.waitForFunction(()=>sirenaCloudSession?.ready && !sirenaCloudSession.working &&
      typeof sirenaCloudSession.unsubscribe==="function" && $("accountSyncStatus")?.dataset.state==="synced" &&
      currentChatId==="old");
    await page.evaluate(()=>{$("prompt").value="Не отправлено";selectedAttachments.push(new File(["x"],"draft.txt"));renderAttachments();const d=testAuth.read("alice");d.chats=d.chats.filter(c=>c.id!=="old");testAuth.seed("alice",d)});
    await page.waitForFunction(()=>!chats.some(c=>c.id==="old"));
    assert.deepEqual(await page.evaluate(()=>[currentChatId,$("prompt").value,selectedAttachments[0]?.name]),[null,"Не отправлено","draft.txt"]);
  },mockFirebase);
