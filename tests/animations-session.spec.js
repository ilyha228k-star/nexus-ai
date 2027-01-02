const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("https://**", route => route.abort());
  await page.goto("/");
  await page.evaluate(() => {
    settings.motion = "off";
    window.ensureSirenaPythonWorker = async () => true;
    window.sockets = [];
    window.originalChatApi=requestSirenaChatApi;
    window.planRequests=[];
    window.makePlan=count=>({reply:JSON.stringify({scenes:Array.from({length:count},()=>({background:"#284557",layers:[{type:"circle",r:.1,fromX:.2,toX:.8}],caption:"Shot caption"})),continuity:"palette"})});
    window.requestSirenaChatApi=({videoPlan,videoSceneCount,signal,...request})=>{
      if(!videoPlan)return window.originalChatApi({signal,...request});
      const item={count:videoSceneCount,signal,request};
      planRequests.push(item);
      if(window.autoPlan)return Promise.resolve(makePlan(videoSceneCount));
      return new Promise(resolve=>{item.resolve=resolve;});
    };
    window.WebSocket = class {
      static OPEN = 1;
      readyState = 1;
      sent = [];
      constructor() {
        sockets.push(this);
        queueMicrotask(() => this.onopen());
      }
      send(raw) { this.sent.push(JSON.parse(raw)); }
      emit(data) { return this.onmessage({ data: JSON.stringify(data) }); }
      close() { this.readyState = 3; }
    };
  });
});

async function animate(page, index = 0) {
  await page.click('[data-view="animationsView"]');
  await page.uncheck("#cfVoice");
  await page.fill("#cfPrompt", "animation " + index);
  await page.click("#cfCreate");
  await page.waitForFunction(i => window.planRequests[i]?.resolve, index);
  await expect(page.locator("#cfCreate")).toHaveAccessibleName("Остановить");
}

test("Animations Stop leaves active team controller, history and title intact", async ({ page }) => {
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt", "Original title");
  await page.click("#sendBtn");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => { window.team = currentController; });
  const before = await page.evaluate(() => JSON.stringify(chats));
  await animate(page);
  await page.click("#cfCreate");
  await expect(page.locator("#cfStatus")).toHaveText("Остановлено");
  await expect(page.locator("#cfSessionOutput .typing")).toHaveCount(0);
  expect(await page.evaluate(() => busy && team === currentController && !team.signal.aborted)).toBe(true);
  await page.evaluate(() => planRequests[0].resolve(makePlan(planRequests[0].count)));
  expect(await page.evaluate(()=>planRequests[0].signal.aborted&&sockets.length===1)).toBe(true);
  expect(await page.evaluate(() => JSON.stringify(chats))).toBe(before);
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "team reply" }));
  await page.click('[data-view="settingsView"]');
  await page.click("#sidebarMultiAi");
  await expect(page.locator("#pageName")).toHaveText("Original title");
  await expect(page.locator("#chat")).toContainText("team reply");
  await expect(page.locator("#chat")).not.toContainText("discard me");
});

