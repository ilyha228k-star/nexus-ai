"use strict";

function renderHistory() {
  const container = $("chatHistory");
  const query = $("chatSearch").value.toLowerCase().trim();

  container.innerHTML = "";

  const filtered = chats
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter(chat =>
      chat.title.toLowerCase().includes(query) ||
      chat.messages.some(message =>
        message.text.toLowerCase().includes(query)
      )
    );

  if (!filtered.length) {
    container.innerHTML =
      '<div class="history-empty">Чаты не найдены</div>';
    return;
  }

  filtered.forEach(chat => {
    const button = document.createElement("button");
    button.className = "history-item";
    if (chat.id === currentChatId) {
      button.classList.add("active");
    }

    button.textContent = chat.title;
    button.title = chat.title;
    button.addEventListener("click", () => openChat(chat.id));

    container.appendChild(button);
  });
}

$("chatSearch").addEventListener("input", renderHistory);
  function resizePrompt() {
  const prompt = $("prompt");

  prompt.style.height = "35px";

  const height = Math.min(prompt.scrollHeight, 140);
  prompt.style.height = height + "px";

  prompt.style.overflowY =
    prompt.scrollHeight > 140 ? "auto" : "hidden";
}

$("prompt").addEventListener("input", resizePrompt);
resizePrompt();
  function openChat(id) {
  const chat = chats.find(c => c.id === id);
  if (!chat) return;

  currentChatId = id;
  $("chat").innerHTML = "";

  chat.messages.forEach((message, index) => {
    addMessage(message.role, message.text, false, message.provider ? message : null, [], index);
  });

  $("hero").style.display = "none";
  $("agents")?.style && ($("agents").style.display = "none");
  $("agentTitle")?.style && ($("agentTitle").style.display = "none");
  $("suggestions").style.display = "none";

  $("pageName").textContent = chat.title;
  renderHistory();
  showView("chatView");
          }
/* =========================
   THEME
========================= */

function updateSelectedButtons() {
  document.querySelectorAll("[data-theme]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.theme === settings.theme
    );
  });

  document.querySelectorAll("[data-color]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.color === settings.color
    );
  });

  document.querySelectorAll("[data-effect]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.effect === settings.effect
    );
  });

  document.querySelectorAll("[data-motion]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.motion === settings.motion
    );
  });

  if ($("intensity")) $("intensity").value = settings.intensity;
  if ($("uiRadius")) $("uiRadius").value = settings.uiRadius ?? defaults.uiRadius;
  if ($("fontScale")) $("fontScale").value = settings.fontScale ?? defaults.fontScale;
  if ($("intensityValue")) $("intensityValue").textContent = settings.intensity + "%";
  if ($("radiusValue")) $("radiusValue").textContent = (settings.uiRadius ?? defaults.uiRadius) + " px";
  if ($("fontScaleValue")) $("fontScaleValue").textContent = (settings.fontScale ?? defaults.fontScale) + "%";
  document.querySelectorAll("[data-density]").forEach(button => button.classList.toggle("selected", button.dataset.density === settings.uiDensity));
  ["responseStyle","responseTone","responseLanguage"].forEach(id => { if ($(id)) $(id).value = settings[id] || defaults[id]; });
  if ($("useEmoji")) $("useEmoji").checked = !!settings.useEmoji;
  if ($("multiIntroMotion")) $("multiIntroMotion").checked = settings.multiIntroAnimation !== false;
  ["answerFormat","technicalDepth"].forEach(id => { if ($(id)) $(id).value = settings[id] || defaults[id]; });
  if ($("creativity")) $("creativity").value = settings.creativity ?? defaults.creativity;
  if ($("creativityValue")) $("creativityValue").textContent = (settings.creativity ?? defaults.creativity) + "%";
  if ($("enterToSend")) $("enterToSend").checked = settings.enterToSend !== false;
}

