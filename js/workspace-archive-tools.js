function sirenaWorkspaceBuildZip(filename,paths){
 const selected=Array.isArray(paths)&&paths.length?paths:sirenaWorkspaceFiles.map(f=>f.path);
 const missing=selected.filter(path=>!sirenaWorkspaceFiles.some(f=>f.path===path));
 if(missing.length)throw new Error("Файлы не найдены: "+missing.slice(0,5).join(", "));
 const unique=[...new Set(selected)],files=unique.map(path=>{const f=sirenaWorkspaceFiles.find(x=>x.path===path);return{name:f.path,source:f.content,encoding:f.encoding||"utf8"};});
 if(!files.length)throw new Error("Workspace пуст — нечего архивировать.");
 const total=files.reduce((sum,file)=>sum+file.source.length,0);if(total>1500000)throw new Error("Размер исходников архива превышает лимит 1,5 млн символов.");
 const blob=sirenaZipBlob(files),name=String(filename||"sirena-project.zip"),url=URL.createObjectURL(blob),root=$("sirenaFileWorkspace");
 let link=$("sirenaAgentZipDownload");if(!link){link=document.createElement("a");link.id="sirenaAgentZipDownload";link.className="option";link.style.cssText="display:inline-flex;margin-top:8px;padding:8px 12px;border:1px solid var(--border);border-radius:10px";root.appendChild(link);}
 if(link.dataset.objectUrl)URL.revokeObjectURL(link.dataset.objectUrl);link.href=url;link.dataset.objectUrl=url;link.download=name;link.textContent="Скачать архив: "+name;link.hidden=false;
 const anchor=document.createElement("a");anchor.href=url;anchor.download=name;anchor.style.display="none";document.body.appendChild(anchor);anchor.click();anchor.remove();
 setSirenaWorkspaceStatus("ZIP собран: "+files.length+" файлов · "+blob.size+" байт. Если загрузка не началась, нажми ссылку ниже.");
 return{success:true,filename:name,files_count:files.length,source_chars:total,archive_bytes:blob.size,download_link_available:true,files:files.map(f=>f.name)};
}

function sirenaExtractArtifacts(message) {
  const extensions = { html:"html", htm:"html", css:"css", js:"js", mjs:"js", javascript:"js", py:"py", python:"py", json:"json", txt:"txt", md:"md", markdown:"md", svg:"svg", xml:"xml", csv:"csv", sql:"sql", ts:"ts", typescript:"ts", c:"c", h:"h", cpp:"cpp", hpp:"hpp", java:"java", kt:"kt", swift:"swift", rs:"rs", go:"go", rb:"rb", php:"php", sh:"sh", bash:"sh", ps1:"ps1", yaml:"yaml", yml:"yml", toml:"toml", ini:"ini", lua:"lua", r:"r", m:"m", mm:"mm", cs:"cs", fs:"fs", dart:"dart", vue:"vue", svelte:"svelte", astro:"astro", graphql:"graphql", proto:"proto", dockerfile:"dockerfile", makefile:"makefile", tex:"tex", ipynb:"ipynb", base64:"base64" };
  const files = [], used = new Set();
  const pattern = /```([a-zA-Z0-9+#.-]+)[ \t]*([^\r\n]*)\r?\n([\s\S]*?)```/g;
  let match, total = 0;
  while ((match = pattern.exec(String(message))) && files.length < 12) {
    const ext = extensions[match[1].toLowerCase()];
    if (!ext) continue;
    const source = match[3].trim();
    if (!source || source.length > 500000) continue;
    let name = match[2].trim().replace(/^filename\s*=\s*/i, "");
    if (!name || !/^[a-zA-Z0-9._/-]+$/.test(name) || name.startsWith("/") || name.split("/").some(part => !part || part === "." || part === "..")) name = "sirena-file-" + (files.length + 1) + "." + ext;
    if (!name.includes(".")) name += "." + ext;
    if (used.has(name.toLowerCase())) name = name.replace(/(\.[^.]+)?$/, "-" + (files.length + 1) + "$1");
    used.add(name.toLowerCase());
    total += source.length;
    if (total > 1500000) break;
    files.push({ name, source, ext, encoding:match[1].toLowerCase()==="base64"?"base64":"utf8", mime_type:sirenaMimeForName(name) });
  }
  return files;
}

function sirenaZipBlob(files) {
  const enc = new TextEncoder();
  const table = sirenaZipBlob.table || (sirenaZipBlob.table = (() => {
    const t = new Uint32Array(256);
    for (let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}
    return t;
  })());
  const crc32 = bytes => { let c=0xFFFFFFFF; for(const b of bytes)c=table[(c^b)&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; };
  const chunks=[], dirs=[]; let offset=0;
  const now=new Date(), time=(now.getHours()<<11)|(now.getMinutes()<<5)|Math.floor(now.getSeconds()/2);
  const date=((Math.max(1980,now.getFullYear())-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  const p16=(v,o,n)=>v.setUint16(o,n,true), p32=(v,o,n)=>v.setUint32(o,n>>>0,true);
  for(const file of files){
    const name=enc.encode(file.name), data=file.encoding==="base64"?sirenaBase64ToBytes(file.source):enc.encode(file.source), crc=crc32(data);
    const local=new Uint8Array(30+name.length), lv=new DataView(local.buffer);
    p32(lv,0,0x04034b50);p16(lv,4,20);p16(lv,6,0x0800);p16(lv,8,0);p16(lv,10,time);p16(lv,12,date);
    p32(lv,14,crc);p32(lv,18,data.length);p32(lv,22,data.length);p16(lv,26,name.length);p16(lv,28,0);local.set(name,30);
    chunks.push(local,data);
    const dir=new Uint8Array(46+name.length),dv=new DataView(dir.buffer);
    p32(dv,0,0x02014b50);p16(dv,4,20);p16(dv,6,20);p16(dv,8,0x0800);p16(dv,10,0);
    p16(dv,12,time);p16(dv,14,date);p32(dv,16,crc);p32(dv,20,data.length);p32(dv,24,data.length);
    p16(dv,28,name.length);p16(dv,30,0);p16(dv,32,0);p16(dv,34,0);p32(dv,36,0);p32(dv,42,offset);
    dir.set(name,46);dirs.push(dir);offset+=local.length+data.length;
  }
  const dirSize=dirs.reduce((n,d)=>n+d.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
  p32(ev,0,0x06054b50);p16(ev,4,0);p16(ev,6,0);p16(ev,8,files.length);p16(ev,10,files.length);
  p32(ev,12,dirSize);p32(ev,16,offset);p16(ev,20,0);
  return new Blob([...chunks,...dirs,end],{type:"application/zip"});
}
