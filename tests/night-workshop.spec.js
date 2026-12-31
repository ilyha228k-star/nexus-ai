const {test,expect}=require("@playwright/test");
const fs=require("node:fs/promises");
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.locator('[data-view="toolsView"]').click();
 await expect(page.locator("#workspaceFilePath")).toBeVisible();
});
test("empty file, larger text edit, selection and guest reload",async({page})=>{
 await page.getByRole("textbox",{name:"Путь файла"}).fill("src/empty.txt");
 await page.locator("#workspaceSaveFile").click();
 await expect(page.getByRole("button",{name:"src/empty.txt"})).toHaveAttribute("aria-pressed","true");
 const body="текст".repeat(3000);
 await page.locator("#workspaceFileContent").fill(body);
 await page.locator("#workspaceFileContent").press("Control+s");
 await expect(page.locator("#workspaceStatus")).toContainText("15000");
 await page.reload();
 await page.locator('[data-view="toolsView"]').click();
 await page.getByRole("button",{name:"src/empty.txt"}).click();
 await expect(page.locator("#workspaceFileContent")).toHaveValue(body);
});
test("uploads preserve text and binary, rejected mutation is atomic, ZIP preserves bytes",async({page})=>{
 await page.locator("#workspaceUploadInput").setInputFiles([
  {name:"hello.txt",mimeType:"text/plain",buffer:Buffer.from("Привет!".repeat(2200))},
  {name:"binary.bin",mimeType:"application/octet-stream",buffer:Buffer.from([0,255,77,3])}
 ]);
 await expect(page.locator("#workspaceStatus")).toContainText("Загружено файлов: 2");
 await page.getByRole("button",{name:"binary.bin"}).click();
 await expect(page.locator("#workspaceFileContent")).toHaveAttribute("readonly","");
 const dl=page.waitForEvent("download");await page.locator("#workspaceDownloadFile").click();
 expect(await fs.readFile(await (await dl).path())).toEqual(Buffer.from([0,255,77,3]));
 const result=await page.evaluate(()=>{try{sirenaWorkspaceOperation({operation:"write",path:"huge.txt",content:"x".repeat(299999)},{ui:true});}catch(e){}return sirenaWorkspaceOperation({operation:"list"}).files.map(f=>f.path);});
 expect(result).toEqual(["hello.txt","binary.bin"]);
 const zipPromise=page.waitForEvent("download");await page.locator("#workspaceDownloadZip").click();
 const bytes=await fs.readFile(await (await zipPromise).path());
 let offset=0,files={};while(bytes.readUInt32LE(offset)===0x04034b50){const size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),name=bytes.subarray(offset+30,offset+30+n).toString();const start=offset+30+n+extra;files[name]=bytes.subarray(start,start+size);offset=start+size;}
 expect(files["binary.bin"]).toEqual(Buffer.from([0,255,77,3]));expect(files["hello.txt"].toString()).toBe("Привет!".repeat(2200));
});
test("HTML preview runs relative local script exactly once in sandbox",async({page})=>{
 await page.evaluate(()=>{
  const write=(path,content)=>sirenaWorkspaceOperation({operation:"write",path,content});
  write("site/index.html",'<h1 id="result">Start</h1><script src="js/main.js"></script>');
  write("site/js/main.js",'document.querySelector("#result").textContent="Works";document.body.dataset.count=String(Number(document.body.dataset.count||0)+1);try {parent.document.body.dataset.compromised="yes"}catch(e){}');
  write("site/other.js",'document.querySelector("#result").textContent="Wrong"');
 });
 await page.getByRole("button",{name:"site/index.html"}).click();
 await page.locator("#workspacePreviewFile").click();
 await expect(page.locator("#workspacePreviewFrame")).toHaveAttribute("sandbox","allow-scripts");
 const frame=page.frameLocator("#workspacePreviewFrame");
 await expect(frame.locator("#result")).toHaveText("Works");
 await expect(frame.locator("body")).toHaveAttribute("data-count","1");
 expect(await page.locator("body").getAttribute("data-compromised")).toBeNull();
});
test("CDN preview requires explicit opt-in and stays sandboxed",async({page})=>{
 await page.route("https://cdn.jsdelivr.net/npm/test-fixture.js",r=>r.fulfill({contentType:"text/javascript",body:'document.querySelector("#result").textContent="CDN loaded"'}));
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:"write",path:"cdn.html",content:'<h1 id="result">Default</h1><script src="https://cdn.jsdelivr.net/npm/test-fixture.js"></script>'}));
 await page.getByRole("button",{name:"cdn.html"}).click();
 await page.locator("#workspacePreviewFile").click();
 await expect(page.frameLocator("#workspacePreviewFrame").locator("#result")).toHaveText("Default");
 await page.locator("#workspacePreviewCdn").check();
 await page.locator("#workspacePreviewFile").click();
 await expect(page.frameLocator("#workspacePreviewFrame").locator("#result")).toHaveText("CDN loaded");
 await expect(page.locator("#workspacePreviewFrame")).toHaveAttribute("sandbox","allow-scripts");
});

test("mobile editor keeps a draft until discard is confirmed and guards stale writes",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{
  sirenaWorkspaceOperation({operation:"write",path:"a.txt",content:"original"});
  sirenaWorkspaceOperation({operation:"write",path:"b.txt",content:"other"});
 });
 await page.getByRole("button",{name:"a.txt",exact:true}).click();
 await page.locator("#workspaceFileContent").fill("draft");
 page.once("dialog",d=>d.dismiss());
 await page.getByRole("button",{name:"b.txt",exact:true}).click();
 await expect(page.locator("#workspaceFileContent")).toHaveValue("draft");
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:"write",path:"a.txt",content:"agent change"}));
 page.once("dialog",d=>d.dismiss());
 await page.locator("#workspaceSaveFile").click();
 expect(await page.evaluate(()=>sirenaWorkspaceOperation({operation:"read",path:"a.txt"}).content)).toBe("agent change");
 await expect(page.locator("#workspaceFileContent")).toHaveValue("draft");
 page.once("dialog",d=>d.accept());
 await page.locator("#workspaceSaveFile").click();
 expect(await page.evaluate(()=>sirenaWorkspaceOperation({operation:"read",path:"a.txt"}).content)).toBe("draft");
 await page.getByRole("button",{name:"b.txt",exact:true}).click();
 await expect(page.locator("#workspaceFileContent")).toHaveValue("other");
});

test("same-account re-entry cannot finish an old file chooser upload",async({page})=>{
 const result=await page.evaluate(async()=>{
  const input=$("workspaceUploadInput");
  let finish;
  const bytes=new Promise(resolve=>{finish=resolve});
  const fake={name:"old.txt",size:4,type:"text/plain",arrayBuffer:()=>bytes};
  const upload=input.onchange({target:{files:[fake],value:"old.txt"}});
  document.dispatchEvent(new Event("sirena-account-changing"));
  sirenaWorkspaceEpoch++;
  sirenaWorkspaceEpoch++;
  finish(new TextEncoder().encode("old").buffer);
  await upload;
  return {files:sirenaWorkspaceFiles.map(x=>x.path),disabled:$("workspaceUploadFile").disabled};
 });
 expect(result.files).not.toContain("old.txt");
 expect(result.disabled).toBe(false);
});