function applyTheme() {
  const selectedColor = colors[settings.color] || colors.red;
  const [accent, accent2] = selectedColor;

  const themes = {
    liquid: ["#101010", "#191919", "#242424"],
    frost: ["#151719", "#202326", "#2b3034"],
    darkglass: ["#0c0c0d", "#171719", "#222225"],
    pureblack: ["#000000", "#090909", "#151515"]
  };

  const theme = themes[settings.theme] || themes.liquid;

  document.documentElement.style.setProperty("--bg", theme[0]);
  document.documentElement.style.setProperty("--panel", theme[1]);
  document.documentElement.style.setProperty("--panel2", theme[2]);
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent2", accent2);

  const rgb = parseInt(accent.slice(1), 16);
  const r = (rgb >> 16) & 255;
  const g = (rgb >> 8) & 255;
  const b = rgb & 255;

  document.documentElement.style.setProperty(
    "--glow",
    `rgba(${r},${g},${b},.25)`
  );

  document.body.classList.toggle("no-motion", settings.motion === "off");
  document.body.classList.toggle("no-multi-intro", settings.multiIntroAnimation === false);
  document.documentElement.style.setProperty("--ui-radius", (Number(settings.uiRadius) || 22) + "px");
  document.documentElement.style.setProperty("--font-scale", (Number(settings.fontScale) || 100) / 100);
  document.body.classList.toggle("compact-ui", settings.uiDensity === "compact");
  updateSelectedButtons();
  saveSettings();
}

/* =========================
   NAVIGATION
========================= */

function showView(viewId) {
  if (typeof viewId !== "string" || !$(viewId)) return;
  document.querySelectorAll(".view").forEach(view => {
    view.classList.toggle("active", view.id === viewId);
  });
  document.body.classList.toggle("origin-mode", viewId.startsWith("origin"));
  if(viewId.startsWith("origin")) originSetTab(viewId);

  document.querySelectorAll(".nav-btn").forEach(button => {
    const isMultiAiButton = button.id === "sidebarMultiAi";
    const isChatButton = button.dataset.view === "chatView";
    const active = isMultiAiButton
      ? viewId === "chatView" && multiAiMode
      : button.dataset.view === viewId && !(isChatButton && multiAiMode);
    button.classList.toggle("active", active);
  });

  const names = {
    chatView: "Новый чат",
    toolsView: "Инструменты",
    originView: "Создай свою ИИ",
    originModelsView: "Мои модели",
    originAnalyticsView: "Аналитика",
    originChatView: "Чат с моей ИИ",
    settingsView: "Настройки",
    memoryView: "Долговременная память",
    extensionsView: "Навыки и плагины",
    mcpHubView: "MCP Hub",
    animationsView: "Animations"
  };

  $("pageName").textContent = names[viewId] || "SIRENA AI";

document.querySelector(".composer").style.display =
  viewId === "chatView" ? "flex" : "none";

document.querySelector(".footer").style.display =
  viewId === "chatView" ? "block" : "none";

$("sidebar").classList.remove("open");
  }
document.querySelectorAll(".nav-btn[data-view]").forEach(button => {
  button.addEventListener("click", () => {
    showView(button.dataset.view);
  });
});
$("menuBtn").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});
document.addEventListener("click", event => {
  const sidebar = $("sidebar");
  const menuBtn = $("menuBtn");

  if (
    sidebar.classList.contains("open") &&
    !sidebar.contains(event.target) &&
    !menuBtn.contains(event.target)
  ) {
    sidebar.classList.remove("open");
  }
});
/* =========================
   CHAT MESSAGES
========================= */

/* ===== Smart Router: выбор провайдера и подпись под ответом ===== */
const PROVIDER_LABELS = {
  qwen: "Qwen · координатор",
  groq: "GPT-OSS 120B · Groq",
  openrouter: "OpenRouter Free",
  gemini: "Gemini",
  groq20: "GPT-OSS 20B · Groq",
  cohere: "North Mini Code · Cohere",
  flint: "Flint 1.1",
  nemotron: "Nemotron 3 Ultra",
  muse: "Nemotron 3.5 Lightning"
};

function getSelectedProvider() {
  const el = $("providerSelect");
  const v = el ? el.value : "auto";
  return ["groq", "qwen", "groq20", "openrouter", "flint", "nemotron", "muse", "cohere", "gemini"].includes(v) ? v : "auto";
}

function providerTagText(meta) {
  const name = PROVIDER_LABELS[meta.provider] || meta.provider;
  let text = "via " + name;
  if (meta.model) text += " · " + meta.model;
  if (meta.fallback_from) {
    text += " · резерв после " + (PROVIDER_LABELS[meta.fallback_from] || meta.fallback_from);
  }
  return text;
}

function setProviderOption(value, enabled, note) {
  const el = $("providerSelect");
  if (!el) return;
  const opt = Array.from(el.options).find(o => o.value === value);
  if (!opt) return;
  opt.disabled = !enabled;
  opt.textContent = PROVIDER_LABELS[value] + (note ? " (" + note + ")" : "");
  if (!enabled && el.value === value) el.value = "auto";
}

