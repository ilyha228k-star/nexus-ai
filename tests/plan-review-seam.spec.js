const {test,expect}=require("@playwright/test");

test.beforeEach(async({page})=>{
 await page.route("https://**",route=>route.abort());await page.goto("/");
 await page.evaluate(()=>{
   settings.motion="off";showView("animationsView");
   window.qa={plans:[],renders:[],tools:[]};
   window.requestSirenaChatApi=async r=>{
    const index=qa.plans.length+1;
    qa.plans.push({provider:r.requestOptions.provider,message:r.requestMessage,compact:!!r.compactVideoPlan});
    if(qa.failShot&&index>=2)throw Object.assign(Error("rate limited"),{status:429});
    const three=r.requestMessage.includes("техника 3d");
    const scene=three?{objects:[{type:"box",color:"#a56441",position:[index,1,0],scale:[1,2,1]}],environment:{terrain:false},camera:{fromPosition:[4,3,7],fromTarget:[0,1,0]}}:
      {background:"#334455",layers:[{type:"circle",r:.1,fromX:.2,toX:.7,color:"#acceef"},{type:"rect",w:.5,h:.15,x:.5,y:.7,color:"#bbaa66"}]};
    scene.caption=index===1?"<img src=x onerror=alert(1)>":"Конец "+index;
    return {reply:JSON.stringify({scenes:[scene],continuity:"same palette"}),provider:"qwen"};
   };
   window.checkSirenaFinalVideo=async()=>true;
   const durations=new Map();
   window.handleMultiAiToolRequest=async(e,c)=>{
    const id="fixture-"+(qa.tools.length+1);qa.tools.push(e.name);
    const a=e.arguments,d=e.name==="video_render"?a.scenes[0].duration:a.inputs.reduce((n,key)=>n+durations.get(key),0);
    if(e.name==="video_render")qa.renders.push(structuredClone(a.scenes[0]));
    durations.set(id,d);
    const result={name:a.filename||a.output,blob:new Blob(["mock"],{type:"video/mp4"}),duration:d};
    if(await c.videoJob.accept(e,result,id,c.signal)){const el=document.createElement("video");el.className="sirena-generated-artifact-video";document.querySelector("#cfSessionOutput").append(el);}
    c.sendToolResult("",true,JSON.stringify({file_id:id}));
   };
 });
});
async function select(page,style="2D Cartoon Animation",duration="15 секунд"){
 await page.locator("#cfOpenStyles").click();
 await page.locator("#cfStyleGrid button").filter({hasText:style}).click();
 await page.locator("#cfDuration").selectOption(duration);
 await page.uncheck("#cfVoice");
 await page.fill("#cfPrompt","Тест простой анимации: форма меняет положение");
}
async function begin(page,style,duration){
 await select(page,style,duration);await page.check("#cfReviewPlan");await page.locator("#cfCreate").click();
 await expect(page.locator(".cf-plan-review")).toBeVisible();
}
const data=page=>page.evaluate(()=>({plans:qa.plans.length,renders:qa.renders.length,tools:qa.tools.slice(),durations:qa.renders.map(s=>s.duration)}));

