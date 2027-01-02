const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function runFile(context, name) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8"), context, {filename:name});
}

test("draft validation and invalid-edit rollback before history mutation", () => {
  const entry = {role:"user",text:"Исходный запрос"};
  const oldChat = {id:"one",messages:[entry,{role:"assistant",text:"Исходный ответ"}]};
  let alertText, mutations=0;
  const context = vm.createContext({
    // This isolated harness tests legacy public-mode behavior; real owner auth is covered by private-mode.spec.js.
    sirenaPrivateModeActive:()=>false,
    Blob, File:require("node:buffer").File, chats:[oldChat], currentChatId:"one", busy:false,
    SIRENA_CHAT_MESSAGE_LIMIT:8000, addSirenaLargeFilesContext:(message,refs)=>message+"x".repeat(refs.length*250),
    sirenaExperimentalProvider:provider=>["kimi-k31","glm53-free","glm53-flash"].includes(provider),
    getSelectedProvider:()=>"auto", $:()=>({value:"medium",checked:true}), multiAiMode:false, sirenaChatFilesForEntry:()=>[],
    sirenaMimeForName:()=>"application/octet-stream",
    saveChats:()=>mutations++, openChat:()=>mutations++,
    alert:message=>{ alertText=message; }, window:{prompt:()=>"x".repeat(8001)}
  });
  runFile(context,"chat-attachment-processing");
  runFile(context,"workspace-chat-context");
  runFile(context,"chat-send-actions");
  runFile(context,"chat-message-actions");
  vm.runInContext("editAndRepeatUserMessage(0,true)",context);
  expect(alertText).toContain("8000");
  expect(oldChat.messages).toHaveLength(2);
  expect(mutations).toBe(0);
  const validations = vm.runInContext(`
    [
      validateSirenaChatDraft("test", [new File(["pdf"],"notes.pdf",{type:"application/pdf"})],{provider:"auto"}).error,
      validateSirenaChatDraft("test", Array.from({length:4},(_,i)=>new File(["png"], i+".png",{type:"image/png"})),{provider:"auto"}).error,
      validateSirenaChatDraft("test", [new File(["png"],"p.png",{type:"image/png"})],{provider:"kimi-k31"}).error,
      validateSirenaChatDraft("test", [new File(["clip"],"c.mp4",{type:"video/mp4"})],{provider:"glm53-flash"}).error,
      validateSirenaChatDraft("test", [new File(["text"],"c.txt",{type:"text/plain"})],{provider:"glm53-flash"}).plan.length
    ]
  `,context);
  expect(validations[0]).toContain("PDF");
  expect(validations[1]).toContain("трёх изображений");
  expect(validations[2]).toContain("только текстовые");
  expect(validations[3]).toContain("Multi-AI");
  expect(validations[4]).toBe(1);
});

function streamHarness(raw) {
  const saved = [], observations = [];
  const bubble = {isConnected:true,closest:()=>({remove(){bubble.isConnected=false;}})};
  const context = vm.createContext({
    API_BASE:"https://mock.invalid", stoppedByUser:false,
    sirenaGenerationAccess:async signal=>{signal.throwIfAborted();return {headers:{"Content-Type":"application/json"}};},
    AbortController, TextDecoder, setTimeout, clearTimeout, console,
    requestAnimationFrame:fn=>setTimeout(fn,0),cancelAnimationFrame:clearTimeout,
    fetch:async()=>new Response(raw),
    normalizeDisplayText:String,
    // The isolated streaming harness mocks its UI observation dependency;
    // actual account/model/category handling is covered by inference-results.spec.js.
    beginSirenaInferenceObservation:provider=>({provider}),
    finishSirenaInferenceObservation:(token,category)=>observations.push({provider:token.provider,category}),
    sirenaInferenceResponseCategory:()=>"success", sirenaInferenceFailureCategory:()=>"unverified",
    document:{querySelector:()=>null},
    $:name=>name==="chat"?{lastElementChild:{querySelector:()=>bubble}}:{classList:{contains:()=>true}},
    addMessage:(role,text,save,meta)=>{if(save) saved.push({role,text,meta});}
  });
  runFile(context,"chat-streaming");
  const run=()=>context.tryStream("request","medium",[],new AbortController().signal,{remove(){}},"qwen");
  return {saved,run,observations};
}

test("SSE explicit success and interrupted stream keep correct state",async () => {
  const metadata='data: {"meta":{"provider":"qwen","model":"mock"}}\n\n';
  const chunk='data: {"t":"Text"}\n\n';
  const complete=streamHarness(metadata+chunk+'data: {"done":true}\n\n');
  expect(await complete.run()).toEqual({handled:true});
  expect(complete.saved[0]).toMatchObject({text:"Text",meta:{provider:"qwen",model:"mock",thinking:"medium"}});
  expect(complete.saved[0].meta.incomplete).toBeUndefined();
  expect(complete.observations).toEqual([{provider:"qwen",category:"success"}]);

  const broken=streamHarness(metadata+chunk);
  expect(await broken.run().catch(error=>error.message)).toContain("Соединение прервалось");
  expect(broken.saved[0]).toMatchObject({text:"Text",meta:{incomplete:true}});
  expect(broken.observations).toEqual([{provider:"qwen",category:"unverified"}]);

  const empty=streamHarness(metadata+'data: {"done":true}\n\n');
  expect(await empty.run().catch(error=>error.message)).toContain("пустой ответ");
  expect(empty.saved).toHaveLength(0);
  expect(empty.observations).toEqual([{provider:"qwen",category:"unverified"}]);
});

test("team WebSocket result uses sent effort and fallback, not current picker", async () => {
  let saved, finished;
  const context = vm.createContext({
    AbortController, setTimeout, clearTimeout, queueMicrotask, DOMException,
    API_BASE:"https://mock.invalid",
    sirenaPrivateModeActive:()=>false,
    $:()=>({value:"low"}),
    addMessage:(role,text,save,meta)=>{saved={role,text,save,meta}},
    createMultiAiLivePanel:()=>({
      panel:{isConnected:true}, finish:(label,success)=>{finished={label,success}},
      setProgress(){},addEvent(){},addArtifact(){}
    }),
    WebSocket:class{
      static OPEN=1;
      readyState=1;
      constructor(){queueMicrotask(()=>this.onopen());}
      send(){queueMicrotask(()=>this.onmessage({data:JSON.stringify({type:"complete",reply:"Итог",provider:"qwen",fallback_from:"nemotron",agents:[]})}));}
      close(){}
    }
  });
  runFile(context,"multi-ai-live-session");
  await context.tryMultiAiLive({thinking_level:"high"},new AbortController().signal,{remove(){}});
  expect(saved.meta).toMatchObject({thinking:"high",fallback_from:"nemotron"});
  expect(finished).toEqual({label:"Ответ получен",success:true});
});