async function loadProviders() {
  const el = $("providerSelect");
  if (!el) return;

  try {
    const saved = localStorage.getItem("nexus_provider");
    if (["auto", "groq", "qwen", "groq20", "openrouter", "flint", "nemotron", "muse", "cohere", "gemini"].includes(saved)) {
      el.value = saved;
    }
  } catch (e) {}

  try {
    const response = await fetch(API_BASE + "/providers");
    if (!response.ok) throw new Error("providers " + response.status);
    const data = await response.json();
    const byId = {};
    (data.providers || []).forEach(p => { byId[p.id] = p; });

    ["groq", "qwen", "groq20", "openrouter", "flint", "nemotron", "muse", "cohere", "gemini"].forEach(id => {
      const p = byId[id];
      if (!p || !p.configured) {
        setProviderOption(id, false, "нет ключа");
      } else if (p.key_valid === false) {
        setProviderOption(id, false, "ключ недействителен");
      } else {
        setProviderOption(id, true, "");
      }
    });
  } catch (e) {
    console.warn("SIRENA providers:", e);
    ["groq", "qwen", "groq20", "openrouter", "flint", "nemotron", "muse", "cohere", "gemini"].forEach(id => {
      setProviderOption(id, false, "недоступно");
    });
  }

  updateProviderPicker();
                          }

$("providerSelect").addEventListener("change", () => {
  try {
    localStorage.setItem("nexus_provider", getSelectedProvider());
updateProviderPicker();
  } catch (e) {}
});

const providerPicker = $("providerPicker");
const providerTrigger = $("providerTrigger");
const providerMenu = $("providerMenu");
const providerCurrent = $("providerCurrent");

function updateProviderPicker() {
  const select = $("providerSelect");
  const current = select.options[select.selectedIndex];

  providerCurrent.textContent =
    select.value === "auto" ? "Auto" : current.textContent;

  document.querySelectorAll(".provider-item").forEach(item => {
    const option = Array.from(select.options)
      .find(o => o.value === item.dataset.provider);

    item.disabled = !option || option.disabled;
    item.classList.toggle(
      "selected",
      item.dataset.provider === select.value
    );
  });
}

function closeProviderMenu() {
  providerPicker.classList.remove("open");

  setTimeout(() => {
    if (!providerPicker.classList.contains("open")) {
      providerMenu.hidden = true;
    }
  }, 180);
}

providerTrigger.addEventListener("click", () => {
  if (providerMenu.hidden) {
    
    providerMenu.hidden = false;
    providerMenu.style.display = "block";

    providerMenu.offsetHeight;
    providerPicker.classList.add("open");
    
  } else {
    closeProviderMenu();
  }
});

document.querySelectorAll(".provider-item").forEach(item => {
  item.addEventListener("click", () => {
    const select = $("providerSelect");
    const option = Array.from(select.options)
      .find(o => o.value === item.dataset.provider);

    if (!option || option.disabled) return;

    select.value = item.dataset.provider;
    select.dispatchEvent(new Event("change"));

    closeProviderMenu();
    updateProviderPicker();
  });
});

document.addEventListener("click", event => {
  if (!providerPicker.contains(event.target) && !providerMenu.hidden) {
    closeProviderMenu();
  }
});
updateProviderPicker();
const thinkingPicker = $("thinkingPicker");
const thinkingTrigger = $("thinkingTrigger");
const thinkingMenu = $("thinkingMenu");
const thinkingCurrent = $("thinkingCurrent");
const thinkingSelect = $("thinkingLevel");

const THINKING_LABELS = {
  low: "Низкий",
  medium: "Средний",
  high: "Высокий"
};

function updateThinkingPicker() {
  thinkingCurrent.textContent =
    THINKING_LABELS[thinkingSelect.value] || "Средний";

  document.querySelectorAll(".thinking-item").forEach(item => {
    item.classList.toggle(
      "selected",
      item.dataset.level === thinkingSelect.value
    );
  });
}

function closeThinkingMenu() {
  thinkingPicker.classList.remove("open");

  setTimeout(() => {
    if (!thinkingPicker.classList.contains("open")) {
      thinkingMenu.hidden = true;
    }
  }, 180);
}

thinkingTrigger.addEventListener("click", () => {
  if (thinkingMenu.hidden) {
    thinkingMenu.hidden = false;
    thinkingMenu.style.display = "block";

    thinkingMenu.offsetHeight;
    thinkingPicker.classList.add("open");
  } else {
    closeThinkingMenu();
  }
});