test("opt-in review pauses completed 2D plans, confirms same order without extra requests or HTML injection",async({page})=>{
 await begin(page);
 await expect(page.locator(".cf-plan-review li")).toHaveCount(2);
 await expect(page.locator(".cf-plan-review")).toContainText("Сцена 1 · 8 сек");
 await expect(page.locator(".cf-plan-review")).toContainText("2D-слои: 2");
 await expect(page.locator(".cf-plan-review")).toContainText("<img src=x onerror=alert(1)>");
 await expect(page.locator(".cf-plan-review img")).toHaveCount(0);
 expect(await data(page)).toEqual({plans:2,renders:0,tools:[],durations:[]});
 await page.getByRole("button",{name:"Рендерить этот план"}).click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 expect(await data(page)).toEqual({plans:2,renders:2,tools:["video_render","video_render","ffmpeg_process"],durations:[8,7]});
 expect(await page.evaluate(()=>qa.renders[0].layers[0].fromX)).toBe(.2);
 await expect(page.locator("#cfPrompt")).toHaveValue("");
 await expect(page.locator(".cf-plan-review")).toHaveCount(0);
});
test("generic 3D review works for 30 seconds, no implicit render and exact scene order",async({page})=>{
 await begin(page,"3D Render Animation","30 секунд");
 await expect(page.locator(".cf-plan-review li")).toHaveCount(4);
 await expect(page.locator(".cf-plan-review")).toContainText("3D-объекты: 1");
 expect((await data(page)).renders).toBe(0);
 await page.getByRole("button",{name:"Рендерить этот план"}).click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 expect(await data(page)).toEqual({plans:4,renders:4,tools:["video_render","video_render","video_render","video_render","ffmpeg_process"],durations:[8,8,8,6]});
 expect(await page.evaluate(()=>qa.renders.map(s=>s.objects[0].position[0]))).toEqual([1,2,3,4]);
});
test("cancel preserves idea and references on mobile; no render, no hidden review remains",async({page})=>{
 await page.setViewportSize({width:320,height:740});
 await select(page);
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8JkAAAAASUVORK5CYII=","base64");
 await page.locator("#cfReferences").setInputFiles({name:"test.png",mimeType:"image/png",buffer:png});
 await page.check("#cfReviewPlan");await page.locator("#cfCreate").click();
 await expect(page.locator(".cf-plan-review")).toBeVisible();
 const overflow=await page.locator(".cf-plan-review").evaluate(n=>n.scrollWidth>n.clientWidth+1);
 expect(overflow).toBe(false);
 await page.locator(".cf-plan-review").getByRole("button",{name:"Отменить"}).click();
 await expect(page.locator("#cfStatus")).toContainText("Идея сохранена");
 await expect(page.locator("#cfPrompt")).toHaveValue("Тест простой анимации: форма меняет положение");
 await expect(page.locator("#cfRefPreview")).toContainText("test.png");
 await expect(page.locator(".cf-plan-review")).toHaveCount(0);
 expect((await data(page)).tools).toEqual([]);
});
test("default stays autonomous; unsupported duration/style disabled before send",async({page})=>{
 await expect(page.locator("#cfReviewPlan")).toBeDisabled();
 await expect(page.locator("#cfReviewPlan")).not.toBeChecked();
 await select(page);await expect(page.locator("#cfReviewPlan")).toBeEnabled();
 await page.check("#cfReviewPlan");await page.locator("#cfDuration").selectOption("5 секунд");
 await expect(page.locator("#cfReviewPlan")).toBeDisabled();await expect(page.locator("#cfReviewPlan")).not.toBeChecked();
 await page.locator("#cfDuration").selectOption("15 секунд");await expect(page.locator("#cfReviewPlan")).not.toBeChecked();
 await page.locator("#cfCreate").click();
 await expect(page.locator(".sirena-generated-artifact-video")).toHaveCount(1);
 await expect(page.locator(".cf-plan-review")).toHaveCount(0);
 expect((await data(page)).renders).toBe(2);
});
for(const action of ["stop","view","account"]){
 test("pending plan cancels cleanly on "+action,async({page})=>{
  await begin(page);
  if(action==="stop")await page.locator("#cfCreate").click();
  if(action==="view"){await page.evaluate(()=>showView("settingsView"));await page.evaluate(()=>showView("animationsView"));}
  if(action==="account")await page.evaluate(()=>document.dispatchEvent(new Event("sirena-account-changing")));
  await expect(page.locator(".cf-plan-review")).toHaveCount(0);
  await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить");
  expect((await data(page)).renders).toBe(0);
  if(action==="account"){await expect(page.locator("#cfPrompt")).toHaveValue("");await expect(page.locator("#cfReviewPlan")).not.toBeChecked();}
  else await expect(page.locator("#cfPrompt")).toHaveValue("Тест простой анимации: форма меняет положение");
 });
}
test("partial fallback cannot auto-render in opt-in review mode",async({page})=>{
 await select(page);await page.check("#cfReviewPlan");await page.evaluate(()=>qa.failShot=true);
 await page.locator("#cfCreate").click();
 await expect(page.locator("#cfCreate")).toHaveAccessibleName("Отправить");
 await expect(page.locator("#cfStatus")).toContainText("не запущено");
 expect((await data(page)).tools).toEqual([]);
 await expect(page.locator("#cfPrompt")).toHaveValue("Тест простой анимации: форма меняет положение");
});

test("review idle timer cancels without rendering and is removed after approval/cancel",async({page})=>{
 await page.evaluate(()=>{
   const set=window.setTimeout.bind(window),clear=window.clearTimeout.bind(window);
   window.setTimeout=(fn,delay,...args)=>{
    if(delay===600000){const id=set(fn,delay,...args);qa.deadline=id;qa.expire=fn;return id;}
    return set(fn,delay,...args);
   };
   window.clearTimeout=id=>{if(id===qa.deadline){qa.timerCleared=true;}return clear(id);};
 });
 await begin(page);
 await page.evaluate(()=>qa.expire());
 await expect(page.locator("#cfStatus")).toContainText("Время проверки истекло");
 await expect(page.locator(".cf-plan-review")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.timerCleared)).toBe(true);
 expect((await data(page)).renders).toBe(0);
 await expect(page.locator("#cfPrompt")).toHaveValue("Тест простой анимации: форма меняет положение");
});
test("unsupported attached audio cannot initiate review and remains selected",async({page})=>{
 await select(page);await page.check("#cfReviewPlan");
 await page.locator("#cfReferences").setInputFiles({name:"narration.wav",mimeType:"audio/wav",buffer:Buffer.from("fixture")});
 await expect(page.locator("#cfReviewPlan")).toBeDisabled();
 await expect(page.locator("#cfReviewPlan")).not.toBeChecked();
 await expect(page.locator("#cfReviewHint")).toContainText("небольшими изображениями");
 await expect(page.locator("#cfRefPreview")).toContainText("narration.wav");
 expect(await data(page)).toEqual({plans:0,renders:0,tools:[],durations:[]});
});
