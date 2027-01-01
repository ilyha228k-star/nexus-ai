const {test,expect}=require("@playwright/test");
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
test.beforeEach(async({page})=>{
 await page.route("https://**",r=>r.abort());
 await page.goto("/");
 await page.locator('[data-view="toolsView"]').click();
 await expect(page.locator("#workspaceFilePath")).toBeVisible();
});
test("concurrent large file writes keep both chunks and do not resurrect a deleted file",async({page})=>{
 const result=await page.evaluate(async()=>{
  const f=await sirenaLargeFileOperation({operation:"create",name:"race.txt"});
  const writes=await Promise.all(["AAA","БББ"].map(content=>sirenaLargeFileOperation({operation:"append",id:f.id,encoding:"utf8",content})));
  const finish=await sirenaLargeFileOperation({operation:"finalize",id:f.id});
  const read=await sirenaLargeFileOperation({operation:"read_text",id:f.id});
  const after=await Promise.allSettled([
    sirenaLargeFileOperation({operation:"delete",id:f.id}),
    sirenaLargeFileOperation({operation:"append",id:f.id,encoding:"utf8",content:"bad"}),
    sirenaLargeFileOperation({operation:"finalize",id:f.id})]);
  const list=await sirenaLargeFileOperation({operation:"list"});
  return {writes,finish,read,after:after.map(x=>x.status),list};
 });
 expect(result.writes.map(x=>x.chunk_index)).toEqual([0,1]);
 expect(result.finish.size).toBe(9);
 expect(result.read.text).toBe("AAAБББ");
 expect(result.after).toEqual(["fulfilled","rejected","rejected"]);
 expect(result.list.files).toEqual([]);
});
test("directory upload preserves nested Unicode paths and ZIP byte-for-byte",async({page})=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),"sirena-folder-"));
 try{
  const root=path.join(dir,"Мой проект");
  await fs.mkdir(path.join(root,"assets"),{recursive:true});
  await fs.writeFile(path.join(root,"index.html"),"<h1>Привет</h1>");
  await fs.writeFile(path.join(root,"assets","данные.bin"),Buffer.from([0,255,3,99]));
  await expect(page.locator("#workspaceUploadFolder")).toBeVisible();
  await page.locator("#workspaceFolderInput").setInputFiles(root);
  await expect(page.locator("#workspaceStatus")).toContainText("Загружено файлов: 2");
  await expect(page.getByRole("button",{name:"Мой проект/index.html",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Мой проект/assets/данные.bin",exact:true})).toBeVisible();
  const zipPromise=page.waitForEvent("download");await page.locator("#workspaceDownloadZip").click();
  const bytes=await fs.readFile(await (await zipPromise).path()),files={};let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50){
   expect(bytes.readUInt16LE(offset+6)&0x800).toBe(0x800);
   const size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28);
   const name=bytes.subarray(offset+30,offset+30+n).toString("utf8"),start=offset+30+n+extra;files[name]=bytes.subarray(start,start+size);offset=start+size;
  }
  expect(files["Мой проект/index.html"].toString()).toBe("<h1>Привет</h1>");
  expect(files["Мой проект/assets/данные.bin"]).toEqual(Buffer.from([0,255,3,99]));
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test("nested stylesheet resolves parent-relative and percent-encoded local image",async({page})=>{
 await page.evaluate(()=>{
  [["site/index.html",'<link rel="stylesheet" href="styles/main.css"><main id="result">Preview</main>'],
   ["site/styles/main.css",'main{background-image:url("../assets/%D0%BC%D0%BE%D1%8F%20%D0%B8%D0%BA%D0%BE%D0%BD%D0%BA%D0%B0.svg")}'],
   ["site/assets/моя иконка.svg",'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>']
  ].forEach(([path,content])=>sirenaWorkspaceOperation({operation:"write",path,content}));
 });
 await page.getByRole("button",{name:"site/index.html",exact:true}).click();
 await page.locator("#workspacePreviewFile").click();
 const frame=page.frameLocator("#workspacePreviewFrame");
 await expect(frame.locator("#result")).toBeVisible();
 expect(await frame.locator("#result").evaluate(e=>getComputedStyle(e).backgroundImage)).toMatch(/^url\("data:image\/svg\+xml;base64,/);
 await expect(page.locator("#workspacePreviewFrame")).toHaveAttribute("sandbox","allow-scripts");
});
test("same account re-entry immediately cancels old Game Test and removes its frame",async({page})=>{
 const result=await page.evaluate(async()=>{
  sirenaWorkspaceOperation({operation:"write",path:"game.html",content:'<button>Test</button><script>requestAnimationFrame(()=>{})</script>'});
  const pending=sirenaWorkspaceTestGame("game.html",[],6000).then(()=>({resolved:true}),e=>({resolved:false,message:e.message}));
  const before=document.querySelector('iframe[title="SIRENA Game Test"]')!==null;
  document.dispatchEvent(new Event("sirena-account-changing"));sirenaWorkspaceEpoch+=2;
  return {before,result:await pending,after:document.querySelector('iframe[title="SIRENA Game Test"]')!==null,screenshot:!!$("workspaceGameScreenshot")};
 });
 expect(result.before).toBe(true);expect(result.result.resolved).toBe(false);expect(result.result.message).toContain("Сессия");expect(result.after).toBe(false);expect(result.screenshot).toBe(false);
});
test("preview disables an existing CDN iframe immediately on opt-out",async({page})=>{
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:"write",path:"cdn.html",content:"<h1>Test</h1>"}));
 await page.getByRole("button",{name:"cdn.html",exact:true}).click();
 await page.locator("#workspacePreviewCdn").check();await page.locator("#workspacePreviewFile").click();
 await expect(page.locator("#workspacePreviewFrame")).toBeVisible();
 await page.locator("#workspacePreviewCdn").uncheck();
 await expect(page.locator("#workspacePreviewFrame")).toHaveCount(0);
});
test("unsafe traversal paths rejected, normal Unicode and punctuation preserved",async({page})=>{
 const result=await page.evaluate(()=>{
  const good=["Мой проект/данные (1).txt","résumé.txt","🙂.txt","name'1.txt"];
  const bad=["../x","a/../b","C:/x","/x","a//b","a\\x","a?b","a\u0000b"];
  return {good:good.map(p=>sirenaWorkspaceValidPath(p)),bad:bad.map(p=>sirenaWorkspaceValidPath(p))};
 });
 expect(result.good.every(Boolean)).toBe(true);expect(result.bad.every(x=>!x)).toBe(true);
});
test("HTML draft preview reflects editor immediately without overwriting saved source",async({page})=>{
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:"write",path:"draft.html",content:"<h1>Saved</h1>"}));
 await page.getByRole("button",{name:"draft.html",exact:true}).click();
 await page.locator("#workspaceFileContent").fill("<h1>Unsaved</h1>");
 await page.locator("#workspacePreviewFile").click();
 await expect(page.frameLocator("#workspacePreviewFrame").getByRole("heading")).toHaveText("Unsaved");
 await expect(page.locator("#workspaceStatus")).toContainText("черновик, не сохранён");
 expect(await page.evaluate(()=>sirenaWorkspaceOperation({operation:"read",path:"draft.html"}).content)).toBe("<h1>Saved</h1>");
 page.once("dialog",d=>d.dismiss());
 await page.locator("#workspaceDownloadFile").click();
 await expect(page.locator("#workspaceFileContent")).toHaveValue("<h1>Unsaved</h1>");
});
test("390px mobile menu reaches Workshop, then saves a real Unicode file without overflow",async({page})=>{
 await page.reload();
 await page.setViewportSize({width:390,height:844});
 // The desktop navigation is intentionally hidden on phones; use the real menu.
 await page.locator("#menuBtn").click();
 await page.locator('[data-view="toolsView"]').click();
 await page.locator("#workspaceFilePath").fill("мобильный файл.txt");
 await page.locator("#workspaceFileContent").fill("Привет с телефона");
 await page.locator("#workspaceSaveFile").click();
 await expect(page.locator("#workspaceStatus")).toContainText("Сохранено мобильный файл.txt");
 const dimensions=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth,editor:$("workspaceFileContent").clientWidth,over:$("sirenaFileWorkspace").scrollWidth>$("sirenaFileWorkspace").clientWidth}));
 expect(dimensions.doc).toBeLessThanOrEqual(dimensions.view+1);expect(dimensions.editor).toBeGreaterThan(245);expect(dimensions.over).toBe(false);
});
test("ordinary preview links cannot navigate to an external page",async({page})=>{
 const requests=[];
 await page.route("http://127.0.0.1:49999/**",route=>{requests.push(route.request().url());return route.fulfill({body:"dummy"});});
 await page.evaluate(()=>sirenaWorkspaceOperation({operation:"write",path:"links.html",content:'<img src="http://127.0.0.1:49999/image"><a id="outside" href="http://127.0.0.1:49999/nav" ping="http://127.0.0.1:49999/ping">External</a><a href="#local">Local</a><h1 id="local">Local target</h1>'}));
 await page.getByRole("button",{name:"links.html",exact:true}).click();await page.locator("#workspacePreviewFile").click();
 const frame=page.frameLocator("#workspacePreviewFrame");
 await expect(frame.locator("#outside")).toHaveAttribute("aria-disabled","true");
 expect(await frame.locator("#outside").getAttribute("href")).toBeNull();
 expect(await frame.locator("#outside").getAttribute("ping")).toBeNull();
 await frame.locator("#outside").click({force:true});
 await expect(frame.getByRole("heading",{name:"Local target"})).toBeVisible();
 await expect(frame.getByText("Local",{exact:true})).toHaveAttribute("href","#local");
 expect(requests).toEqual([]);
});