document.querySelectorAll(".thinking-item").forEach(item => {
  item.addEventListener("click", () => {
    thinkingSelect.value = item.dataset.level;
    thinkingSelect.dispatchEvent(new Event("change"));

    updateThinkingPicker();
    closeThinkingMenu();
  });
});

thinkingSelect.addEventListener("change", updateThinkingPicker);

document.addEventListener("click", event => {
  if (
    !thinkingPicker.contains(event.target) &&
    !thinkingMenu.hidden
  ) {
    closeThinkingMenu();
  }
});

updateThinkingPicker();

function sirenaMimeForName(name){const ext=String(name||"").split(".").pop().toLowerCase(),types={pdf:"application/pdf",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",webp:"image/webp",svg:"image/svg+xml",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",mp4:"video/mp4",webm:"video/webm",zip:"application/zip",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",json:"application/json",html:"text/html",css:"text/css",js:"text/javascript",txt:"text/plain",csv:"text/csv"};return types[ext]||"application/octet-stream";}
function sirenaBase64ToBytes(value){const clean=String(value||"").replace(/\\s/g,"");if(!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)||clean.length%4!==0)throw Error("Некорректные base64-данные.");const raw=atob(clean),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;}
const SIRENA_LARGE_DB="sirena_large_file_store_v1",SIRENA_LARGE_MAX_FILE=1024*1024*1024,SIRENA_LARGE_CHUNK=4096;
let sirenaLargeDbPromise=null;
function sirenaLargeDb(){if(sirenaLargeDbPromise)return sirenaLargeDbPromise;sirenaLargeDbPromise=new Promise((resolve,reject)=>{if(!("indexedDB" in window)){reject(Error("IndexedDB не поддерживается этим браузером."));return;}const req=indexedDB.open(SIRENA_LARGE_DB,2);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("files")){const store=db.createObjectStore("files",{keyPath:"id"});store.createIndex("name","name",{unique:false});}if(!db.objectStoreNames.contains("chunks")){const chunks=db.createObjectStore("chunks",{keyPath:"key"});chunks.createIndex("fileId","fileId",{unique:false});}};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error("Не удалось открыть локальное хранилище."));});return sirenaLargeDbPromise;}
async function sirenaLargeFileOperation(args){
 const op=String(args.operation||"list").toLowerCase(),db=await sirenaLargeDb(),filesStore="files",chunksStore="chunks";
 const request=(store,method,value)=>new Promise((resolve,reject)=>{const tx=db.transaction(store,method==="get"||method==="getAll"?"readonly":"readwrite"),s=tx.objectStore(store),r=method==="get"?s.get(value):method==="getAll"?s.getAll():method==="put"?s.put(value):s.delete(value);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 const getFile=id=>request(filesStore,"get",id);
 const all=await request(filesStore,"getAll");
 if(op==="list")return{success:true,storage:"browser-indexeddb-local",max_file_bytes:SIRENA_LARGE_MAX_FILE,files:all.map(f=>({id:f.id,name:f.name,size:f.size,mime_type:f.mime_type,created_at:f.created_at,complete:f.complete!==false})),count:all.length,note:"Общее локальное хранилище агентов этой сессии в текущем браузере."};
 if(op==="create"){
  const name=String(args.name||"").trim(),mime=String(args.mime_type||sirenaMimeForName(name)||"application/octet-stream");
  if(!name||name.length>180||/[\\/\\\\]/.test(name))throw Error("Имя файла должно быть коротким и не содержать пути.");
  const id=(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2)),meta={id,name,size:0,mime_type:mime,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),complete:false,chunk_count:0};
  await request(filesStore,"put",meta);await renderSirenaLargeFiles();return{success:true,id,name,size:0,operation:"create",next:"append"};
 }
 const id=String(args.id||"");if(!id||id.length>180)throw Error("Укажи корректный id файла.");
 const file=await getFile(id);if(!file)throw Error("Файл не найден: "+id);
 if(op==="info")return{success:true,...file,blob:undefined};
 if(op==="append"){
  if(file.complete)throw Error("Файл уже завершён. Создай новый файл для дополнительных данных.");
  const encoding=String(args.encoding||"base64"),raw=String(args.content||"");if(!raw||raw.length>6000)throw Error("Фрагмент пустой или больше 6000 символов.");
  let bytes;if(encoding==="base64"){if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw))throw Error("Некорректный base64 фрагмент.");const bin=atob(raw);bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);}else if(encoding==="utf8")bytes=new TextEncoder().encode(raw);else throw Error("encoding должен быть base64 или utf8.");
  if(file.size+bytes.byteLength>SIRENA_LARGE_MAX_FILE)throw Error("Превышен лимит 1 ГБ на файл.");
  const firstIndex=Number(file.chunk_count||0),tx=db.transaction([filesStore,chunksStore],"readwrite"),chunkStore=tx.objectStore(chunksStore);let chunksAdded=0;
  for(let offset=0;offset<bytes.byteLength;offset+=SIRENA_LARGE_CHUNK){const part=bytes.slice(offset,Math.min(bytes.byteLength,offset+SIRENA_LARGE_CHUNK)),index=firstIndex+chunksAdded;chunkStore.put({key:id+":"+index,fileId:id,index,blob:new Blob([part]),size:part.byteLength});chunksAdded++;}
  file.size+=bytes.byteLength;file.chunk_count=firstIndex+chunksAdded;file.updated_at=new Date().toISOString();tx.objectStore(filesStore).put(file);
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error("Ошибка записи фрагмента."));tx.onabort=()=>reject(tx.error||Error("Запись отменена."));});
  return{success:true,id,chunk_index:firstIndex,chunks_added:chunksAdded,chunk_bytes:bytes.byteLength,total_bytes:file.size,complete:false};
 }
 if(op==="finalize"){file.complete=true;file.updated_at=new Date().toISOString();await request(filesStore,"put",file);await renderSirenaLargeFiles();return{success:true,id,name:file.name,size:file.size,complete:true};}
 if(op==="read_chunk"){
  const index=Number(args.index);if(!Number.isInteger(index)||index<0)throw Error("Некорректный индекс фрагмента.");
  let blob;if(file.blob){blob=file.blob.slice(index*SIRENA_LARGE_CHUNK,(index+1)*SIRENA_LARGE_CHUNK);}else{const part=await request(chunksStore,"get",id+":"+index);if(!part)throw Error("Фрагмент не найден.");blob=part.blob;}
  const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);return{success:true,id,index,bytes:bytes.length,encoding:"base64",content:btoa(binary),total_bytes:file.size,chunk_count:file.blob?Math.ceil(file.size/SIRENA_LARGE_CHUNK):file.chunk_count};
 }
 if(op==="read_text"){
  const offset=Math.max(0,Math.floor(Number(args.offset)||0)),limit=Math.max(1,Math.min(3000,Math.floor(Number(args.limit)||3000)));
  let blob;if(file.blob)blob=file.blob;else{const parts=[];for(let i=0;i<Number(file.chunk_count||0);i++){const part=await request(chunksStore,"get",id+":"+i);if(!part)throw Error("Не хватает фрагмента "+i);parts.push(part.blob);}blob=new Blob(parts,{type:file.mime_type||"text/plain"});}
  const bytes=new Uint8Array(await blob.slice(offset,Math.min(file.size,offset+limit+4)).arrayBuffer());let take=Math.min(limit,bytes.length);if(take<bytes.length)while(take<bytes.length&&(bytes[take]&192)===128)take++;const text=new TextDecoder("utf-8").decode(bytes.subarray(0,take)),nextOffset=offset+take;return{success:true,id,name:file.name,offset,next_offset:nextOffset,complete:nextOffset>=file.size,text,total_bytes:file.size,mime_type:file.mime_type};
 }
 if(op==="download"){
  if(file.complete===false)throw Error("Сначала заверши создание файла операцией finalize.");
  let blob;if(file.blob)blob=file.blob;else{const parts=[];for(let i=0;i<Number(file.chunk_count||0);i++){const part=await request(chunksStore,"get",id+":"+i);if(!part)throw Error("Не хватает фрагмента "+i+"; файл повреждён.");parts.push(part.blob);}blob=new Blob(parts,{type:file.mime_type||"application/octet-stream"});}
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.style.display="none";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30*60*1000);return{success:true,download_started:true,id,name:file.name,size:file.size};
 }
 if(op==="delete"){
  const tx=db.transaction([filesStore,chunksStore],"readwrite"),store=tx.objectStore(chunksStore),idx=store.index("fileId"),cursor=idx.openCursor(IDBKeyRange.only(id));cursor.onsuccess=()=>{const c=cursor.result;if(c){c.delete();c.continue();}};tx.objectStore(filesStore).delete(id);await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});await renderSirenaLargeFiles();return{success:true,id,deleted:true};
 }
 throw Error("Поддерживаются list, create, append, finalize, info, read_chunk, download, delete.");
}