// A text completion alone cannot finish a video job. Supply the media bridge
// with a real, decodable 30-second MP4 before checking session ownership.
async function deliverVideo(page, file = "final.mp4", index = 0) {
  const bytes = require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures/video-30s.mp4"));
  await page.evaluate(async ({ bytes, file, index }) => {
    const blob = new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: "video/mp4" });
    window.runSirenaVideoRender = async args => ({
      name: args.filename, blob, bytes: blob.size, duration: args.scenes[0].duration, frames: args.scenes[0].duration*args.fps
    });
    window.runSirenaFFmpegForAgent = async () => ({ name: file, blob, bytes: blob.size, operation: "concat" });
    window.autoPlan=true;
    planRequests[index].resolve(makePlan(planRequests[index].count));
  }, { bytes: bytes.toString("base64"), file, index });
}
test("chat reset cannot cancel Animations or receive its output", async ({ page }) => {
  await page.selectOption("#cfFormat","1:1",{force:true});
  await animate(page);
  await page.click("#newChatBtn");
  await page.fill("#prompt", "private draft");
  await deliverVideo(page);
  await expect(page.locator("#cfStatus")).toHaveText("Задача завершена.",{timeout:30000});
  await expect(page.locator("#cfSessionOutput video")).toHaveCount(1,{timeout:30000});
  await expect(page.locator("#chat")).toBeEmpty();
  await expect(page.locator("#prompt")).toHaveValue("private draft");
  await expect(page.locator("#pageName")).toHaveText("Новый чат");
  expect(await page.evaluate(()=>sockets.length)).toBe(0);
});
for (const name of ["video_render", "ffmpeg_process"]) {
  test("late " + name + " cannot publish after Stop and restart", async ({page})=>{
    await page.selectOption("#cfDuration","15 секунд",{force:true});
    await animate(page);
    await page.evaluate(name=>{
      window.saves=0;
      window.sirenaLargeFileSave=async()=>({id:"local_"+(++saves)});
      window.runSirenaVideoRender=async args=>{
        if(name==="video_render")return new Promise(resolve=>{window.finishTool=resolve;});
        return {name:args.filename,blob:new Blob(["part"]),bytes:4,duration:args.scenes[0].duration,frames:100};
      };
      window.runSirenaFFmpegForAgent=()=>new Promise(resolve=>{window.finishTool=resolve;});
      window.autoPlan=true;
      planRequests[0].resolve(makePlan(planRequests[0].count));
    },name);
    await page.waitForFunction(()=>!!window.finishTool);
    const before=await page.evaluate(()=>saves);
    await page.click("#cfCreate");
    const nextPlan=await page.evaluate(()=>{window.autoPlan=false;return planRequests.length;});
    await animate(page,nextPlan);
    await page.evaluate(()=>finishTool({name:"late.mp4",blob:new Blob(["late"]),bytes:4}));
    await page.waitForTimeout(50);
    expect(await page.evaluate(()=>saves)).toBe(before);
    await expect(page.locator(".sirena-generated-artifact")).toHaveCount(0);
    await expect(page.locator("#chat")).toBeEmpty();
    await expect(page.locator("#cfSessionOutput")).not.toContainText("late.mp4");
    await expect(page.locator("#cfCreate")).toHaveAccessibleName("Остановить");
    await page.click("#cfCreate");
  });
}

test("ordinary chat recovers title after switching workspaces and reopening history", async ({ page }) => {
  await page.route("**/chat-stream", route => route.fulfill({
    contentType: "text/event-stream", body: 'data: {"t":"answer"}\n'
  }));
  await page.fill("#prompt", "My chat");
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("answer");
  await page.click("#newChatBtn");
  await page.click(".history-item");
  for (const tab of ["animationsView", "toolsView", "memoryView"]) {
    await page.click('[data-view="' + tab + '"]');
    await page.click('[data-view="chatView"]');
    await expect(page.locator("#pageName")).toHaveText("My chat");
  }
});

test("Stop during reference preparation cannot start a stale planner", async ({ page }) => {
  await page.click('[data-view="animationsView"]');
  await page.evaluate(() => {
    const prepare = prepareSirenaChatAttachments;
    window.prepareSirenaChatAttachments = (...args) => {
      window.prepareSirenaChatAttachments = prepare;
      return new Promise(resolve => { window.resumePreparation = () => resolve(prepare(...args)); });
    };
  });
  await page.selectOption("#cfFormat","1:1");
  await page.fill("#cfPrompt", "old");
  await page.click("#cfCreate");
  await page.click("#cfCreate");
  await animate(page);
  await page.evaluate(() => window.resumePreparation());
  await deliverVideo(page);
  await expect(page.locator("#cfSessionOutput video")).toHaveCount(1,{timeout:30000});
  expect(await page.evaluate(() => [sockets.length,planRequests.length])).toEqual([0,4]);
  await expect(page.locator("#cfStatus")).toHaveText("Задача завершена.",{timeout:30000});
});

test("late team video after switching history cannot appear in another chat", async ({ page }) => {
  await page.route("**/chat-stream", route => route.fulfill({
    contentType: "text/event-stream", body: 'data: {"t":"initial reply"}\n'
  }));
  await page.fill("#prompt", "saved chat");
  await page.click("#sendBtn");
  await expect(page.locator("#chat")).toContainText("initial reply");
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt", "team video");
  await page.click("#sendBtn");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => {
    window.runSirenaVideoRender = () => new Promise(resolve => { window.finishVideo = resolve; });
    window.pending = sockets[0].emit({ type: "tool_request", name: "video_render", id: "old", arguments: {} });
  });
  await page.waitForFunction(() => !!window.finishVideo);
  await page.locator(".history-item").filter({ hasText: "saved chat" }).click();
  await page.evaluate(async () => {
    finishVideo({ name: "late.mp4", blob: new Blob(["test"]), bytes: 4 });
    await pending;
    await sockets[0].emit({ type: "complete", reply: "stale reply" });
  });
  await expect(page.locator("#pageName")).toHaveText("saved chat");
  await expect(page.locator("#chat")).toContainText("initial reply");
  await expect(page.locator("#chat")).not.toContainText("stale reply");
  await expect(page.locator(".sirena-generated-artifact")).toHaveCount(0);
  await expect(page.locator("#sendBtn")).toHaveAccessibleName("Отправить");
});

