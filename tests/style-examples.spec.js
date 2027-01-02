const {test,expect}=require("@playwright/test");
const rows=[
 ["Roblox Story Shorts","Two players pass a book in a park."],
 ["POV Story Shorts","3D POV: нажимаю выключатель, включается лампа в офисе."],
 ["2D Cartoon Animation","Пеликан смотрит на прыгающий мяч и радуется на улице."],
 ["Toon Stories","На голову человека падает шляпа."],
 ["Motivational Stick Figures","A stick figure takes two small steps and celebrates."],
 ["3D Explainer","Покажи как работает ручной поршневой водяной насос в разрезе."],
 ["3D Render Animation","Пять цветных шариков катятся по замкнутой круглой дорожке в зацикленной залипательной анимации."],
 ["Geo Explainer","Маршрут: Кишинёв → Париж"],
 ["Ricks Clips Style","Человек машет рукой на улице."],
 ["Kinetic Typography",'Show exactly "Make room." then "Think further." in a bold typography animation.'],
 ["SaaS / Keynote Motion","Screen “Choose a plan”, tap “Basic”, screen “Review”, tap “Confirm”, result “Done”."],
 ["App Promos","Экран «Задачи», нажми «Далее», экран «Проверка», нажми «Ок», результат «Готово»."]
];
async function openStyle(page,style){
 await page.locator("#cfOpenStyles").click();await page.locator("#cfSearch").fill(style);
 await page.locator("#cfStyleGrid .cf-style-card").click();
}
async function openExample(page){
 await expect(page.locator("#cfExamplePanel")).toBeHidden();
 await page.locator("#cfExampleOpen").click();await expect(page.locator("#cfExamplePanel")).toBeVisible();
}
const form=page=>page.evaluate(()=>({
 prompt:document.getElementById("cfPrompt").value,
 style:document.getElementById("cfStyleButtonLabel").textContent,
 duration:document.getElementById("cfDuration").value,
 format:document.getElementById("cfFormat").value,
 quality:document.getElementById("cfQuality").value,
 voice:document.getElementById("cfVoice").checked,captions:document.getElementById("cfCaptions").checked,
 review:document.getElementById("cfReviewPlan").checked,speech:document.getElementById("cfSuggestSpeech").checked,
 provider:getSelectedProvider(),refs:document.querySelectorAll("#cfRefPreview .cf-ref-item").length
}));
test.beforeEach(async({page})=>{
 // Deterministic, local metadata only. Never enable hidden provider controls
 // against an in-flight failure response; exercise the real settings picker.
 await page.addInitScript(()=>{
  const original=fetch.bind(window);
  window.fetch=(url,...args)=>String(url).endsWith("/providers")
   ? Promise.resolve(new Response(JSON.stringify({providers:["qwen","kimi-k31","glm53-flash","glm53-free"].map(id=>({id,configured:true,experimental:id!=="qwen"}))})))
   : original(url,...args);
 });
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.evaluate(()=>{
  settings.motion="off";showView("animationsView");window.exampleQa={plans:0,renders:0,copied:[]};
  window.requestSirenaChatApi=async()=>{exampleQa.plans++;throw Error("Unexpected inference from sample UI");};
  window.runSirenaVideoRender=async()=>{exampleQa.renders++;throw Error("Unexpected render from sample UI");};
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>exampleQa.copied.push(text)}});
 });
});
test("all 12 contextual examples open closed-by-default, display exact prompts/settings and insert only explicitly",async({page})=>{
 test.setTimeout(120000);
 await page.setViewportSize({width:390,height:844});
 const assets=[];page.on("request",r=>{if(/sirena-geo-map\.js|three\.module|natural-earth|sirena-ru-tts-manifest|ffmpeg-core/i.test(r.url()))assets.push(r.url());});
 const newerStick=await page.evaluate(()=>typeof sirenaStickProgressIntent==="function");
 for(const [style,oldPrompt] of rows){
  const exact=style==="Motivational Stick Figures"&&newerStick?"Два схематичных человечка строят башню: один медлит, второй складывает два кубика.":oldPrompt;
  await page.locator("#cfPrompt").fill("");await page.selectOption("#cfDuration","30 секунд");
  await page.selectOption("#cfFormat","1:1");await page.selectOption("#cfQuality","hd30");await page.check("#cfVoice");await page.check("#cfCaptions");
  await openStyle(page,style);const before=await form(page);await openExample(page);
  await expect(page.locator("#cfExampleText")).toHaveValue(exact);
  await expect(page.locator("#cfExampleSettings")).toContainText("5 сек · 9:16 · качество Auto · без аудио");
  await expect(page.locator("#cfExampleSettings")).toContainText(style==="Geo Explainer"?"субтитры вкл":"субтитры выкл");
  if(style==="Geo Explainer"){await expect(page.locator("#cfExampleEvidence")).toContainText("без AI");await expect(page.locator("#cfExampleEvidence")).toContainText("по прямой");}
  else if(style==="Motivational Stick Figures"&&!newerStick){await expect(page.locator("#cfExampleEvidence")).toContainText("компонент");}
  else if(["Kinetic Typography","App Promos"].includes(style)){
   await expect(page.locator("#cfExampleEvidence")).toContainText("Проверен локальный MP4");
   await expect(page.locator("#cfExampleEvidence")).toContainText("тестовый план модели");
  }else await expect(page.locator("#cfExampleEvidence")).toContainText("тестовый план");
  expect(await form(page)).toEqual(before);
  await page.locator("#cfExampleApply").click();await expect(page.locator("#cfExamplePanel")).toBeHidden();
  expect(await form(page)).toEqual({...before,prompt:exact,duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:style==="Geo Explainer",review:false,speech:false});
 }
 expect(await page.evaluate(()=>exampleQa)).toEqual({plans:0,renders:0,copied:[]});expect(assets).toEqual([]);
});
test("copy-only with nonempty draft and actual image reference; exact source/settings retained at 320px",async({page})=>{
 await page.setViewportSize({width:320,height:680});await openStyle(page,"Roblox Story Shorts");
 await page.locator("#cfPrompt").fill("Моя собственная идея");await page.selectOption("#cfFormat","16:9");
 const before=await form(page);await openExample(page);
 await expect(page.locator("#cfExampleApply")).toBeDisabled();await expect(page.locator("#cfExampleStatus")).toContainText("Черновик");
 await page.locator("#cfExampleCopy").click();await expect(page.locator("#cfExampleStatus")).toContainText("скопирован");
 expect(await form(page)).toEqual(before);
 expect(await page.evaluate(()=>exampleQa.copied)).toEqual([rows[0][1]]);
 const layout=await page.locator("#cfExamplePanel").evaluate(n=>({scroll:n.scrollWidth,width:n.clientWidth}));
 expect(layout.scroll).toBeLessThanOrEqual(layout.width+1);
 await page.locator("#cfPrompt").fill("");await expect(page.locator("#cfExampleApply")).toBeEnabled();
 await page.locator("#cfReferences").setInputFiles({name:"reference.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8JkAAAAASUVORK5CYII=","base64")});
 await expect(page.locator("#cfExampleApply")).toBeDisabled();const refForm=await form(page);
 await page.locator("#cfExampleCopy").click();expect(await form(page)).toEqual(refForm);
 await page.locator("[data-anim-suggest]").first().click();expect(await form(page)).toEqual(refForm);
 expect(await page.evaluate(()=>exampleQa.plans)).toBe(0);
 await expect(page.locator("#cfRefPreview")).toContainText("reference.png");
});
test("existing four quick starts preserve draft/ref/settings, still insert familiar prompt when empty",async({page})=>{
 await page.locator("#cfPrompt").fill("Не заменять");await openStyle(page,"Geo Explainer");await page.selectOption("#cfDuration","15 секунд");await page.selectOption("#cfQuality","hd30");
 const before=await form(page);const chips=page.locator("[data-anim-suggest]");await expect(chips).toHaveCount(4);
 for(let i=0;i<4;i++){await chips.nth(i).click();expect(await form(page)).toEqual(before);}
 await expect(page.locator("#cfStatus")).toContainText("не заменил");
 await page.locator("#cfPrompt").fill("");
 const recipe=await chips.nth(1).getAttribute("data-anim-suggest");
 await chips.nth(1).click();const after=await form(page);
 expect(after.prompt).toBe(recipe);expect(after.style).toBe("2D Cartoon Animation");expect(after.duration).toBe("15 секунд");expect(after.quality).toBe("hd30");
 expect(await page.evaluate(()=>exampleQa.plans)).toBe(0);
});
test("experimental-provider guard never mutates selection; local Geo works without AI, other examples copy-only",async({page})=>{
 await openStyle(page,"3D Explainer");
 await page.evaluate(()=>showView("settingsView"));
 await page.locator('[data-settings-tab="models"], [data-settings-target="models"], [data-settings-page="models"]').first().click();
 await expect(page.locator("#settingsProvider")).toBeVisible();
 await expect(page.locator('#settingsProvider option[value="kimi-k31"]')).toBeEnabled();
 await page.locator("#settingsProvider").selectOption("kimi-k31");
 await expect.poll(()=>page.evaluate(()=>getSelectedProvider())).toBe("kimi-k31");
 await page.evaluate(()=>showView("animationsView"));
 await openExample(page);await expect(page.locator("#cfExampleApply")).toBeDisabled();await expect(page.locator("#cfExampleStatus")).toContainText("Auto или Qwen");
 expect((await form(page)).provider).toBe("kimi-k31");
 await openStyle(page,"Geo Explainer");await openExample(page);await expect(page.locator("#cfExampleApply")).toBeEnabled();
 await page.locator("#cfExampleApply").click();expect((await form(page)).provider).toBe("kimi-k31");
 expect(await page.evaluate(()=>exampleQa.plans)).toBe(0);
});
test("view and account boundaries close panel, old style example cannot apply after reset",async({page})=>{
 await openStyle(page,"Kinetic Typography");await openExample(page);
 await page.evaluate(()=>showView("settingsView"));await page.evaluate(()=>showView("animationsView"));
 await expect(page.locator("#cfExamplePanel")).toBeHidden();
 await openExample(page);await page.evaluate(()=>document.dispatchEvent(new Event("sirena-account-changing")));
 await expect(page.locator("#cfExamplePanel")).toBeHidden();await expect(page.locator("#cfExampleText")).toHaveValue("");
 await expect(page.locator("#cfExampleOpen")).toBeHidden();expect((await form(page)).prompt).toBe("");
 expect(await page.evaluate(()=>exampleQa.plans)).toBe(0);
});
test("active run allows reading/copying only, no second planner or form mutation",async({page})=>{
 await openStyle(page,"2D Cartoon Animation");await page.locator("#cfPrompt").fill("Моя идея активного запуска");
 await page.evaluate(()=>{window.requestSirenaChatApi=async()=>{exampleQa.plans++;return new Promise(()=>{});};});
 await page.locator("#cfCreate").click();await expect.poll(()=>page.evaluate(()=>exampleQa.plans)).toBe(1);
 await openExample(page);await expect(page.locator("#cfExampleApply")).toBeDisabled();await expect(page.locator("#cfExampleStatus")).toContainText("завершения задачи");
 const before=await form(page);await page.locator("#cfExampleCopy").click();expect(await form(page)).toEqual(before);
 expect(await page.evaluate(()=>exampleQa.plans)).toBe(1);await page.locator("#cfCreate").click();
});