test("active Multi-AI can be reopened without stopping or duplicating the socket", async ({ page }) => {
  await page.click("#sidebarMultiAi");
  await page.fill("#prompt", "Still running");
  await page.click("#sendBtn");
  await page.waitForFunction(() => sockets[0]?.sent.length);
  await page.evaluate(() => { window.first = currentController; });
  await page.click('[data-view="animationsView"]');
  await page.click("#sidebarMultiAi");
  await expect(page.locator("#chatView")).toBeVisible();
  await expect(page.locator("#pageName")).toHaveText("Still running");
  expect(await page.evaluate(() => busy && currentController === first &&
    !first.signal.aborted && sockets.length === 1 && sockets[0].readyState === 1)).toBe(true);
  await page.evaluate(() => sockets[0].emit({ type: "complete", reply: "same team" }));
  await expect(page.locator("#chat")).toContainText("same team");
});

for (const mode of ["text","empty scenes","invalid layer"]) {
  test("Animations rejects "+mode+" after bounded repair without rendering",async({page})=>{
    await page.selectOption("#cfDuration","15 секунд",{force:true});
    await animate(page);
    await page.evaluate(mode=>{
      window.renderCalls=0;
      window.runSirenaVideoRender=async()=>{renderCalls++;throw Error("unexpected render");};
      const bad=mode==="text"?"MP4 ready":mode==="empty scenes"?JSON.stringify({scenes:[]}):JSON.stringify({scenes:Array.from({length:1},()=>({layers:[{type:"unknown"}]}))});
      window.requestSirenaChatApi=async()=>({reply:bad});
      planRequests[0].resolve({reply:bad});
    },mode);
    await expect(page.locator("#cfStatus")).toContainText("Не удалось");
    expect(await page.evaluate(()=>renderCalls)).toBe(0);
    await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить");
    await expect(page.locator("#cfSessionOutput .sirena-generated-artifact")).toHaveCount(0);
  });
}
test("mobile 15s 2D repairs missing scenes once and renders 8+7 exactly using local IDs, no socket",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{
    showView("animationsView");
    window.calls=[];window.plans=[];
    window.requestSirenaChatApi=async({requestMessage,videoPlan,videoSceneCount,attachmentData})=>{
      plans.push({requestMessage,videoPlan,videoSceneCount,attachmentData});
      return plans.length===1?{reply:JSON.stringify({scenes:[]})}:makePlan(videoSceneCount);
    };
    window.runSirenaVideoRender=async args=>{
      calls.push({duration:args.scenes[0].duration,width:args.width,height:args.height,fps:args.fps});
      return {blob:new Blob(["part"]),name:args.filename,bytes:4,duration:args.scenes[0].duration,frames:args.scenes[0].duration*args.fps};
    };
    window.runSirenaFFmpegForAgent=async args=>{
      calls.push({operation:args.operation,inputs:args.inputs});
      return {name:args.output,operation:args.operation,blob:new Blob(["invalid"],{type:"video/mp4"})};
    };
  });
  await page.selectOption("#cfDuration","15 секунд");
  await page.uncheck("#cfVoice");await page.uncheck("#cfCaptions");
  await page.fill("#cfPrompt","2D Cartoon pelican rides bicycle near the ocean");
  await page.click("#cfCreate");
  await expect(page.locator("#cfStatus")).toContainText("Не удалось");
  const r=await page.evaluate(()=>({calls,plans,sockets:sockets.length}));
  expect(r.plans.length).toBe(3);
  expect(r.plans.every(p=>p.videoPlan&&p.videoSceneCount===1&&p.requestMessage.includes("pelican rides bicycle near the ocean"))).toBe(true);
  expect(r.calls.slice(0,2)).toEqual([{duration:8,width:540,height:960,fps:20},{duration:7,width:540,height:960,fps:20}]);
  expect(r.calls[2].operation).toBe("concat");
  expect(new Set(r.calls[2].inputs).size).toBe(2);
  expect(r.sockets).toBe(0);
  await expect(page.locator("#cfSessionOutput video")).toHaveCount(0);
});
