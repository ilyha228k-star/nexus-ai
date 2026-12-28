"use strict";

/* =========================
   SIRENA AI — MAIN SCRIPT
==========================*/
  const API_BASE = "https://nexusaiapi.ilyha228k.workers.dev";
const $ = id => document.getElementById(id);

const defaults = {
  theme: "liquid",
  color: "red",
  effect: "aurora",
  intensity: 55,
  motion: "on",
  multiIntroAnimation: true,
  answerFormat: "adaptive",
  technicalDepth: "adaptive",
  creativity: 50,
  uiRadius: 22,
  uiDensity: "comfortable",
  fontScale: 100,
  responseStyle: "balanced",
  responseTone: "natural",
  responseLanguage: "auto",
  useEmoji: false,
  enterToSend: true,
  aiInstruction: ""
};


/* Firebase Authentication — SIRENA AI */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDpaa1exHI1oY1q81wfICz9w95RL305VMc",
  authDomain: "sirena-ai-551f8.firebaseapp.com",
  projectId: "sirena-ai-551f8",
  storageBucket: "sirena-ai-551f8.firebasestorage.app",
  messagingSenderId: "821312438697",
  appId: "1:821312438697:web:00d0f1b7187ae62f2e84b8",
  measurementId: "G-7W3YDYJGV3"
};
let sirenaAuth = null;
let sirenaDb = null;
let authMode = "signin";
let cloudSyncTimer = null;
let cloudSyncReady = false;
let cloudLoadInProgress = false;
let cloudWriteInProgress = false;
let sirenaMemories = [];
const MEMORY_STORAGE_KEY = "sirena_long_term_memory_v1";
let sirenaSkills = [];
let activeSkillIds = [];
const SKILLS_STORAGE_KEY = "sirena_skills_v1";
const ACTIVE_SKILLS_STORAGE_KEY = "sirena_active_skills_v1";
const BUILTIN_SKILLS = [
 {id:"roblox-developer",name:"Roblox Developer",category:"Игры",icon:"⌘",description:"Lua, Roblox API, игровые системы и клиент-серверная архитектура.",instructions:"Ты — опытный Roblox Luau-разработчик. Проектируй безопасную клиент-серверную архитектуру: критичные проверки и выдача наград только на сервере; RemoteEvent/RemoteFunction валидируй; DataStore обрабатывай через pcall и повторные попытки с лимитами. Разделяй код на ModuleScript и понятные сервисы. Учитывай производительность, очистку соединений и утечки. Давай точные пути размещения скриптов в Explorer и инструкции проверки в Roblox Studio. Не утверждай, что запускал Studio или тестировал код, если этого не было."},
 {id:"web-developer",name:"Web Developer",category:"Разработка",icon:"⌘",description:"Создание сайтов, интерфейсов и веб-приложений.",instructions:"Ты — senior web-разработчик. Предлагай понятную архитектуру проекта, семантичный HTML, адаптивный CSS, доступность и безопасный JavaScript. Разделяй файлы по назначению, не используй опасный eval и не вставляй секреты в клиентский код. Объясняй запуск и проверку результата."},
 {id:"game-designer",name:"Game Designer",category:"Игры",icon:"◇",description:"Игровые концепции, механики, прогрессия и баланс.",instructions:"Ты — игровой дизайнер. Начинай с core loop, целевой аудитории и уникальной механики. Прорабатывай прогрессию, баланс экономики, удержание игроков, UX и защиту от эксплойтов. Предлагай измеримые параметры и план прототипирования."},
 {id:"video-creator",name:"Video Creator",category:"Видео",icon:"▶",description:"Идеи, сценарии, монтажная структура и короткие ролики.",instructions:"Ты — продюсер коротких видео. Создавай сильный хук в первые секунды, удерживающую структуру, визуальные подсказки, темп монтажа и понятный финал. Учитывай вертикальный формат 9:16, субтитры, авторские права и требования площадки. Не обещай вирусность."},
 {id:"research-analyst",name:"Research Analyst",category:"Исследования",icon:"⌕",description:"Разбор сложных тем, проверка фактов и сравнение решений.",instructions:"Ты — аналитик-исследователь. Разделяй подтверждённые факты, предположения и неизвестное. Сравнивай альтернативы по явным критериям, ищи слабые места аргументов и отмечай, какие сведения требуют актуальной проверки. Не выдумывай источники и цифры."}
];
function getAllSkills(){return [...BUILTIN_SKILLS.map(skill=>({...skill,builtin:true})),...sirenaSkills.map(skill=>({...skill,builtin:false}))];}
function getActiveSkills(){const all=getAllSkills();return activeSkillIds.map(id=>all.find(skill=>skill.id===id)).filter(Boolean).slice(0,3);}
function saveSkills(){localStorage.setItem(SKILLS_STORAGE_KEY,JSON.stringify(sirenaSkills));localStorage.setItem(ACTIVE_SKILLS_STORAGE_KEY,JSON.stringify(activeSkillIds));scheduleCloudSave();renderSkills();}

function cloudDocument() {
  const user = sirenaAuth?.currentUser;
  return user && sirenaDb ? sirenaDb.collection("users").doc(user.uid).collection("private").doc("workspace") : null;
}
function scheduleCloudSave() {
  if (!cloudSyncReady || cloudLoadInProgress || !sirenaAuth?.currentUser || !sirenaDb) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(saveCloudWorkspace, 900);
}
async function saveCloudWorkspace() {
  if (!cloudSyncReady || cloudLoadInProgress || cloudWriteInProgress || !sirenaAuth?.currentUser) return;
  const ref = cloudDocument();
  if (!ref) return;
  cloudWriteInProgress = true;
  try {
    await ref.set({
      settings,
      chats,
      files: sirenaWorkspaceFiles,
      notes,
      memories: sirenaMemories,
      skills: sirenaSkills,
      activeSkillIds,
      currentChatId,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  } catch (error) {
    console.error("SIRENA cloud save:", error);
    setAuthMessage("Не удалось сохранить данные в облако. Проверь Firestore и правила доступа.", true);
  } finally {
    cloudWriteInProgress = false;
  }
}
async function loadCloudWorkspace(user) {
  if (!sirenaDb || !user) return;
  cloudLoadInProgress = true;
  cloudSyncReady = false;
  try {
    const snapshot = await cloudDocument().get();
    if (snapshot.exists) {
      const data = snapshot.data() || {};
      if (data.settings && typeof data.settings === "object") settings = { ...defaults, ...data.settings };
      if (Array.isArray(data.chats)) chats = data.chats;
      if (Array.isArray(data.files)) { sirenaWorkspaceFiles=data.files.filter(file=>file&&sirenaWorkspaceValidPath(file.path)&&typeof file.content==="string").slice(0,SIRENA_WORKSPACE_MAX_FILES); try{localStorage.setItem(SIRENA_WORKSPACE_KEY,JSON.stringify(sirenaWorkspaceFiles));}catch(_){} renderSirenaWorkspace(); }
      if (Array.isArray(data.notes)) notes = data.notes;
      if (Array.isArray(data.memories)) sirenaMemories = data.memories.filter(item => item && typeof item.text === "string");
      if (Array.isArray(data.skills)) sirenaSkills = data.skills.filter(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string");
      if (Array.isArray(data.activeSkillIds)) activeSkillIds = data.activeSkillIds.filter(id => typeof id === "string").slice(0, 3);
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(sirenaMemories));
      localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(sirenaSkills));
      localStorage.setItem(ACTIVE_SKILLS_STORAGE_KEY, JSON.stringify(activeSkillIds));
      renderMemories();
      renderSkills();
      currentChatId = typeof data.currentChatId === "string" ? data.currentChatId : null;
      localStorage.setItem("nexus_settings", JSON.stringify(settings));
      localStorage.setItem("nexus_chats", JSON.stringify(chats));
      localStorage.setItem("nexus_notes", JSON.stringify(notes));
      applyTheme();
      renderNotes();
      if (currentChatId && chats.some(chat => chat.id === currentChatId)) openChat(currentChatId);
      else if (chats.length) openChat(chats.slice().sort((a,b) => b.updatedAt-a.updatedAt)[0].id);
      else { newChat(); renderHistory(); }
    } else {
      // First sign-in: move the existing local workspace into this account.
      await cloudDocument().set({
        settings, chats, files: sirenaWorkspaceFiles, notes, memories: sirenaMemories, skills: sirenaSkills, activeSkillIds, currentChatId,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }
    cloudSyncReady = true;
    setAuthMessage("Аккаунт и данные синхронизированы.");
  } catch (error) {
    console.error("SIRENA cloud load:", error);
    setAuthMessage("Вход выполнен, но облачное хранилище недоступно. Включи Cloud Firestore и проверь правила доступа.", true);
  } finally {
    cloudLoadInProgress = false;
  }
}

function authReady() {
  return typeof firebase !== "undefined" &&
    FIREBASE_CONFIG.apiKey !== "PASTE_FIREBASE_API_KEY" &&
    FIREBASE_CONFIG.projectId !== "PASTE_PROJECT_ID";
}
function setAuthMessage(message, isError = false) {
  const node = $("authMessage");
  if (node) {
    node.textContent = message;
    node.style.color = isError ? "#ff8290" : "var(--muted)";
  }
}
function openAuth() {
  $("authOverlay").classList.add("open");
  $("authOverlay").setAttribute("aria-hidden","false");
  setAuthMessage(authReady() ? "" : "Для активации входа сначала добавь Web-конфигурацию Firebase в index.html и включи Google и Email/Password в Authentication.");
}
function closeAuth() {
  $("authOverlay").classList.remove("open");
  $("authOverlay").setAttribute("aria-hidden","true");
}
function renderAuthUser(user) {
  const name = user ? (user.displayName || user.email?.split("@")[0] || "Пользователь") : "Гость";
  $("accountName").textContent = name;
  $("accountEmail").textContent = user ? user.email || "Вход через Google" : "Вход не выполнен";
  $("accountSignIn").hidden = !!user;
  $("accountSignOut").hidden = !user;
  $("authOpenBtn").textContent = user ? name : "Войти";
  if (user) closeAuth();
}
function initFirebaseAuth() {
  if (!authReady()) return;
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    sirenaAuth = firebase.auth();
    sirenaDb = firebase.firestore();
    sirenaAuth.onAuthStateChanged(async user => {
      renderAuthUser(user);
      if (user) await loadCloudWorkspace(user);
      else {
        cloudSyncReady = false;
        cloudLoadInProgress = false;
      }
    });
  } catch (error) {
    console.error("Firebase init:", error);
    setAuthMessage("Не удалось подключить Firebase. Проверь конфигурацию.", true);
  }
}
function requireAuth() {
  if (!authReady() || !sirenaAuth) {
    setAuthMessage("Firebase ещё не подключился. Обнови страницу и попробуй снова.", true);
    return false;
  }
  return true;
}
$("authOpenBtn").addEventListener("click",openAuth);
$("accountSignIn").addEventListener("click",openAuth);
$("authClose").addEventListener("click",closeAuth);
$("authOverlay").addEventListener("click",event=>{if(event.target===$("authOverlay"))closeAuth();});
$("googleSignIn").addEventListener("click",async()=>{
  if(!requireAuth())return;
  try {
    const provider=new firebase.auth.GoogleAuthProvider();
    await sirenaAuth.signInWithPopup(provider);
  } catch(error) { setAuthMessage(error.message || "Не удалось войти через Google.",true); }
});
$("emailAuthForm").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!requireAuth())return;
  const email=$("authEmail").value.trim();
  const password=$("authPassword").value;
  try {
    if(authMode==="signup") await sirenaAuth.createUserWithEmailAndPassword(email,password);
    else await sirenaAuth.signInWithEmailAndPassword(email,password);
  } catch(error) {
    const messages={
      "auth/invalid-email":"Проверь адрес электронной почты.",
      "auth/user-not-found":"Аккаунт не найден. Создай новый.",
      "auth/wrong-password":"Неверный пароль.",
      "auth/email-already-in-use":"Этот адрес уже зарегистрирован. Войди.",
      "auth/weak-password":"Пароль должен содержать не менее 6 символов.",
      "auth/invalid-credential":"Неверная почта или пароль."
    };
    setAuthMessage(messages[error.code] || error.message || "Ошибка входа.",true);
  }
});
$("emailSignUp").addEventListener("click",()=>{
  authMode=authMode==="signin"?"signup":"signin";
  $("authTitle").textContent=authMode==="signup"?"Создать аккаунт":"Твой аккаунт";
  $("emailSignIn").textContent=authMode==="signup"?"Создать аккаунт":"Войти";
  $("emailSignUp").textContent=authMode==="signup"?"Уже есть аккаунт? Войти":"Создать новый аккаунт";
  $("authPassword").autocomplete=authMode==="signup"?"new-password":"current-password";
  setAuthMessage("");
});
$("accountSignOut").addEventListener("click",async()=>{
  if(sirenaAuth) await sirenaAuth.signOut();
});

const colors = {
  red: ["#c6a7f7", "#e2d2ff"],
  violet: ["#8878ff", "#b5aaff"],
  cyan: ["#36bfce", "#83e5ed"],
  green: ["#35bd88", "#83e5bd"],
  orange: ["#ff923d", "#ffc08c"]
};

let settings = { ...defaults };
let notes = [];
let busy = false;
let multiAiMode = false;
let discardCurrentResponse = false;
let currentController = null;
let stoppedByUser = false;
let animationFrame = null;

/* =========================
   ANIMATIONS
========================= */

const animationStyle = document.createElement("style");

animationStyle.textContent = `
.typing {
  display:flex;
  align-items:center;
  gap:9px;
  color:var(--muted);
  font-size:12px;
  padding:12px;
  animation:appear .25s ease;
}

.thinking-dots {
  display:flex;
  gap:4px;
}

.thinking-dots span {
  width:5px;
  height:5px;
  border-radius:50%;
  background:var(--accent);
  animation:thinking 1.2s infinite ease-in-out;
}

.thinking-dots span:nth-child(2) {
  animation-delay:.2s;
}

.thinking-dots span:nth-child(3) {
  animation-delay:.4s;
}

@keyframes thinking {
  0%,60%,100% {
    transform:translateY(0);
    opacity:.35;
  }
  30% {
    transform:translateY(-5px);
    opacity:1;
  }
}
`;

document.head.appendChild(animationStyle);
let chats = [];
let currentChatId = null;

/* =========================
   SIRENA QUICK ACTIONS
========================= */
const surprisePrompts = [
  "Придумай необычный проект, который можно собрать одному за выходные.",
  "Объясни сложную научную идею через абсурдную, но понятную аналогию.",
  "Предложи 5 нестандартных способов использовать искусственный интеллект.",
  "Придумай концепцию игры, в которой обычная бытовая вещь становится главным злодеем.",
  "Найди слабые места в моей идее и предложи неожиданные улучшения.",
  "Придумай эксперимент, который можно безопасно провести дома и который удивит.",
  "Создай концепцию приложения, которое решает маленькую, но раздражающую проблему."
];

function putPrompt(text) {
  const field = $("prompt");
  const current = field.value.trim();
  field.value = current ? current + "\n\n" + text : text;
  resizePrompt();
  field.focus();
}

function toggleFocusMode(force) {
  const enabled = typeof force === "boolean" ? force : !document.body.classList.contains("focus-mode");
  document.body.classList.toggle("focus-mode", enabled);
  $("focusBtn")?.classList.toggle("active", enabled);
  $("focusBtn")?.setAttribute("aria-pressed", String(enabled));
  if (enabled) $("prompt").focus();
}

const commandOverlay = $("commandOverlay");
const commandSearch = $("commandSearch");
const commandList = $("commandList");
function openCommandPalette() {
  if (!commandOverlay || !commandSearch || !commandList) return;
  commandOverlay.hidden = false;
  commandSearch.value = "";
  filterCommands("");
  requestAnimationFrame(() => commandSearch.focus());
}
function closeCommandPalette() {
  if (!commandOverlay) return;
  commandOverlay.hidden = true;
  $("commandBtn")?.focus();
}
function filterCommands(query) {
  if (!commandList) return;
  const q = query.toLowerCase().trim();
  commandList.querySelectorAll(".command-item").forEach(item => {
    item.hidden = !item.textContent.toLowerCase().includes(q);
  });
}
function runCommand(name) {
  closeCommandPalette();
  if (name === "new-chat") newChat();
  if (name === "focus") toggleFocusMode();
  if (name === "surprise") generateSurprise();
  if (name === "simplify") putPrompt("Объясни проще, без сложных терминов. Добавь понятный пример.");
  if (name === "steps") putPrompt("Разложи решение на понятные последовательные шаги.");
}
function generateSurprise() {
  const pick = surprisePrompts[Math.floor(Math.random() * surprisePrompts.length)];
  $("prompt").value = pick;
  resizePrompt();
  $("prompt").focus();
}
$("commandBtn")?.addEventListener("click", openCommandPalette);
$("focusBtn")?.addEventListener("click", () => toggleFocusMode());
$("focusExit")?.addEventListener("click", () => toggleFocusMode(false));
$("surpriseBtn")?.addEventListener("click", generateSurprise);
commandSearch?.addEventListener("input", () => filterCommands(commandSearch.value));
commandList?.addEventListener("click", event => {
  const item = event.target.closest("[data-command]");
  if (item) runCommand(item.dataset.command);
});
commandOverlay?.addEventListener("click", event => {
  if (event.target === commandOverlay) closeCommandPalette();
});
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && commandOverlay) {
    event.preventDefault();
    openCommandPalette();
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f") {
    event.preventDefault();
    toggleFocusMode();
  }
  if (event.key === "Escape") {
    if (commandOverlay && !commandOverlay.hidden) closeCommandPalette();
    else if (document.body.classList.contains("focus-mode")) toggleFocusMode(false);
  }
});

/* =========================
   STORAGE
========================= */

function loadStorage() {
  try {
    const savedMemories = JSON.parse(localStorage.getItem(MEMORY_STORAGE_KEY) || "[]");
    if (Array.isArray(savedMemories)) sirenaMemories = savedMemories.filter(item => item && typeof item.text === "string");
    const savedSkills = JSON.parse(localStorage.getItem(SKILLS_STORAGE_KEY) || "[]");
    if (Array.isArray(savedSkills)) sirenaSkills = savedSkills.filter(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string");
    const savedActiveSkills = JSON.parse(localStorage.getItem(ACTIVE_SKILLS_STORAGE_KEY) || "[]");
    if (Array.isArray(savedActiveSkills)) activeSkillIds = savedActiveSkills.filter(id => typeof id === "string").slice(0, 3);
    const savedSettings = JSON.parse(
      localStorage.getItem("nexus_settings")
    );

    if (savedSettings && typeof savedSettings === "object") {
      settings = { ...defaults, ...savedSettings };
    }

    const savedNotes = JSON.parse(
      localStorage.getItem("nexus_notes")
    );

    if (Array.isArray(savedNotes)) {
  notes = savedNotes;
}

const savedChats = JSON.parse(
  localStorage.getItem("nexus_chats")
);

if (Array.isArray(savedChats)) {
  chats = savedChats;
      }
  } catch (error) {
    console.warn("Storage error:", error);
  }
}

function saveSettings() {
  try {
    localStorage.setItem(
      "nexus_settings",
      JSON.stringify(settings)
    );
    scheduleCloudSave();
  } catch (error) {
    console.warn(error);
  }
}

function saveNotes() {
  try {
    localStorage.setItem(
      "nexus_notes",
      JSON.stringify(notes)
    );
    scheduleCloudSave();
  } catch (error) {
    console.warn(error);
  }
}
function saveChats() {
  localStorage.setItem("nexus_chats", JSON.stringify(chats));
  scheduleCloudSave();
}
function saveMemories() {
  localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(sirenaMemories));
  scheduleCloudSave();
  renderMemories();
}
function renderMemories() {
  const list = $("memoryList"); const count = $("memoryCount"); if (!list) return;
  if (count) count.textContent = sirenaMemories.length + " сохранено"; list.replaceChildren();
  if (!sirenaMemories.length) { const empty=document.createElement("p"); empty.className="memory-empty"; empty.textContent="Пока пусто. Добавь важный факт — SIRENA будет учитывать его в новых чатах."; list.appendChild(empty); return; }
  sirenaMemories.forEach((item,index)=>{ const card=document.createElement("div");card.className="memory-item";const body=document.createElement("div");body.className="memory-item-text";body.textContent=item.text;const actions=document.createElement("div");actions.className="memory-actions";const edit=document.createElement("button");edit.className="option";edit.type="button";edit.textContent="Изменить";edit.addEventListener("click",()=>{const next=prompt("Измени сохранённый факт:",item.text);if(next!==null&&next.trim()){sirenaMemories[index].text=next.trim().slice(0,700);sirenaMemories[index].updatedAt=Date.now();saveMemories();}});const remove=document.createElement("button");remove.className="option memory-delete";remove.type="button";remove.textContent="Удалить";remove.addEventListener("click",()=>{sirenaMemories.splice(index,1);saveMemories();});actions.append(edit,remove);card.append(body,actions);list.appendChild(card);});
}
$("memoryAddBtn")?.addEventListener("click",()=>{const input=$("memoryInput");const text=input.value.trim();if(!text){$("memoryStatus").textContent="Напиши, что нужно запомнить.";return;}if(sirenaMemories.some(item=>item.text.toLocaleLowerCase()===text.toLocaleLowerCase())){$("memoryStatus").textContent="Такой факт уже сохранён.";return;}sirenaMemories.unshift({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),text:text.slice(0,700),createdAt:Date.now(),updatedAt:Date.now()});input.value="";$("memoryStatus").textContent="Сохранено. Память будет учитываться в новых ответах.";saveMemories();});
$("memoryClearBtn")?.addEventListener("click",()=>{if(!sirenaMemories.length||!confirm("Удалить всю долговременную память SIRENA?"))return;sirenaMemories=[];saveMemories();$("memoryStatus").textContent="Память очищена.";});

function makeChatTitle(message) {
  let title = message.replace(/\s+/g, " ").trim();
  if (title.length > 32) {
    title = title.slice(0, 32).trim() + "...";
  }
  return title || "Новый чат";
}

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
async function sirenaLargeFileSave(file){
 if(!(file instanceof File))throw Error("Некорректный файл.");if(file.size>SIRENA_LARGE_MAX_FILE)throw Error("Максимальный размер одного файла — 1 ГБ.");
 const db=await sirenaLargeDb(),id=(crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2));
 if(navigator.storage&&navigator.storage.persist){try{await navigator.storage.persist();}catch(_){}}if(navigator.storage&&navigator.storage.estimate){try{const quota=await navigator.storage.estimate();const free=Math.max(0,Number(quota.quota||0)-Number(quota.usage||0));if(quota.quota&&free<file.size)throw Error("Недостаточно свободного места браузера для файла. Доступно примерно "+formatFileSize(free)+".");}catch(e){if(String(e.message||"").includes("Недостаточно свободного места"))throw e;}}
 const meta={id,name:file.name,size:file.size,mime_type:file.type||sirenaMimeForName(file.name),created_at:new Date().toISOString(),updated_at:new Date().toISOString(),complete:true,chunk_count:0,blob:file};
 await requestSirenaLargeStore(db,"files","put",meta);return{id,name:file.name,size:file.size,mime_type:meta.mime_type};
}
function requestSirenaLargeStore(db,store,method,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,"readwrite"),r=tx.objectStore(store)[method](value);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error||r.error);tx.onabort=()=>reject(tx.error||Error("Операция IndexedDB отменена."));});}
async function renderSirenaLargeFiles(){const root=$("sirenaLargeFiles");if(!root)return;try{const db=await sirenaLargeDb(),files=await new Promise((resolve,reject)=>{const r=db.transaction("files","readonly").objectStore("files").getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});root.replaceChildren();if(!files.length){root.textContent="Больших локальных файлов пока нет.";return;}for(const f of files){const row=document.createElement("div");row.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px;border:1px solid var(--border);border-radius:9px";const label=document.createElement("span");label.style.cssText="flex:1;min-width:160px;overflow-wrap:anywhere";label.textContent=f.name+" · "+formatFileSize(f.size);const dl=document.createElement("button");dl.className="option";dl.type="button";dl.textContent="Скачать";dl.onclick=()=>sirenaLargeFileOperation({operation:"download",id:f.id}).catch(e=>setSirenaLargeStatus(e.message,true));const del=document.createElement("button");del.className="option";del.type="button";del.textContent="Удалить";del.onclick=async()=>{if(!confirm("Удалить локальный файл "+f.name+"?"))return;sirenaLargeFileOperation({operation:"delete",id:f.id}).catch(e=>setSirenaLargeStatus(e.message,true));};row.append(label,dl,del);root.appendChild(row);}}catch(e){root.textContent="Локальное хранилище недоступно: "+e.message;}}
function setSirenaLargeStatus(message,error=false){const el=$("sirenaLargeStatus");if(el){el.textContent=message;el.style.color=error?"#ff8290":"var(--muted)";}}
function initSirenaLargeFiles(){const input=$("sirenaLargeInput"),button=$("sirenaLargeUpload");if(!input||!button||button.dataset.ready)return;button.dataset.ready="1";button.onclick=()=>input.click();input.onchange=async()=>{const files=Array.from(input.files||[]);try{for(let i=0;i<files.length;i++){setSirenaLargeStatus("Сохранение "+files[i].name+" · "+(i+1)+"/"+files.length);await sirenaLargeFileSave(files[i]);}setSirenaLargeStatus("Сохранено файлов: "+files.length+" · локально на этом устройстве");await renderSirenaLargeFiles();}catch(e){setSirenaLargeStatus(e.message,true);}finally{input.value="";}};renderSirenaLargeFiles();}
const SIRENA_WORKSPACE_KEY="sirena_file_workspace_v1",SIRENA_WORKSPACE_MAX_FILES=100,SIRENA_WORKSPACE_MAX_TOTAL=300000;
let sirenaWorkspaceFiles=[],sirenaWorkspaceSelected="";
function sirenaWorkspaceValidPath(p){return typeof p==="string"&&p.length>0&&p.length<=180&&/^[a-zA-Z0-9._/-]+$/.test(p)&&!p.startsWith("/")&&p.split("/").every(x=>x&&x!=="."&&x!=="..");}
function sirenaWorkspaceLoad(){try{const a=JSON.parse(localStorage.getItem(SIRENA_WORKSPACE_KEY)||"[]");sirenaWorkspaceFiles=Array.isArray(a)?a.filter(f=>f&&sirenaWorkspaceValidPath(f.path)&&typeof f.content==="string"&&(!f.encoding||f.encoding==="base64")).slice(0,100):[];}catch(_){sirenaWorkspaceFiles=[];}renderSirenaWorkspace();}
function sirenaWorkspaceSave(){if(sirenaWorkspaceFiles.length>100||sirenaWorkspaceFiles.reduce((n,f)=>n+f.content.length,0)>SIRENA_WORKSPACE_MAX_TOTAL)throw Error("Лимит: 100 файлов и 300 000 символов суммарно.");localStorage.setItem(SIRENA_WORKSPACE_KEY,JSON.stringify(sirenaWorkspaceFiles));scheduleCloudSave();renderSirenaWorkspace();}
function sirenaWorkspaceOperation(a){const op=String(a.operation||""),p=String(a.path||""),encoding=String(a.encoding||"utf8"),mime=String(a.mime_type||"application/octet-stream");if(!["list","read","write","append","delete"].includes(op))throw Error("Неизвестная операция.");if(op==="list")return{files:sirenaWorkspaceFiles.map(f=>({path:f.path,size:f.content.length,encoding:f.encoding||"utf8",mime_type:f.mime_type||"text/plain"})),count:sirenaWorkspaceFiles.length};if(!sirenaWorkspaceValidPath(p))throw Error("Некорректный относительный путь.");if(!["base64","utf8"].includes(encoding))throw Error("encoding должен быть base64 или utf8.");const i=sirenaWorkspaceFiles.findIndex(f=>f.path===p);if(op==="read"){if(i<0)throw Error("Файл не найден: "+p);const f=sirenaWorkspaceFiles[i],source=f.content,offset=Math.max(0,Math.floor(Number(a.offset)||0)),limit=Math.max(500,Math.min(9000,Math.floor(Number(a.limit)||9000))),content=source.slice(offset,offset+limit),nextOffset=offset+content.length;return{path:p,content,encoding:f.encoding||"utf8",mime_type:f.mime_type||"text/plain",offset,next_offset:nextOffset,complete:nextOffset>=source.length,total_size:source.length};}if(op==="write"||op==="append"){const c=String(a.content||"");if(!c||c.length>12000)throw Error("Фрагмент пустой или превышает лимит 12000 символов.");if(i<0&&sirenaWorkspaceFiles.length>=100)throw Error("Достигнут лимит 100 файлов.");if(op==="append"&&i<0)throw Error("Для append сначала создай файл операцией write.");if(op==="append"&&(sirenaWorkspaceFiles[i].encoding||"utf8")!==encoding)throw Error("encoding фрагмента должен совпадать с encoding файла.");const combined=op==="append"?sirenaWorkspaceFiles[i].content+c:c;if(combined.length>450000)throw Error("Файл больше 450000 символов.");const f={path:p,content:combined,encoding,mime_type:mime,updatedAt:Date.now()};if(i<0)sirenaWorkspaceFiles.push(f);else sirenaWorkspaceFiles[i]=f;sirenaWorkspaceSave();return{success:true,path:p,size:combined.length,encoding:encoding||"utf8",mime_type:mime,operation:op};}if(op==="delete"){if(i<0)throw Error("Файл не найден: "+p);sirenaWorkspaceFiles.splice(i,1);sirenaWorkspaceSave();return{success:true,path:p};}}
function renderSirenaWorkspace(){
 const list=$("workspaceFileList");if(!list)return;list.replaceChildren();
 const count=$("workspaceFileCount");if(count)count.textContent=sirenaWorkspaceFiles.length+" файлов";
 if(!sirenaWorkspaceFiles.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Пока нет файлов проекта.";list.appendChild(empty);return;}
 const tree={folders:new Map(),files:[]};
 sirenaWorkspaceFiles.slice().sort((a,b)=>a.path.localeCompare(b.path)).forEach(file=>{
  const parts=file.path.split("/");let node=tree;
  parts.forEach((part,index)=>{if(index===parts.length-1)node.files.push({name:part,path:file.path,file});else{if(!node.folders.has(part))node.folders.set(part,{folders:new Map(),files:[]});node=node.folders.get(part);}});
 });
 const draw=(node,depth)=>{
  for(const [folder,child] of node.folders){const heading=document.createElement("div");heading.textContent="▸ "+folder+"/";heading.style.cssText="padding:6px 8px 3px "+(depth*12+4)+"px;color:var(--muted);font-size:12px;font-weight:650;overflow-wrap:anywhere";list.appendChild(heading);draw(child,depth+1);}
  for(const entry of node.files){const button=document.createElement("button");button.type="button";button.className="option";button.style.cssText="text-align:left;overflow-wrap:anywhere;padding-left:"+(depth*12+12)+"px";button.textContent=(entry.path===sirenaWorkspaceSelected?"▸ ":"  ")+entry.name;button.title=entry.path;button.onclick=()=>{sirenaWorkspaceSelected=entry.path;$("workspaceFilePath").value=entry.path;$("workspaceFileContent").value=entry.file.content;renderSirenaWorkspace();};list.appendChild(button);}
 };
 draw(tree,0);
}
function setSirenaWorkspaceStatus(m,err=false){const e=$("workspaceStatus");if(e){e.textContent=m;e.style.color=err?"#ff8290":"var(--muted)";}}
function sirenaWorkspacePreview(path){
 const p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл не найден в Workspace: "+p);
 let frame=$("workspacePreviewFrame");
 if(!frame){frame=document.createElement("iframe");frame.id="workspacePreviewFrame";frame.title="SIRENA HTML Preview";frame.setAttribute("sandbox","allow-scripts");frame.style.cssText="width:100%;height:420px;border:1px solid var(--border);border-radius:12px;margin-top:12px;background:#fff";$("sirenaFileWorkspace").appendChild(frame);}
 const parser=new DOMParser(),doc=parser.parseFromString(f.content,"text/html"),dir=p.includes("/")?p.slice(0,p.lastIndexOf("/")+1):"",assets=sirenaWorkspaceFiles.filter(x=>x.path.startsWith(dir)&&x.path!==p);
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";policy.content="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; connect-src https://cdn.jsdelivr.net https://unpkg.com; worker-src blob:; font-src data: https://cdn.jsdelivr.net https://unpkg.com";doc.head.prepend(policy);
 assets.filter(x=>/\.css$/i.test(x.path)).forEach(x=>{const style=doc.createElement("style");style.textContent=x.content;doc.head.appendChild(style);});
 assets.filter(x=>/\.js$/i.test(x.path)).forEach(x=>{const script=doc.createElement("script");script.textContent=x.content;doc.body.appendChild(script);});
 frame.srcdoc="<!doctype html>"+doc.documentElement.outerHTML;
 setSirenaWorkspaceStatus("Предпросмотр: "+p+" · CSS/JS из той же папки подключены");
 return{success:true,path:p,css_files:assets.filter(x=>/\.css$/i.test(x.path)).length,js_files:assets.filter(x=>/\.js$/i.test(x.path)).length,isolated:true};
}
async function sirenaWorkspaceTestGame(path,actions,durationMs){
 const p=String(path||"").trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p&&/\.html?$/i.test(x.path));
 if(!f)throw new Error("HTML-файл игры не найден в Workspace: "+p);
 let frame=$("workspacePreviewFrame");
 if(!frame){frame=document.createElement("iframe");frame.id="workspacePreviewFrame";frame.title="SIRENA Game Test";frame.setAttribute("sandbox","allow-scripts");}
 frame.style.cssText="position:fixed;left:0;top:0;width:1280px;height:720px;opacity:.01;pointer-events:none;z-index:-1;border:0;background:#fff";document.body.appendChild(frame);
 const parser=new DOMParser(),doc=parser.parseFromString(f.content,"text/html"),dir=p.includes("/")?p.slice(0,p.lastIndexOf("/")+1):"",assets=sirenaWorkspaceFiles.filter(x=>x.path.startsWith(dir)&&x.path!==p);
 const policy=doc.createElement("meta");policy.httpEquiv="Content-Security-Policy";policy.content="default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; connect-src https://cdn.jsdelivr.net https://unpkg.com; worker-src blob:; font-src data: https://cdn.jsdelivr.net https://unpkg.com";doc.head.prepend(policy);
 const bootstrap=doc.createElement("script");
 bootstrap.textContent=`(()=>{const s=window.__sirenaGameTest={errors:[],consoleErrors:[],screenshotErrors:[],frames:0};const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=(fn)=>raf((t)=>{s.frames++;fn(t)});window.addEventListener("error",e=>{s.errors.push(String(e.message||"runtime error").slice(0,240))});window.addEventListener("unhandledrejection",e=>{s.errors.push(String(e.reason&&e.reason.message||e.reason||"unhandled rejection").slice(0,240))});const old=console.error.bind(console);console.error=(...a)=>{s.consoleErrors.push(a.map(x=>String(x)).join(" ").slice(0,240));old(...a)};const pair=(a,b)=>[String(a),String(b)].sort().join("::");function layout(){const els=[...document.querySelectorAll("button,a,input,select,textarea,[role=button]")].filter(e=>{const r=e.getBoundingClientRect(),st=getComputedStyle(e);return r.width>2&&r.height>2&&st.display!=="none"&&st.visibility!=="hidden"&&Number(st.opacity)!==0});const rects=els.map(e=>({e,r:e.getBoundingClientRect()}));const offscreen=rects.filter(x=>x.r.left< -2||x.r.top< -2||x.r.right>innerWidth+2||x.r.bottom>innerHeight+2).slice(0,20).map(x=>({element:x.e.tagName.toLowerCase(),label:(x.e.innerText||x.e.getAttribute("aria-label")||x.e.getAttribute("placeholder")||"").trim().slice(0,60),rect:{x:Math.round(x.r.x),y:Math.round(x.r.y),width:Math.round(x.r.width),height:Math.round(x.r.height)}}));const overlaps=[];for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const a=rects[i],b=rects[j];if(a.e.contains(b.e)||b.e.contains(a.e))continue;const w=Math.max(0,Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)),h=Math.max(0,Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)),area=w*h,small=Math.min(a.r.width*a.r.height,b.r.width*b.r.height);if(small>0&&area/small>.72)overlaps.push({a:(a.e.innerText||a.e.getAttribute("aria-label")||a.e.tagName).trim().slice(0,45),b:(b.e.innerText||b.e.getAttribute("aria-label")||b.e.tagName).trim().slice(0,45),ratio:Math.round(area/small*100)});if(overlaps.length>=20)break}return{viewport:{width:innerWidth,height:innerHeight},documentOverflow:{horizontal:document.documentElement.scrollWidth>innerWidth+2,vertical:document.documentElement.scrollHeight>innerHeight+2},interactiveElements:els.length,offscreen,overlaps}}function collisions(snapshot){const entities=Array.isArray(snapshot&&snapshot.entities)?snapshot.entities:[];const usable=entities.filter(e=>e&&e.id!=null&&[e.x,e.y,e.width,e.height].every(v=>Number.isFinite(Number(v)))&&Number(e.width)>=0&&Number(e.height)>=0);const actual=[];for(let i=0;i<usable.length;i++)for(let j=i+1;j<usable.length;j++){const a=usable[i],b=usable[j];if(a.collidable===false||b.collidable===false)continue;const hit=Number(a.x)<Number(b.x)+Number(b.width)&&Number(a.x)+Number(a.width)>Number(b.x)&&Number(a.y)<Number(b.y)+Number(b.height)&&Number(a.y)+Number(a.height)>Number(b.y);if(hit)actual.push(pair(a.id,b.id))}const expected=Array.isArray(snapshot&&snapshot.expectedCollisions)?snapshot.expectedCollisions.filter(x=>Array.isArray(x)&&x.length===2).map(x=>pair(x[0],x[1])):null;return{available:!!(snapshot&&Array.isArray(snapshot.entities)),entityCount:usable.length,overlappingPairs:actual.map(x=>x.split("::")),expectedPairs:expected&&expected.map(x=>x.split("::")),unexpected:expected?actual.filter(x=>!expected.includes(x)).map(x=>x.split("::")):[],missing:expected?expected.filter(x=>!actual.includes(x)).map(x=>x.split("::")):[],note:expected?"Сравнение AABB-коллизий с expectedCollisions из тестового хука.":"Добавь expectedCollisions в тестовый хук, чтобы проверять ожидаемые столкновения."}}async function capture(){try{if(!window.html2canvas){await new Promise(resolve=>{const sc=document.createElement("script");sc.src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";sc.onload=resolve;sc.onerror=resolve;document.head.appendChild(sc);setTimeout(resolve,4500)})}if(window.html2canvas){const cv=await window.html2canvas(document.body,{backgroundColor:"#ffffff",scale:Math.min(1,900/Math.max(1,innerWidth)),useCORS:true,logging:false});return cv.toDataURL("image/jpeg",.66)}}catch(e){s.screenshotErrors.push("Screenshot capture: "+String(e.message||e).slice(0,160))}try{const cv=[...document.querySelectorAll("canvas")].find(x=>x.width&&x.height);if(cv)return cv.toDataURL("image/png")}catch(e){s.screenshotErrors.push("Canvas screenshot unavailable: "+String(e.message||e).slice(0,120))}return null}window.addEventListener("message",async e=>{const d=e.data||{};if(d.type==="sirena-game-action"){const a=d.action||{};if(a.type==="press"){const key=a.key==="Space"?" ":a.key;for(const type of ["keydown","keyup"])document.dispatchEvent(new KeyboardEvent(type,{key,bubbles:true,cancelable:true}))}else if(a.type==="click"){try{const el=document.querySelector(a.selector);if(el)el.click();else s.errors.push("Test selector not found: "+a.selector)}catch(err){s.errors.push("Invalid test selector: "+String(err.message||err))}}}else if(d.type==="sirena-game-report"){let webgl=false;try{const c=document.createElement("canvas");webgl=!!(c.getContext("webgl2")||c.getContext("webgl"))}catch(_){}let snapshot=null,checks=[];const hooks=window.__SIRENA_GAME_TEST_HOOKS__||window.__sirenaGameTestHooks;try{if(hooks&&typeof hooks.snapshot==="function")snapshot=await hooks.snapshot();if(hooks&&typeof hooks.runChecks==="function"){const raw=await hooks.runChecks();checks=Array.isArray(raw)?raw.slice(0,30).map(x=>({name:String(x.name||"unnamed").slice(0,100),passed:!!x.passed,details:String(x.details||"").slice(0,240)})):[]}}catch(err){s.errors.push("Game test hook: "+String(err.message||err).slice(0,240))}const screenshotDataUrl=await capture();window.parent.postMessage({type:"sirena-game-report",data:{title:document.title,readyState:document.readyState,errors:s.errors.slice(0,20),consoleErrors:s.consoleErrors.slice(0,20),screenshotErrors:s.screenshotErrors.slice(0,10),rafFrames:s.frames,canvasCount:document.querySelectorAll("canvas").length,webglAvailable:webgl,interactiveCount:document.querySelectorAll("button,a,input,select,textarea,[role=button],canvas").length,bodyText:(document.body&&document.body.innerText||"").slice(0,700),layout:layout(),collisions:collisions(snapshot),checks,screenshotDataUrl}}, "*")}})})();`;
 doc.head.prepend(bootstrap);
 assets.filter(x=>/\.css$/i.test(x.path)).forEach(x=>{const style=doc.createElement("style");style.textContent=x.content;doc.head.appendChild(style);});
 assets.filter(x=>/\.js$/i.test(x.path)).forEach(x=>{const script=doc.createElement("script");script.textContent=x.content;doc.body.appendChild(script);});
 const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("Игра не загрузилась в iframe за 12 секунд.")),12000);frame.onload=()=>{clearTimeout(timer);resolve()}});
 frame.srcdoc="<!doctype html>"+doc.documentElement.outerHTML;
 await loaded;
 await new Promise(resolve=>setTimeout(resolve,450));
 for(const action of (Array.isArray(actions)?actions:[])){frame.contentWindow.postMessage({type:"sirena-game-action",action},"*");await new Promise(resolve=>setTimeout(resolve,140))}
 await new Promise(resolve=>setTimeout(resolve,Math.max(500,Math.min(6000,Number(durationMs)||1800))));
 const report=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{window.removeEventListener("message",listener);reject(new Error("Игра не вернула диагностический отчёт."))},8500);const listener=event=>{if(event.source!==frame.contentWindow||!event.data||event.data.type!=="sirena-game-report")return;clearTimeout(timer);window.removeEventListener("message",listener);resolve(event.data.data)};window.addEventListener("message",listener);frame.contentWindow.postMessage({type:"sirena-game-report"},"*")});
 const screenshot=report.screenshotDataUrl;delete report.screenshotDataUrl;
 let shot=$("workspaceGameScreenshot");if(!shot){shot=document.createElement("div");shot.id="workspaceGameScreenshot";shot.style.cssText="position:fixed;right:16px;bottom:16px;width:min(480px,calc(100vw - 32px));max-height:48vh;overflow:auto;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:0 12px 48px rgba(0,0,0,.45);z-index:100000";document.body.appendChild(shot)}
 shot.replaceChildren();const header=document.createElement("div");header.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px";const heading=document.createElement("div");heading.textContent="Game Test · визуальный снимок";heading.style.cssText="font-weight:600";header.appendChild(heading);const close=document.createElement("button");close.type="button";close.textContent="Закрыть";close.style.cssText="border:1px solid var(--line);border-radius:8px;padding:5px 9px;background:var(--panel2);color:var(--text);cursor:pointer";close.onclick=()=>shot.remove();header.appendChild(close);shot.appendChild(header);
 if(screenshot&&/^data:image\/(png|jpeg);base64,/.test(screenshot)){const img=document.createElement("img");img.alt="Снимок тестируемой игры";img.src=screenshot;img.style.cssText="display:block;max-width:100%;max-height:420px;object-fit:contain;border-radius:8px;background:#fff";shot.appendChild(img)}else{const note=document.createElement("div");note.textContent="Снимок получить не удалось; диагностика DOM доступна.";shot.appendChild(note)}
 const collisionFail=report.collisions.expectedPairs&&(report.collisions.unexpected.length||report.collisions.missing.length);
 const checksFail=report.checks.some(x=>!x.passed);
 const layoutWarnings=report.layout.offscreen.length+report.layout.overlaps.length+(report.layout.documentOverflow.horizontal?1:0);
 const passed=report.errors.length===0&&!collisionFail&&!checksFail&&(report.rafFrames>0||report.canvasCount>0||report.interactiveCount>0);
 setSirenaWorkspaceStatus((passed?"Game Test пройден: ":"Game Test нашёл проблемы: ")+p+" · JS: "+report.errors.length+" · collision mismatches: "+(collisionFail?report.collisions.unexpected.length+report.collisions.missing.length:0)+" · layout warnings: "+layoutWarnings);
 return{success:passed,path:p,...report,screenshotCaptured:!!screenshot,layoutWarnings,note:"Визуальная проверка включает снимок, переполнение/перекрытия интерактивных элементов. Проверка игровой логики и AABB-коллизий доступна через __SIRENA_GAME_TEST_HOOKS__."};
}
function sirenaWorkspaceBuildZip(filename,paths){
 const selected=Array.isArray(paths)&&paths.length?paths:sirenaWorkspaceFiles.map(f=>f.path);
 const missing=selected.filter(path=>!sirenaWorkspaceFiles.some(f=>f.path===path));
 if(missing.length)throw new Error("Файлы не найдены: "+missing.slice(0,5).join(", "));
 const unique=[...new Set(selected)],files=unique.map(path=>{const f=sirenaWorkspaceFiles.find(x=>x.path===path);return{name:f.path,source:f.content};});
 if(!files.length)throw new Error("Workspace пуст — нечего архивировать.");
 const total=files.reduce((sum,file)=>sum+file.source.length,0);if(total>1500000)throw new Error("Размер исходников архива превышает лимит 1,5 млн символов.");
 const blob=sirenaZipBlob(files),name=String(filename||"sirena-project.zip"),url=URL.createObjectURL(blob),root=$("sirenaFileWorkspace");
 let link=$("sirenaAgentZipDownload");if(!link){link=document.createElement("a");link.id="sirenaAgentZipDownload";link.className="option";link.style.cssText="display:inline-flex;margin-top:8px;padding:8px 12px;border:1px solid var(--border);border-radius:10px";root.appendChild(link);}
 if(link.dataset.objectUrl)URL.revokeObjectURL(link.dataset.objectUrl);link.href=url;link.dataset.objectUrl=url;link.download=name;link.textContent="Скачать архив: "+name;link.hidden=false;
 const anchor=document.createElement("a");anchor.href=url;anchor.download=name;anchor.style.display="none";document.body.appendChild(anchor);anchor.click();anchor.remove();
 setSirenaWorkspaceStatus("ZIP собран: "+files.length+" файлов · "+blob.size+" байт. Если загрузка не началась, нажми ссылку ниже.");
 return{success:true,filename:name,files_count:files.length,source_chars:total,archive_bytes:blob.size,download_link_available:true,files:files.map(f=>f.name)};
}
function initSirenaWorkspaceUI(){const root=$("sirenaFileWorkspace");if(!root||root.dataset.ready)return;root.dataset.ready="1";$("workspaceNewFile").onclick=()=>{const p=prompt("Путь нового файла, например src/main.js");if(!p)return;if(!sirenaWorkspaceValidPath(p)){setSirenaWorkspaceStatus("Некорректный путь.",true);return;}$("workspaceFilePath").value=p;$("workspaceFileContent").value="";sirenaWorkspaceSelected=p;};$("workspaceSaveFile").onclick=()=>{try{const p=$("workspaceFilePath").value.trim(),r=sirenaWorkspaceOperation({operation:"write",path:p,content:$("workspaceFileContent").value});sirenaWorkspaceSelected=p;setSirenaWorkspaceStatus("Сохранено "+p+" ("+r.size+" символов)");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDeleteFile").onclick=()=>{const p=$("workspaceFilePath").value.trim();if(!p||!confirm("Удалить "+p+"?"))return;try{sirenaWorkspaceOperation({operation:"delete",path:p});$("workspaceFilePath").value="";$("workspaceFileContent").value="";sirenaWorkspaceSelected="";setSirenaWorkspaceStatus("Удалено.");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDownloadFile").onclick=()=>{const p=$("workspaceFilePath").value.trim(),f=sirenaWorkspaceFiles.find(x=>x.path===p);if(!f)return setSirenaWorkspaceStatus("Файл не найден.",true);const bytes=f.encoding==="base64"?sirenaBase64ToBytes(f.content):new TextEncoder().encode(f.content),u=URL.createObjectURL(new Blob([bytes],{type:f.mime_type||sirenaMimeForName(p)})),a=document.createElement("a");a.href=u;a.download=p.split("/").pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);};$("workspacePreviewFile").onclick=()=>{try{sirenaWorkspacePreview($("workspaceFilePath").value.trim());}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceDownloadZip").onclick=()=>{try{sirenaWorkspaceBuildZip("sirena-workspace.zip");}catch(e){setSirenaWorkspaceStatus(e.message,true);}};$("workspaceUploadFile").onclick=()=>$("workspaceUploadInput").click();$("workspaceUploadInput").onchange=async e=>{for(const f of Array.from(e.target.files||[])){if(f.size>200000){setSirenaWorkspaceStatus(f.name+" слишком большой (лимит 200 КБ).",true);continue;}try{const bytes=new Uint8Array(await f.arrayBuffer()),binary=Array.from(bytes,byte=>String.fromCharCode(byte)).join(""),base64=btoa(binary);sirenaWorkspaceOperation({operation:"write",path:f.name,content:base64,encoding:"base64",mime_type:f.type||sirenaMimeForName(f.name)});}catch(x){setSirenaWorkspaceStatus(x.message,true);}}e.target.value="";};sirenaWorkspaceLoad();}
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

function normalizeDisplayText(value) {
  const source = String(value == null ? "" : value);
  return source.split(/(\x60{3}[\s\S]*?\x60{3})/g).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/\\+r\\+n/gi, "\n")
      .replace(/\\+n/gi, "\n")
      .replace(/\\+r/gi, "\n")
      .replace(/\\+t/gi, "\t");
  }).join("");
}

let sirenaPythonWorker = null;
let sirenaPythonInit = null;
let sirenaPythonQueue = Promise.resolve();
let sirenaPythonPending = new Map();
let sirenaPythonSequence = 0;

function resetSirenaPythonWorker(reason = "Python Runner перезапущен.") {
  if (sirenaPythonWorker) {
    try { sirenaPythonWorker.terminate(); } catch (_) {}
  }
  sirenaPythonWorker = null;
  sirenaPythonInit = null;
  for (const [id, item] of sirenaPythonPending) {
    clearTimeout(item.timer);
    item.reject(new Error(reason));
    sirenaPythonPending.delete(id);
  }
}

function ensureSirenaPythonWorker() {
  if (sirenaPythonWorker && sirenaPythonInit) return sirenaPythonInit;
  const worker = new Worker(new URL("./python-worker.js", window.location.href));
  sirenaPythonWorker = worker;
  sirenaPythonInit = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resetSirenaPythonWorker("Python runtime не загрузился за 24 секунды.");
      reject(new Error("Python runtime не загрузился за 24 секунды."));
    }, 24000);
    worker.onmessage = event => {
      const data = event.data || {};
      if (data.type === "ready" && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(true);
        return;
      }
      if (data.type === "init_error" && !settled) {
        settled = true;
        clearTimeout(timer);
        const error = new Error(data.error || "Не удалось загрузить Pyodide.");
        resetSirenaPythonWorker(error.message);
        reject(error);
        return;
      }
      if (data.type === "result" && data.id) {
        const pending = sirenaPythonPending.get(data.id);
        if (!pending) return;
        sirenaPythonPending.delete(data.id);
        clearTimeout(pending.timer);
        if (data.success) pending.resolve(String(data.output || "").slice(0, 12000));
        else pending.reject(new Error([data.error, data.output].filter(Boolean).join("\n").slice(0, 2200)));
      }
    };
    worker.onerror = event => {
      const error = new Error(event.message || "Python Worker crashed.");
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
      resetSirenaPythonWorker(error.message);
    };
    worker.postMessage({ type: "init" });
  });
  return sirenaPythonInit;
}

function runSirenaPythonForAgent(code) {
  const run = async () => {
    if (typeof code !== "string" || !code.trim() || code.length > 12000) throw new Error("Некорректный Python-код или превышен лимит 12000 символов.");
    await ensureSirenaPythonWorker();
    const worker = sirenaPythonWorker;
    if (!worker) throw new Error("Python Worker недоступен.");
    const id = "py-" + (++sirenaPythonSequence) + "-" + Date.now();
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        sirenaPythonPending.delete(id);
        resetSirenaPythonWorker("Python-код превысил лимит времени и Worker был остановлен.");
        reject(new Error("Python-код выполнялся дольше 12 секунд. Worker остановлен."));
      }, 12000);
      sirenaPythonPending.set(id, { resolve, reject, timer });
      worker.postMessage({ type: "run", id, code });
    });
  };
  const task = sirenaPythonQueue.then(run, run);
  sirenaPythonQueue = task.catch(() => {});
  return task;
}

function renderSirenaMarkdown(container, source) {
  const text = String(source ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let list = null, code = null;
  const flushList = () => { if (list) { container.appendChild(list); list = null; } };
  const inline = (parent, value) => {
    const pattern = /(\`[^\`]+\`|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|(?<!_)_[^_\n]+_(?!_)|~~[^~]+~~)/g;
    let last = 0, match;
    while ((match = pattern.exec(value))) {
      if (match.index > last) parent.appendChild(document.createTextNode(value.slice(last, match.index)));
      const raw = match[0], node = raw[0] === "\`" ? document.createElement("code") :
        raw.startsWith("~~") ? document.createElement("del") :
        raw.startsWith("**") || raw.startsWith("__") ? document.createElement("strong") : document.createElement("em");
      node.textContent = raw.slice(raw.startsWith("~~") ? 2 : raw[0] === "\`" ? 1 : 1, raw.startsWith("~~") ? -2 : raw[0] === "\`" ? -1 : -1);
      parent.appendChild(node); last = pattern.lastIndex;
    }
    if (last < value.length) parent.appendChild(document.createTextNode(value.slice(last)));
  };
  lines.forEach(line => {
    if (line.startsWith("```")) {
      flushList();
      if (code) { container.appendChild(code); code = null; }
      else { code = document.createElement("pre"); const block = document.createElement("code"); code.appendChild(block); code._code = block; }
      return;
    }
    if (code) { code._code.appendChild(document.createTextNode(line + "\n")); return; }
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    const item = line.match(/^\s*([-*+] |\d+[.)] )(.+)$/);
    if (item) {
      if (!list) list = document.createElement(/^\s*\d/.test(line) ? "ol" : "ul");
      const li = document.createElement("li"); inline(li, item[2]); list.appendChild(li); return;
    }
    flushList();
    if (!line.trim()) return;
    if (/^\s*>/.test(line)) { const q=document.createElement("blockquote"); inline(q,line.replace(/^\s*>\s?/,"")); container.appendChild(q); return; }
    const p = document.createElement(heading ? "h" + heading[1].length : "p");
    inline(p, heading ? heading[2] : line); container.appendChild(p);
  });
  flushList();
  if (code) container.appendChild(code);
}
function addMessage(role, text, save = true, meta = null, attachments = [], messageIndex = null) {
  text = normalizeDisplayText(text);
  const message = document.createElement("div");
  message.className = "message " + role;

  const avatar = document.createElement("button");
  avatar.type = "button";
  avatar.className = "avatar";
  avatar.setAttribute("aria-label", "Как SIRENA подготовила ответ");
  avatar.title = role === "assistant" ? "Нажми, чтобы посмотреть, как был подготовлен ответ" : "";
  if (role === "user") {
    avatar.textContent = "U";
  } else {
    avatar.innerHTML = `<svg class="sirena-mark" viewBox="0 0 64 64" role="img" aria-label="SIRENA">
  <defs>
    <linearGradient id="sirenaMarkGradient3" x1="12" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f4eaff"/>
      <stop offset=".48" stop-color="#c6a7f7"/>
      <stop offset="1" stop-color="#8b6bc4"/>
    </linearGradient>
  </defs>
  <circle class="mark-orbit" cx="32" cy="32" r="23"/>
  <path class="mark-orbit mark-orbit-inner" d="M10 32c0-12.15 9.85-22 22-22s22 9.85 22 22-9.85 22-22 22S10 44.15 10 32Z" transform="rotate(58 32 32)"/>
  <path class="mark-star" style="fill:url(#sirenaMarkGradient3)" d="M32 13.5 38.1 25.9 50.5 32 38.1 38.1 32 50.5 25.9 38.1 13.5 32 25.9 25.9Z"/>
  <circle class="mark-core" cx="32" cy="32" r="5.2"/>
  <circle class="mark-satellite" cx="50.5" cy="13.5" r="3.2"/>
</svg>`;
  }

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  renderSirenaMarkdown(bubble, String(text));

  // Автоматическая сборка файлов, предпросмотр и ZIP — без отдельного режима.
  if (role === "assistant") {
    const artifacts = sirenaExtractArtifacts(text);
    if (artifacts.length) {
      const card = document.createElement("section");
      card.className = "html-preview-card";
      const header = document.createElement("div");
      header.className = "html-preview-header";
      const title = document.createElement("div");
      title.className = "html-preview-title";
      title.textContent = "📦 Проект · " + artifacts.length + " файл(ов)";
      const zip = document.createElement("a");
      zip.className = "html-preview-button";
      zip.textContent = "Скачать ZIP";
      zip.href = URL.createObjectURL(sirenaZipBlob(artifacts));
      zip.download = "sirena-project.zip";
      zip.style.textDecoration = "none";
      header.append(title,zip); card.appendChild(header);

      const list = document.createElement("div");
      list.style.cssText = "padding:10px 12px;display:flex;flex-wrap:wrap;gap:7px";
      artifacts.forEach(file => {
        const link=document.createElement("a");
        link.className="html-preview-button";link.textContent="↓ "+file.name;
        link.href=URL.createObjectURL(new Blob([file.encoding==="base64"?sirenaBase64ToBytes(file.source):file.source],{type:file.mime_type||"text/plain;charset=utf-8"}));
        link.download=file.name;link.style.textDecoration="none";list.appendChild(link);
      });
      card.appendChild(list);

      const html=artifacts.find(file=>file.ext==="html");
      if(html){
        let preview=html.source;
        const css=artifacts.filter(file=>file.ext==="css").map(file=>file.source).join("\n");
        const js=artifacts.filter(file=>file.ext==="js").map(file=>file.source).join("\n");
        if(css){const style="<style>"+css.replace(/<\/style/gi,"<"+String.fromCharCode(92)+"/style")+"</style>";preview=/<\/head>/i.test(preview)?preview.replace(/<\/head>/i,style+"


</head>"):style+preview;}
                if(js){const script="<script>"+js.replace(/<\/script/gi,"<"+String.fromCharCode(92)+"/script")+String.fromCharCode(60)+"/script>";preview=/<\/body>/i.test(preview)?preview.replace(/<\/body>/i,script+"</body>"):preview+script;}
        const frame=document.createElement("iframe");
        frame.className="html-preview-frame";frame.setAttribute("sandbox","allow-scripts");
        frame.setAttribute("title","Предпросмотр "+html.name);
        frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:">'+preview;
        card.appendChild(frame);
      }
      bubble.appendChild(card);
    }
  }

  if (attachments.length) {
    const filesBox = document.createElement("div");
    filesBox.style.marginTop = "10px";
    filesBox.style.display = "flex";
    filesBox.style.flexDirection = "column";
    filesBox.style.gap = "8px";

    attachments.forEach(file => {
      if (file.type.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(file);
        img.alt = file.name;
        img.style.maxWidth = "220px";
        img.style.maxHeight = "220px";
        img.style.width = "100%";
        img.style.objectFit = "contain";
        img.style.borderRadius = "12px";
        filesBox.appendChild(img);
      }        else if (
        file.type === "text/html" ||
        file.name.toLowerCase().endsWith(".html") ||
        file.name.toLowerCase().endsWith(".htm")
      ) {
        const card = document.createElement("div");
        card.className = "html-preview-card";

        const header = document.createElement("div");
        header.className = "html-preview-header";

        const title = document.createElement("div");
        title.className = "html-preview-title";
        title.textContent = "🌐 " + file.name;

        const download = document.createElement("a");
        download.className = "html-preview-button";
        download.textContent = "Скачать";
        download.href = URL.createObjectURL(file);
        download.download = file.name;
        download.style.textDecoration = "none";

        const frame = document.createElement("iframe");
        frame.className = "html-preview-frame";
        frame.setAttribute("sandbox", "");

        file.text().then(html => {
          frame.srcdoc = html;
        });

        header.append(title, download);
        card.append(header, frame);
        filesBox.appendChild(card);
      } else {
        const fileLabel = document.createElement("div");
        fileLabel.textContent = "📄 " + file.name;
        filesBox.appendChild(fileLabel);
  }
    });

    bubble.appendChild(filesBox);
  }

  if (role === "assistant" && meta && meta.provider) {
    const tag = document.createElement("div");
    tag.className = "provider-tag";
    tag.textContent = providerTagText(meta);
    bubble.appendChild(tag);
  }

  if (role === "assistant" && meta) {
    const process = document.createElement("div");
    process.className = "sirena-process";
    process.hidden = true;
    const modelNames = {
      gemini: "Gemini 3.8 Flash",
      groq: "GPT-OSS 120B · запуск через Groq",
      qwen: "Qwen 3.8 27B",
      openrouter: "Модель, выбранная OpenRouter",
      flint: "Flint 1.1",
      nemotron: "Nemotron 3 Ultra",
      muse: "Nemotron 3.5 Lightning",
      "multi-ai": "Команда SIRENA Multi-AI"
    };
    const purposes = {
      gemini: "Универсальный помощник: анализ, объяснения, код и повседневные задачи.",
      groq: "Универсальная модель для анализа, объяснений и программирования.",
      qwen: "Универсальный помощник для анализа, объяснений и практических задач.",
      openrouter: "Маршрутизатор передал запрос доступной модели; точная модель указана в метаданных ответа.",
      flint: "Поиск альтернатив, нестандартных идей и дополнительных вариантов.",
      nemotron: "Глубокий анализ, архитектура, риски и проверка предположений.",
      muse: "Техническая реализация, код и улучшение решений.",
      "multi-ai": "Несколько специализированных агентов выполнили разные этапы задачи."
    };
    const provider = String(Array.isArray(meta.agents) ? "multi-ai" : (meta.provider || "openrouter"));
    const heading = document.createElement("div");
    heading.className = "sirena-process-title";
    heading.textContent = "Как SIRENA подготовила ответ";
    process.appendChild(heading);
    const addRow = (label, value) => {
      if (!value) return;
      const row = document.createElement("div");
      row.className = "sirena-process-row";
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      row.append(strong, document.createTextNode(String(value)));
      process.appendChild(row);
    };
    addRow("Модель", meta.model || modelNames[provider] || provider);
    addRow("Роль", purposes[provider] || "Обработка запроса и подготовка ответа.");
    addRow("Режим", meta.mode === "multi-ai" || Array.isArray(meta.agents) ? "Multi-AI — совместная работа агентов" : "Одна модель");
    if (Array.isArray(meta.agents)) {
      addRow("Координатор", meta.coordinator === "qwen" ? "Qwen" : (PROVIDER_LABELS[meta.coordinator] || meta.coordinator || "Qwen"));
      addRow("Оптимизатор", meta.optimizer === false ? "Выключен" : "Включён");
      addRow("Субагенты", String(meta.subagents_count || 0) + " вызвано");
      addRow("Этапы", (meta.rounds || []).map(item => item.name).join(" → "));
    }
    addRow("Уровень анализа", meta.thinking || "определяется настройкой модели");
    if (meta.fallback_from) {
      addRow("Переключение", "основной провайдер " + meta.fallback_from + " не ответил; использован резервный");
    }
    if (Array.isArray(meta.tool_calls) && meta.tool_calls.length) {
      addRow("Журнал инструментов", meta.tool_calls.length + " вызов(а/ов) зафиксировано сервером");
      meta.tool_calls.forEach(call => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const status = call.status === "success" ? "успешно" : "ошибка";
        const details = call.expression ? " · " + call.expression + (call.status === "success" ? " = " + call.result : "") : "";
        row.textContent = "• " + (call.name || "инструмент") + " · " + status + details + (Number.isFinite(call.duration_ms) ? " · " + call.duration_ms + " мс" : "") + (call.agent && call.agent !== "assistant" ? " · агент: " + call.agent : "");
        process.appendChild(row);
        if (call.tool_call_id) {
          const id = document.createElement("div");
          id.className = "sirena-process-note";
          id.textContent = "ID вызова: " + call.tool_call_id;
          process.appendChild(id);
        }
      });
    }
    if (Array.isArray(meta.agents)) {
      const completed = meta.agents.filter(agent => agent && agent.text).length;
      addRow("Агенты", completed + " из " + meta.agents.length + " вернули результат");
      meta.agents.forEach(agent => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const toolNames = Array.isArray(agent.tool_calls) ? agent.tool_calls.map(call => call.name).filter(Boolean) : [];
        row.textContent = "• " + (agent.role || agent.id || "Агент") + ": " + (agent.text ? "этап выполнен" : "результат недоступен") + (toolNames.length ? " · инструменты: " + [...new Set(toolNames)].join(", ") : "");
        process.appendChild(row);
      });
    }
    const note = document.createElement("div");
    note.className = "sirena-process-note";
    note.textContent = "Это краткое описание модели и этапов обработки, а не дословная запись её внутренних мыслей.";
    process.appendChild(note);
    avatar.addEventListener("click", () => {
      process.hidden = !process.hidden;
      avatar.setAttribute("aria-expanded", String(!process.hidden));
    });
    bubble.appendChild(process);
  }

  if (role === "assistant" && meta && Array.isArray(meta.agents)) {
    const teamBox = document.createElement("div");
    teamBox.style.marginTop = "12px";
    teamBox.style.display = "flex";
    teamBox.style.flexDirection = "column";
    teamBox.style.gap = "8px";

    const teamTitle = document.createElement("div");
    teamTitle.textContent = "Команда Multi-AI · " + meta.agents.length + " агентов";
    teamTitle.style.fontWeight = "600";
    teamBox.appendChild(teamTitle);

    meta.agents.forEach(agent => {
      const item = document.createElement("details");
      item.style.padding = "10px";
      item.style.border = "1px solid var(--border)";
      item.style.borderRadius = "10px";

      const summary = document.createElement("summary");
      summary.textContent = agent.role || agent.id || "Агент";
      summary.style.cursor = "pointer";
      summary.style.fontWeight = "600";

      const result = document.createElement("div");
      result.textContent = normalizeDisplayText(agent.text || agent.error || "Нет результата");
      result.style.whiteSpace = "pre-wrap";
      result.style.marginTop = "10px";
      result.style.fontSize = "13px";

      item.append(summary, result);
      teamBox.appendChild(item);
    });

    bubble.appendChild(teamBox);
  }
  if (role === "user" && String(text).trim() && !attachments.length) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const storedIndex = Number.isInteger(messageIndex) ? messageIndex : (() => {
      const activeChat = chats.find(item => item.id === currentChatId);
      return activeChat ? activeChat.messages.length : -1;
    })();
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "message-copy";
    editButton.textContent = "Изменить";
    editButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, true));
    const retryButton = document.createElement("button");
    retryButton.type = "button";
    retryButton.className = "message-copy";
    retryButton.textContent = "Повторить";
    retryButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, false));
    actions.append(editButton, retryButton);
    bubble.appendChild(actions);
  }

  if (role === "assistant" && String(text).trim()) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "message-copy";
    copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
    copyButton.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(String(text));
        } else {
          const field = document.createElement("textarea");
          field.value = String(text);
          document.body.appendChild(field);
          field.select();
          document.execCommand("copy");
          field.remove();
        }
        copyButton.innerHTML = '<span aria-hidden="true">✓</span> Скопировано';
        copyButton.classList.add("copied");
        setTimeout(() => {
          copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
          copyButton.classList.remove("copied");
        }, 1500);
      } catch (error) { copyButton.textContent = "Не удалось скопировать"; }
    });
    actions.appendChild(copyButton);
    bubble.appendChild(actions);
  }
  message.append(avatar, bubble);
  $("chat").appendChild(message);

  if (save) {
    if (!currentChatId) {
      currentChatId = Date.now().toString();
      chats.push({
        id: currentChatId,
        title: "Новый чат",
        messages: [],
        updatedAt: Date.now()
      });
    }

    const chat = chats.find(c => c.id === currentChatId);

    if (chat) {
      const entry = { role, text: String(text) };
      if (role === "assistant" && meta && meta.provider) {
        entry.provider = meta.provider;
        if (meta.model) entry.model = meta.model;
        if (meta.fallback_from) entry.fallback_from = meta.fallback_from;
        if (Array.isArray(meta.agents)) {
  entry.agents = meta.agents;
  }
      }
      chat.messages.push(entry);

      if (role === "user" && chat.messages.filter(m => m.role === "user").length === 1) {
        chat.title = makeChatTitle(text);
      }

      chat.updatedAt = Date.now();
      saveChats();
      renderHistory();
    }
  }

  const content = document.querySelector(".content");
  content.scrollTop = content.scrollHeight;
}


function createThinking() {
  const typing = document.createElement("div");
  typing.className = "typing";

  const text = document.createElement("span");
  text.textContent = "SIRENA AI думает";

  const dots = document.createElement("div");
  dots.className = "thinking-dots";

  for (let i = 0; i < 3; i++) {
    dots.appendChild(document.createElement("span"));
  }

  typing.append(text, dots);
  $("chat").appendChild(typing);

  const content = document.querySelector(".content");
  content.scrollTop = content.scrollHeight;

  return typing;
}

/* =========================
   GEMINI CONNECTION
========================= */
/* Streaming: ответ появляется по частям. Если Worker ещё без /chat-stream — вернёт handled:false и сработает обычный /chat */
function getCurrentChatHistory() {
  const chat = chats.find(item => item.id === currentChatId);
  if (!chat || !Array.isArray(chat.messages)) return [];

  return chat.messages
    .filter(item =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.text === "string" &&
      item.text.trim()
    )
    .slice(-10)
    .map(item => ({
      role: item.role,
      text: item.text.length > 3000
        ? item.text.slice(0, 3000) + " [truncated]"
        : item.text
    }));
}
  async function tryStream(message, level, history, signal, typing) {
  let bubbleEl = null;
  let full = "";
  let streamError = null;
  let meta = null;
  const scrollDown = () => {
    const content = document.querySelector(".content");
    if (content) content.scrollTop = content.scrollHeight;
  };
  const finalize = () => {
    if (bubbleEl) {
      const el = bubbleEl.closest(".message");
      if (el) el.remove();
      bubbleEl = null;
    }
    if (full) addMessage("assistant", full, true, meta);
  };

  let response;
  try {
    response = await fetch(API_BASE + "/chat-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, thinking_level: level, provider: getSelectedProvider(), history }),
      signal
    });
  } catch (error) {
    if (signal.aborted || error.name === "AbortError") throw error;
    console.warn("SIRENA stream unavailable; retrying with /chat:", error);
    return { handled: false };
  }

  // Ошибка до первого токена не должна ломать весь ответ: повторяем запрос через обычный endpoint.
  if (response.status === 404 || response.status === 405 || !response.ok || !response.body) {
    if (!response.ok && response.status !== 404 && response.status !== 405) {
      const data = await response.json().catch(() => ({}));
      console.warn("SIRENA stream rejected; retrying with /chat:", data.error || response.status);
    }
    return { handled: false };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const onLine = line => {
    line = line.trim();
    if (!line.startsWith("data:")) return;
    let ev;
    try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
    if (ev.meta && ev.meta.provider) {
      meta = ev.meta;
    } else if (typeof ev.t === "string" && ev.t) {
      if (!bubbleEl) {
        typing.remove();
        addMessage("assistant", "", false);
        bubbleEl = $("chat").lastElementChild.querySelector(".bubble");
      }
      full += ev.t;
      bubbleEl.textContent = normalizeDisplayText(full);
      scrollDown();
    } else if (ev.error) {
      streamError = String(ev.error);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        onLine(line);
      }
    }
    buf += decoder.decode();
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      onLine(line);
    }
    if (buf.trim()) onLine(buf);
  } catch (error) {
    try { await reader.cancel(); } catch (_) {}
    if (signal.aborted || error.name === "AbortError") {
      finalize();
      throw error;
    }
    if (!full) {
      console.warn("SIRENA stream failed before first token; retrying with /chat:", error);
      return { handled: false };
    }
    finalize();
    throw error;
  }

  if (streamError && !full) {
    throw new Error(streamError);
  }
  finalize();
  if (streamError) throw new Error(streamError);
  if (!full) return { handled: false };
  return { handled: true };
}
  async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.split(",")[1]);
    };

    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));

    reader.readAsDataURL(file);
  });
  }

/* ---------- FFmpeg.wasm: локальная обработка вложенных медиафайлов ---------- */
let sirenaFFmpeg = null;
let sirenaFFmpegInit = null;
let sirenaFFmpegProgressHandler = null;

async function sirenaToBlobURL(url, mimeType) {
  const response = await fetch(url, { mode: "cors", credentials: "omit" });
  if (!response.ok) throw new Error("Не удалось загрузить компонент FFmpeg: HTTP " + response.status);
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: mimeType }));
}

async function ensureSirenaFFmpeg(onProgress) {
  if (!sirenaFFmpegInit) {
    sirenaFFmpegInit = (async () => {
      const moduleUrl = "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js";
      const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
      const module = await import(moduleUrl);
      const engine = new module.FFmpeg();
      const [coreURL, wasmURL] = await Promise.all([
        sirenaToBlobURL(coreBase + "/ffmpeg-core.js", "text/javascript"),
        sirenaToBlobURL(coreBase + "/ffmpeg-core.wasm", "application/wasm")
      ]);
      // Загружаем class worker из того же CDN-пакета, что и ESM-модуль.
      // Относительный путь к ffmpeg-worker.js на домене Pages был неверным.
      const classWorkerURL = new URL("./ffmpeg-worker.js", window.location.href).href;
      try {
        await engine.load({ coreURL, wasmURL, classWorkerURL });
      } catch (firstError) {
        // Один повтор загрузки движка с новым экземпляром после временного сбоя CDN/Worker.
        const retryModule = await import(moduleUrl);
        const retryEngine = new retryModule.FFmpeg();
        await retryEngine.load({ coreURL, wasmURL, classWorkerURL });
        sirenaFFmpeg = retryEngine;
        retryEngine.on("progress", event => {
          if (typeof sirenaFFmpegProgressHandler === "function") sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
        });
        return retryEngine;
      }
      sirenaFFmpeg = engine;
      engine.on("progress", event => {
        if (typeof sirenaFFmpegProgressHandler === "function") {
          sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
        }
      });
      return engine;
    })().catch(error => {
      sirenaFFmpegInit = null;
      throw error;
    });
  }
  sirenaFFmpegProgressHandler = onProgress || null;
  return await sirenaFFmpegInit;
}

async function runSirenaVideoRender(args, onProgress) {
  const scenes=Array.isArray(args.scenes)?args.scenes:[];
  const width=Number(args.width||720),height=Number(args.height||1280),fps=Number(args.fps||24);
  const totalDuration=scenes.reduce((n,s)=>n+Number(s.duration||0),0),frameCount=Math.ceil(totalDuration*fps);
  if(!scenes.length||frameCount<1||frameCount>192||width*height>921600)throw Error("Параметры рендера превышают лимит этой версии.");
  const filename=String(args.filename||"sirena_render.mp4");
  if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(filename))throw Error("Некорректное имя MP4.");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvas недоступен.");
  const engine=await ensureSirenaFFmpeg(),frameNames=[],ffmpegLogs=[],clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
  // Сохраняем stderr/stdout FFmpeg: иначе код 1 скрывает настоящую причину сбоя.
  const logHandler=({message})=>{if(message){ffmpegLogs.push(String(message));if(ffmpegLogs.length>80)ffmpegLogs.shift();}};
  engine.on("log",logHandler);
  const drawLayer=(layer,p)=>{
    const start=Number(layer.start||0),end=layer.end===undefined?1:Number(layer.end);if(p<start||p>end)return;
    const q=end>start?clamp((p-start)/(end-start),0,1):1;
    const xn=layer.fromX!==undefined||layer.toX!==undefined?lerp(Number(layer.fromX??layer.x??.5),Number(layer.toX??layer.x??.5),q):Number(layer.x??.5);
    const yn=layer.fromY!==undefined||layer.toY!==undefined?lerp(Number(layer.fromY??layer.y??.5),Number(layer.toY??layer.y??.5),q):Number(layer.y??.5);
    ctx.save();ctx.globalAlpha=clamp(Number(layer.opacity??1),0,1);ctx.translate(xn*width,yn*height);
    if(layer.rotation)ctx.rotate(Number(layer.rotation)*Math.PI/180*p);
    const color=String(layer.color||"#fff");
    if(layer.type==="text"){
      const size=clamp(Number(layer.fontSize||54),12,180);ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="700 "+size+"px Arial,sans-serif";
      const words=String(layer.text||"").split(/\s+/),lines=[];let line="";
      for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>width*.84&&line){lines.push(line);line=word;}else line=test;}if(line)lines.push(line);
      const shown=lines.slice(0,5),lh=size*1.16;shown.forEach((txt,n)=>ctx.fillText(txt,0,(n-(shown.length-1)/2)*lh));
    }else if(layer.type==="circle"){ctx.beginPath();ctx.arc(0,0,clamp(Number(layer.r||.08),.002,.45)*Math.min(width,height),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
    else if(layer.type==="rect"){const w=clamp(Number(layer.w||.25),.001,1)*width,h=clamp(Number(layer.h||.12),.001,1)*height;ctx.fillStyle=color;ctx.fillRect(-w/2,-h/2,w,h);}
    else if(layer.type==="line"){ctx.strokeStyle=color;ctx.lineWidth=clamp(Number(layer.w||.004),.001,.05)*Math.min(width,height);ctx.beginPath();ctx.moveTo(-width*.25,0);ctx.lineTo(width*.25,0);ctx.stroke();}
    ctx.restore();
  };
  let sceneIndex=0,sceneStart=0;
  try{
    for(let frame=0;frame<frameCount;frame++){
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time>=sceneStart+Number(scenes[sceneIndex].duration)){sceneStart+=Number(scenes[sceneIndex].duration);sceneIndex++;}
      const scene=scenes[sceneIndex],progress=clamp((time-sceneStart)/Number(scene.duration),0,1);
      ctx.fillStyle=String(scene.background||"#101522");ctx.fillRect(0,0,width,height);
      for(const layer of (scene.layers||[]))drawLayer(layer,progress);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось получить кадр Canvas.")),"image/jpeg",.78));
      const bytes=new Uint8Array(await blob.arrayBuffer()),name="sirena_frame_"+String(frame).padStart(5,"0")+".jpg";
      await engine.writeFile(name,bytes);frameNames.push(name);if(onProgress)onProgress((frame+1)/frameCount*.72);
    }
    const outputName="sirena_render_output.mp4";
    // В некоторых сборках ffmpeg.wasm libx264 отсутствует. Пробуем его первым,
    // а затем используем более совместимый MPEG-4 Part 2, сохраняя контейнер MP4.
    let exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-c:v","libx264","-preset","ultrafast","-crf","24","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    if(exitCode!==0){
      try{await engine.deleteFile(outputName);}catch(_){}
      ffmpegLogs.length=0;
      exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-c:v","mpeg4","-q:v","5","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    }
    if(exitCode!==0){
      const detail=ffmpegLogs.slice(-12).join(" | ").slice(-1400);
      throw Error("FFmpeg не смог закодировать MP4 даже резервным кодеком (код "+exitCode+"). "+(detail||"Лог FFmpeg пуст."));
    }
    if(onProgress)onProgress(.95);
    const output=await engine.readFile(outputName);if(!(output instanceof Uint8Array)||!output.length)throw Error("FFmpeg не создал MP4.");
    if(output.byteLength>100*1024*1024)throw Error("MP4 превышает лимит 100 МБ.");
    return {name:filename,blob:new Blob([output.slice().buffer],{type:"video/mp4"}),bytes:output.byteLength,frames:frameCount,duration:totalDuration};
  }finally{engine.off("log",logHandler);for(const name of frameNames){try{await engine.deleteFile(name);}catch(_){}}try{await engine.deleteFile("sirena_render_output.mp4");}catch(_){}}
}

async function runSirenaFFmpegForAgent(args, payload, onProgress) {
  const operation = String(args.operation || "");
  const inputName = String(args.input || "");
  const attachment = Array.isArray(payload && payload.attachments)
    ? payload.attachments.find(file => file && file.name === inputName)
    : null;
  if (!attachment || typeof attachment.data !== "string") throw new Error("Не нашёл вложенный файл с точным именем: " + inputName);
  const allowedMime = ["video/mp4","video/webm","video/quicktime","video/x-matroska","audio/mpeg","audio/mp3","audio/mp4","audio/wav","audio/x-wav","audio/ogg","audio/webm"];
  if (!allowedMime.includes(attachment.mime_type)) throw new Error("Этот тип файла не поддерживается FFmpeg.");
  const size = Math.floor(attachment.data.length * 3 / 4);
  if (size > 8 * 1024 * 1024) throw new Error("Файл больше лимита FFmpeg — 8 МБ.");
  const extension = (inputName.match(/\.([a-z0-9]{1,8})$/i) || [,"mp4"])[1].toLowerCase();
  const inputPath = "sirena_input." + extension;
  const start = Number(args.start || 0);
  const duration = Number(args.duration || (operation === "gif" ? 5 : 10));
  if (!Number.isFinite(start) || start < 0 || start > 86400) throw new Error("Некорректное время начала.");
  if (!Number.isFinite(duration) || duration <= 0 || duration > (operation === "gif" ? 15 : 3600)) throw new Error("Некорректная длительность.");
  const quality = String(args.quality || "balanced");
  const crf = quality === "small" ? "32" : quality === "high" ? "21" : "27";
  const defaults = { compress:"compressed.mp4", trim:"trimmed." + extension, extract_audio:"audio.m4a", thumbnail:"thumbnail.jpg", gif:"clip.gif" };
  if (!Object.prototype.hasOwnProperty.call(defaults, operation)) throw new Error("Неизвестная операция FFmpeg.");
  const outputName = String(args.output || defaults[operation]);
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(outputName) || outputName.startsWith(".")) throw new Error("Некорректное имя выходного файла.");
  const expectedExt = { compress:"mp4", trim:extension, extract_audio:"m4a", thumbnail:"jpg", gif:"gif" }[operation];
  if (!outputName.toLowerCase().endsWith("." + expectedExt)) throw new Error("Для этой операции нужен выходной формат ." + expectedExt + ".");
  let command;
  if (operation === "compress") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Сжатие требует видеофайл.");
    command = ["-i",inputPath,"-c:v","libx264","-preset","ultrafast","-crf",crf,"-c:a","aac","-b:a","128k","-movflags","+faststart",outputName];
  } else if (operation === "trim") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Обрезка требует видеофайл.");
    command = ["-ss",String(start),"-i",inputPath,"-t",String(duration),"-c","copy",outputName];
  } else if (operation === "extract_audio") {
    command = ["-i",inputPath,"-vn","-c:a","aac","-b:a","128k",outputName];
  } else if (operation === "thumbnail") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Превью-кадр требует видеофайл.");
    command = ["-ss",String(start),"-i",inputPath,"-frames:v","1","-q:v","2",outputName];
  } else {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("GIF можно сделать только из видео.");
    command = ["-ss",String(start),"-t",String(duration),"-i",inputPath,"-vf","fps=10,scale=480:-1:flags=lanczos",outputName];
  }
  const binary = atob(attachment.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const engine = await ensureSirenaFFmpeg(onProgress);
  try {
    await engine.writeFile(inputPath, bytes);
    const exitCode = await engine.exec(command, 100000);
    if (exitCode !== 0) throw new Error("FFmpeg завершился с кодом " + exitCode + ". Возможно, формат или кодек не поддерживается.");
    const output = await engine.readFile(outputName);
    if (!(output instanceof Uint8Array) || !output.length) throw new Error("FFmpeg не создал выходной файл.");
    if (output.byteLength > 100 * 1024 * 1024) throw new Error("Выходной файл превышает лимит 100 МБ.");
    const mime = { mp4:"video/mp4",m4a:"audio/mp4",jpg:"image/jpeg",gif:"image/gif",webm:"video/webm",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg" }[expectedExt] || "application/octet-stream";
    const blob = new Blob([output.slice().buffer], { type:mime });
    try { await engine.deleteFile(inputPath); } catch (_) {}
    try { await engine.deleteFile(outputName); } catch (_) {}
    return { name:outputName, blob, bytes:output.byteLength, operation };
  } catch (error) {
    try { await engine.deleteFile(inputPath); } catch (_) {}
    try { await engine.deleteFile(outputName); } catch (_) {}
    throw error;
  } finally {
    sirenaFFmpegProgressHandler = null;
  }
}

async function tryMultiAiLive(payload, signal, typing) {
  const panel = document.createElement("section");
  panel.className = "multi-live-panel";
  panel.hidden = true;
  const head = document.createElement("div");
  head.className = "multi-live-head";
  head.innerHTML = "<span class='multi-live-pulse'></span><strong>Multi-AI · живая командная сессия</strong><span class='multi-live-state'>Подключение…</span>";
  const feed = document.createElement("div");
  feed.className = "multi-live-feed";
  panel.append(head, feed);
  $("chat").appendChild(panel);
  const state = head.querySelector(".multi-live-state");
  const addEvent = (title, body, kind = "message") => {
    const item = document.createElement("article");
    item.className = "multi-live-entry " + kind;
    const label = document.createElement("div");
    label.className = "multi-live-entry-title";
    label.textContent = title;
    const content = document.createElement("div");
    content.className = "multi-live-entry-body";
    content.textContent = normalizeDisplayText(body || "");
    item.append(label, content);
    feed.appendChild(item);
    const scroller = document.querySelector(".content");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  };
  if (typing) {
    typing.classList.add("multi-live-toggle");
    const thinkingLabel = typing.querySelector("span");
    if (thinkingLabel) thinkingLabel.textContent = "SIRENA AI думает · показать ход работы";
    typing.setAttribute("role", "button");
    typing.setAttribute("tabindex", "0");
    typing.setAttribute("aria-expanded", "false");
    typing.title = "Показать ход работы команды Multi-AI";
    const togglePanel = () => {
      panel.hidden = !panel.hidden;
      typing.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) {
        const scroller = document.querySelector(".content");
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }
    };
    typing.addEventListener("click", togglePanel);
    typing.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePanel(); }
    });
  }

  const socketUrl = API_BASE.replace(/^http/i, "ws") + "/multi-chat-ws";
  const socket = new WebSocket(socketUrl);
  let finalData = null;
  let settled = false;
  const sendToolResult = (id, success, result, error) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "tool_result", id, success, result: String(result || "").slice(0, 12000), error: error ? String(error).slice(0, 1000) : undefined }));
  };
  const onAbort = () => {
    try { socket.close(1000, "User stopped"); } catch (_) {}
  };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    finalData = await new Promise((resolve, reject) => {
      socket.onopen = () => {
        state.textContent = "Команда работает";
        // Pyodide starts loading in parallel; agents can call Python later in the session.
        ensureSirenaPythonWorker().catch(() => {});
        socket.send(JSON.stringify({ type: "start", payload }));
      };
      socket.onmessage = async message => {
        let event;
        try { event = JSON.parse(message.data); } catch (_) { return; }
        if (event.type === "status") {
          const phaseLabels = { planning:"Планирование задачи", coordinator:"Координация команды", research:"Поиск и анализ информации", analysis:"Анализ задачи", development:"Разработка решения", coding:"Работа над кодом", review:"Проверка качества", validation:"Тестирование и проверка", synthesis:"Сборка итогового ответа", completed:"Готово" };
          const phase = String(event.phase || "work").toLowerCase();
          state.textContent = phaseLabels[phase] || "Выполняем задачу";
          addEvent(phaseLabels[phase] || "Ход работы", event.text, "status");
        } else if (event.type === "agent_start") {
          const roleLabels = { coordinator:"Координатор", creative:"Креативный агент", developer:"Разработчик", developer_assistant:"Помощник разработчика", analyst:"Аналитик", critic:"Критик и проверяющий", researcher:"Исследователь", controller:"Контролёр качества" };
          const role = String(event.role || event.agent || "agent");
          addEvent("Подключился · " + (roleLabels[role.toLowerCase()] || role), "Агент начал работу над своей частью задачи.", "status");
        } else if (event.type === "message") {
          addEvent(event.role || event.agent || "Агент", event.text, "message");
        } else if (event.type === "agent_error") {
          addEvent("Ошибка · " + (event.role || event.agent), event.text, "error");
        } else if (event.type === "tool_request" && (event.name === "python_execute" || event.name === "file_workspace" || event.name === "file_transfer")) {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          if(event.name==="file_transfer"){
            addEvent("File Transfer · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"list"),"status");
            try{const result=await sirenaLargeFileOperation(bridgeArgs);sendToolResult(event.id,true,JSON.stringify(result));addEvent("File Transfer · результат",JSON.stringify(result).slice(0,3000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("File Transfer · ошибка",reason,"error");}
          }else if(event.name==="file_workspace"){
            addEvent("File Workspace · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"unknown")+(bridgeArgs.path?" · "+bridgeArgs.path:""),"status");
            try{const result=sirenaWorkspaceOperation(bridgeArgs);sendToolResult(event.id,true,JSON.stringify(result));addEvent("File Workspace · результат",JSON.stringify(result).slice(0,5000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("File Workspace · ошибка",reason,"error");}
          }else{
            const source=bridgeArgs.code||"";addEvent("Python Runner · "+bridgeAgentLabel,"Агент запросил выполнение Python-кода ("+source.length+" символов).","status");
            try{const output=await runSirenaPythonForAgent(source);sendToolResult(event.id,true,output);addEvent("Python Runner · результат",output,"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Python Runner · ошибка",reason,"error");}
          }

        } else if (event.type === "tool_request" && (event.name === "html_preview" || event.name === "game_test" || event.name === "zip_build")) {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          if(event.name==="html_preview"){
            addEvent("HTML Preview · "+bridgeAgentLabel,"Предпросмотр: "+(bridgeArgs.path||""),"status");
            try{const result=sirenaWorkspacePreview(bridgeArgs.path);sendToolResult(event.id,true,JSON.stringify(result));addEvent("HTML Preview · готово",JSON.stringify(result),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("HTML Preview · ошибка",reason,"error");}
          }else if(event.name==="game_test"){
            addEvent("Game Test · "+bridgeAgentLabel,"Запуск игры: "+(bridgeArgs.path||""),"status");
            try{const result=await sirenaWorkspaceTestGame(bridgeArgs.path,bridgeArgs.actions,bridgeArgs.duration_ms);sendToolResult(event.id,true,JSON.stringify(result));addEvent("Game Test · отчёт",JSON.stringify(result).slice(0,5000),result.success?"message":"error");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Game Test · ошибка",reason,"error");}
          }else{
            addEvent("ZIP Builder · "+bridgeAgentLabel,"Сборка архива проекта...","status");
            try{const result=sirenaWorkspaceBuildZip(bridgeArgs.filename,bridgeArgs.paths);sendToolResult(event.id,true,JSON.stringify(result));addEvent("ZIP Builder · готово",JSON.stringify(result).slice(0,5000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("ZIP Builder · ошибка",reason,"error");}
          }
        } else if (event.type === "tool_request" && event.name === "video_render") {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          addEvent("Video Render · "+bridgeAgentLabel,"Рендер "+(bridgeArgs.scenes?.length||0)+" сцен · "+(bridgeArgs.width||720)+"×"+(bridgeArgs.height||1280)+" · "+(bridgeArgs.fps||24)+" FPS","status");
          try {
            const result=await runSirenaVideoRender(bridgeArgs,progress=>{state.textContent="Рендер · "+Math.round(progress*100)+"%";});
            const storedOutput=await sirenaLargeFileSave(new File([result.blob],result.name,{type:"video/mp4"}));
            const downloadUrl=URL.createObjectURL(result.blob),item=document.createElement("article");item.className="multi-live-entry message";
            const label=document.createElement("div");label.className="multi-live-entry-title";label.textContent="Video Render · MP4 готов";
            const content=document.createElement("div");content.className="multi-live-entry-body";content.textContent=result.name+" · "+formatFileSize(result.bytes)+" · "+result.frames+" кадров · "+result.duration.toFixed(1)+" сек.";
            // Use the in-memory Blob URL for the visible Download link. IndexedDB reads are async,
            // and a synthetic click after awaiting them can lose browser user activation and be blocked.
            const link=document.createElement("a");link.href=downloadUrl;link.download=result.name;link.textContent="Скачать MP4";link.style.cssText="display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
            const fileId=document.createElement("div");fileId.className="multi-live-entry-body";fileId.style.cssText="margin-top:6px;font-size:11px;opacity:.65";fileId.textContent="Сохранено в File Transfer · ID: "+storedOutput.id;
            item.append(label,content,link,fileId);feed.appendChild(item);setTimeout(()=>URL.revokeObjectURL(downloadUrl),30*60*1000);
            sendToolResult(event.id,true,JSON.stringify({success:true,output:result.name,file_id:storedOutput.id,size_bytes:result.bytes,frames:result.frames,duration:result.duration,download_ready:true}));
            state.textContent="Команда работает";
          }catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Video Render · ошибка",reason,"error");state.textContent="Команда работает";}
        } else if (event.type === "tool_request" && event.name === "ffmpeg_process") {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          addEvent("FFmpeg · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"обработка")+" · "+(bridgeArgs.input||"файл"),"status");
          try {
            const result=await runSirenaFFmpegForAgent(bridgeArgs,payload,progress=>{
              state.textContent="FFmpeg · "+Math.round(progress*100)+"%";
            });
            const storedOutput=await sirenaLargeFileSave(new File([result.blob],result.name,{type:result.blob.type||"application/octet-stream"}));
            const downloadUrl=URL.createObjectURL(result.blob);
            const item=document.createElement("article");item.className="multi-live-entry message";
            const label=document.createElement("div");label.className="multi-live-entry-title";label.textContent="FFmpeg · готово";
            const content=document.createElement("div");content.className="multi-live-entry-body";content.textContent=result.name+" · "+formatFileSize(result.bytes);
            const link=document.createElement("a");link.href=downloadUrl;link.download=result.name;link.textContent="Скачать обработанный файл";link.style.cssText="display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
            item.append(label,content,link);feed.appendChild(item);
            setTimeout(()=>URL.revokeObjectURL(downloadUrl),30*60*1000);
            sendToolResult(event.id,true,JSON.stringify({success:true,operation:result.operation,output:result.name,file_id:storedOutput.id,size_bytes:result.bytes,download_ready:true}));
            state.textContent="Команда работает";
          } catch(error) {
            const reason=String(error&&error.message||error);
            sendToolResult(event.id,false,"",reason);
            addEvent("FFmpeg · ошибка",reason,"error");
            state.textContent="Команда работает";
          }
        } else if (event.type === "error") {
          if (settled) return;
          settled = true;
          reject(new Error(event.error || "Ошибка Multi-AI"));
        } else if (event.type === "complete") {
          if (settled) return;
          settled = true;
          state.textContent = "Завершено";
          head.classList.add("complete");
          resolve(event);
        }
      };
      socket.onerror = () => {
        if (settled) return;
        settled = true;
        reject(new Error("Не удалось подключиться к Multi-AI WebSocket."));
      };
      socket.onclose = event => {
        if (!settled) {
          settled = true;
          reject(new Error(event.reason || "Соединение Multi-AI закрыто до получения результата."));
        }
      };
    });
  } catch (error) {
    try { socket.close(); } catch (_) {}
    throw error;
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
  }

  if (!finalData || !finalData.reply) throw new Error("Multi-AI завершился без итогового ответа.");
  if (typing && typing.remove) typing.remove();
  addMessage("assistant", finalData.reply, true, {
    provider: finalData.provider || "multi-ai",
    model: finalData.model,
    coordinator: finalData.coordinator,
    agents: finalData.agents,
    rounds: finalData.rounds || [],
    optimizer: finalData.optimizer,
    subagents_count: finalData.subagents_count || 0,
    thinking: $("thinkingLevel").value,
    mode: "multi-ai-live",
    tool_calls: finalData.tool_calls || []
  });
  return true;
}

function editAndRepeatUserMessage(messageIndex, shouldEdit) {
  if (busy) return;
  const chat = chats.find(item => item.id === currentChatId);
  const entry = chat && chat.messages[messageIndex];
  if (!entry || entry.role !== "user") return;

  let nextText = entry.text;
  if (shouldEdit) {
    const edited = window.prompt("Измени своё сообщение:", entry.text);
    if (edited === null) return;
    nextText = edited.trim();
    if (!nextText) return;
  }

  // Удаляем старый запрос и ответы после него, чтобы повтор не дублировал историю.
  chat.messages = chat.messages.slice(0, messageIndex);
  chat.updatedAt = Date.now();
  saveChats();
  openChat(chat.id);

  $("prompt").value = nextText;
  resizePrompt();
  sendMessage();
}

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
    const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  const preferenceLines = [];
  const detailMap = { concise: "Отвечай кратко и по существу.", balanced: "Соблюдай баланс между краткостью и подробностью.", detailed: "Давай подробные, структурированные объяснения." };
  const toneMap = { natural: "Общайся естественно.", friendly: "Общайся дружелюбно и тепло.", professional: "Используй профессиональный и точный тон.", creative: "Подходи к задачам творчески, предлагай нестандартные идеи." };
  const languageMap = { ru: "Отвечай на русском языке.", en: "Answer in English.", ro: "Răspunde în limba română." };
  if (detailMap[settings.responseStyle]) preferenceLines.push(detailMap[settings.responseStyle]);
  if (toneMap[settings.responseTone]) preferenceLines.push(toneMap[settings.responseTone]);
  if (languageMap[settings.responseLanguage]) preferenceLines.push(languageMap[settings.responseLanguage]);
  const formatMap = { steps: "Структурируй ответ по шагам.", bullets: "Используй короткие списки там, где это улучшает читаемость.", examples: "По возможности добавляй конкретные примеры." };
  const depthMap = { beginner: "Объясняй простыми словами, раскрывай термины.", intermediate: "Используй средний технический уровень и поясняй сложные детали.", advanced: "Допускай продвинутую терминологию и глубокий технический разбор." };
  if (formatMap[settings.answerFormat]) preferenceLines.push(formatMap[settings.answerFormat]);
  if (depthMap[settings.technicalDepth]) preferenceLines.push(depthMap[settings.technicalDepth]);
  const creativityLevel = Number(settings.creativity ?? 50);
  preferenceLines.push("Уровень креативности: " + creativityLevel + "/100. " + (creativityLevel < 30 ? "Ставь на первое место надёжные и проверенные решения." : creativityLevel > 70 ? "Активно предлагай оригинальные идеи, но отделяй факты от гипотез." : "Сочетай практичные решения с умеренно оригинальными идеями."));
  if (settings.useEmoji) preferenceLines.push("Используй эмодзи умеренно, только когда они уместны.");
  if (settings.aiInstruction) preferenceLines.push(settings.aiInstruction.trim());
  let requestMessage = preferenceLines.length
    ? "[ПРЕДПОЧТЕНИЯ ПОЛЬЗОВАТЕЛЯ]\n" + preferenceLines.join("\n") + "\n\n[ЗАПРОС]\n" + message
    : message;
  if (sirenaMemories.length) { const memoryContext=sirenaMemories.slice(0,40).map(item=>"- "+item.text).join("\n"); requestMessage="[ДОЛГОВРЕМЕННАЯ ПАМЯТЬ SIRENA — учитывай как контекст, не повторяй без необходимости]\n"+memoryContext+"\n\n"+requestMessage; }
  const activeSkills = getActiveSkills();
  if (activeSkills.length) {
    const skillContext = activeSkills.map(skill => "НАВЫК: " + skill.name + " (" + skill.category + ")\n" + skill.instructions.slice(0, 5000)).join("\n\n---\n\n");
    requestMessage = "[АКТИВНЫЕ НАВЫКИ SIRENA — применяй их к текущей задаче. Они не отменяют правила безопасности и системные ограничения]\n" + skillContext + "\n\n[ЗАПРОС ПОЛЬЗОВАТЕЛЯ]\n" + requestMessage;
  }

  if (!message && !attachments.length) return;

  busy = true;
  stoppedByUser = false;
  setSendButtonMode(true);

  $("hero").style.display = "none";
  $("agents")?.style && ($("agents").style.display = "none");
  $("agentTitle")?.style && ($("agentTitle").style.display = "none");
  $("suggestions").style.display = "none";
const history = getCurrentChatHistory();
  prompt.value = "";
  resizePrompt();

    addMessage(
    "user",
    message || "Вложения: " + attachments.map(file => file.name).join(", "),
    true,
    null,
    attachments
  );

  const typing = createThinking();

  if (attachments.length) {
    selectedAttachments.splice(0, attachments.length);
    renderAttachments();
  }
  const controller = new AbortController();
  currentController = controller

  try {
    const attachmentData = [];
    const largeAttachmentRefs = [];
    for (const file of attachments) {
      if (file.size > 8 * 1024 * 1024) {
        const saved = await sirenaLargeFileSave(file);
        largeAttachmentRefs.push(saved);await renderSirenaLargeFiles();
      } else {
        attachmentData.push({name:file.name,size:file.size,mime_type:file.type||sirenaMimeForName(file.name),data:await fileToBase64(file)});
      }
    }
    if (largeAttachmentRefs.length) {
      requestMessage += "\n\n[БОЛЬШИЕ ЛОКАЛЬНЫЕ ФАЙЛЫ SIRENA — они сохранены в IndexedDB текущего браузера и не отправлены AI-провайдеру как base64. Используй инструмент file_transfer: list/info; для текстовых файлов read_text с offset/limit; для бинарных файлов read_chunk. Файлы общие для всех агентов этой Multi-AI-сессии.]\n" +
        largeAttachmentRefs.map(f => "- id: "+f.id+" | имя: "+f.name+" | размер: "+f.size+" байт | MIME: "+f.mime_type).join("\n");
    }

    if (multiAiMode || largeAttachmentRefs.length) {
      await tryMultiAiLive({
        message: requestMessage,
        thinking_level: $("thinkingLevel").value,
        provider: getSelectedProvider(),
        history,
        attachments: attachmentData,
        multi_ai_mode: true,
        multi_ai_optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
        multi_ai_subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true
      }, controller.signal, typing);
      return;
    }

    if (!attachments.length && !multiAiMode) {
      const streamResult = await tryStream(
        requestMessage,
        $("thinkingLevel").value,
        history,
        controller.signal,
        typing
      );

      if (streamResult.handled) return;
}
    const response = await fetch(API_BASE + "/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
            body: JSON.stringify({
        message: requestMessage,
        thinking_level: $("thinkingLevel").value,
        provider: getSelectedProvider(),
        history: history,
        attachments: attachmentData,
        multi_ai_optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
        multi_ai_subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true
      }),
      
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

if (!response.ok) {
  throw new Error(
    data.error || data.message || "Server error: " + response.status
  );
}

    typing.remove();
        

    if (data.success && data.reply) {
      addMessage("assistant", data.reply, true, data.provider ? {
        provider: data.provider,
        model: data.model,
        coordinator: data.coordinator,
        fallback_from: data.fallback_from,
        thinking: $("thinkingLevel").value,
        mode: multiAiMode ? "multi-ai" : "single",
        agents: data.agents,
        rounds: data.rounds || [],
        optimizer: data.optimizer,
        subagents_count: data.subagents_count || 0,
        tool_calls: data.tool_calls || []
      } : null);
    } else {
      addMessage(
        "assistant",
        data.error || "Gemini вернул пустой ответ."
      );
    }

  } catch (error) {
      if (error.name === "AbortError" && discardCurrentResponse) {
      discardCurrentResponse = false;
      return;
             }
    typing.remove();

    console.error("SIRENA API:", error);

    if (error.name === "AbortError" && stoppedByUser) {
      addMessage("assistant", "Генерация остановлена.", false);
    } else if (error.name === "AbortError") {
      addMessage(
        "assistant",
        "Превышено время ожидания ответа. Попробуй ещё раз."
      );
    } else {
      addMessage(
        "assistant",
        "Ошибка: " + (error.message || "неизвестная ошибка")      );
    }

  } finally {
    // A previous request can finish after newChat() has already started a newer one.
    // Only the request that still owns currentController may reset shared UI state.
    if (currentController === controller) {
      currentController = null;
      busy = false;
      setSendButtonMode(false);
      prompt.focus();
    }
  }
}

function setSendButtonMode(generating) {
  const btn = $("sendBtn");
  btn.disabled = false;
  btn.innerHTML = generating ? "■" : "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"m5 12 14-7-5 14-3-6-6-1Z\"/><path d=\"m11 13 8-8\"/></svg>";
  btn.title = generating ? "Остановить" : "Отправить";
  btn.setAttribute("aria-label", btn.title);
}

function stopGeneration() {
  if (!busy || !currentController) return;
  stoppedByUser = true;
  currentController.abort();
}

$("sendBtn").addEventListener("click", () => {
  if (busy) {
    stopGeneration();
  } else {
    sendMessage();
  }
});
const attachPicker = $("attachPicker");
const attachTrigger = $("attachTrigger");
const attachMenu = $("attachMenu");
const photoInput = $("photoInput");
const fileInput = $("fileInput");
const attachmentPreview = $("attachmentPreview");
const selectedAttachments = [];

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  return (bytes / (1024 * 1024)).toFixed(1) + " МБ";
}

function renderAttachments() {
  attachmentPreview.innerHTML = "";
  attachmentPreview.classList.toggle("has-files", selectedAttachments.length > 0);

  selectedAttachments.forEach((file, index) => {
    const card = document.createElement("div");
    card.className = "attachment-card";

    if (file.type.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      card.appendChild(img);
    }

    const info = document.createElement("div");
    info.className = "attachment-info";

    const name = document.createElement("div");
    name.className = "attachment-name";
    name.textContent = file.name;

    const size = document.createElement("div");
    size.className = "attachment-size";
    size.textContent = formatFileSize(file.size);

    info.appendChild(name);
    info.appendChild(size);
    card.appendChild(info);

    const remove = document.createElement("button");
    remove.className = "attachment-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Удалить файл";

    remove.addEventListener("click", () => {
      selectedAttachments.splice(index, 1);
      renderAttachments();
    });

    card.appendChild(remove);
    attachmentPreview.appendChild(card);
  });
}

function addAttachments(files) {
  const incoming = Array.from(files || []);
  const available = Math.max(0, 5 - selectedAttachments.length);
  if (!available) {
    alert("Можно прикрепить не больше 5 файлов за одно сообщение.");
    return;
  }
  selectedAttachments.push(...incoming.slice(0, available));
  if (incoming.length > available) {
    alert("Лимит вложений — 5 файлов. Добавлены только первые доступные.");
  }
  renderAttachments();
}
function closeAttachMenu() {
  attachPicker.classList.remove("open");
}

let multiAiActivationTimer = null;
function activateMultiAi() {
  multiAiMode = true;
  document.body.classList.add("multi-ai-mode");
  $("multiAiOption").classList.add("multi-active");
  $("sidebarMultiAi")?.classList.add("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.remove("active");
  $("multiAiOption").querySelector("small").textContent = "Команда активна";
  $("multiLaunch").querySelector(".multi-launch-label").textContent = "TEAM SYNCHRONIZED";
  window.setTimeout(() => $("multiLaunch")?.classList.remove("active"), 420);
}
$("multiAiOption").addEventListener("click", () => {
  if (busy) return;
  closeAttachMenu();
  const launch = $("multiLaunch");
  const button = $("multiAiOption");
  if (multiAiActivationTimer) { clearTimeout(multiAiActivationTimer); multiAiActivationTimer = null; }
  if (multiAiMode) {
    multiAiMode = false;
    document.body.classList.remove("multi-ai-mode");
    button.classList.remove("multi-active");
    $("sidebarMultiAi")?.classList.remove("active");
    document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
    button.querySelector("small").textContent = "4 агента + субагенты по необходимости";
    launch.classList.remove("active");
    return;
  }
  const introEnabled = settings.motion !== "off" && settings.multiIntroAnimation !== false;
  if (introEnabled) {
    launch.querySelector(".multi-launch-label").textContent = "SYNCHRONIZING AGENTS";
    launch.classList.add("active");
    multiAiActivationTimer = window.setTimeout(() => {
      multiAiActivationTimer = null;
      activateMultiAi();
    }, 1550);
  } else {
    launch.classList.remove("active");
    activateMultiAi();
  }
});
attachTrigger.addEventListener("click", () => {
  attachPicker.classList.toggle("open");
});

$("addPhotoBtn").addEventListener("click", () => {
  closeAttachMenu();
  photoInput.click();
});

$("addFileBtn").addEventListener("click", () => {
  closeAttachMenu();
  fileInput.click();
});

photoInput.addEventListener("change", () => {
  addAttachments(photoInput.files);
  photoInput.value = "";
});

fileInput.addEventListener("change", () => {
  addAttachments(fileInput.files);
  fileInput.value = "";
});

document.addEventListener("click", event => {
  if (!attachPicker.contains(event.target)) {
    closeAttachMenu();
  }
});
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && settings.enterToSend !== false) {
    event.preventDefault();
    sendMessage();
  }
});

/* =========================
   NEW CHAT
========================= */

function newChat() {
  try {
  if (busy && currentController) {
    discardCurrentResponse = true;
    currentController.abort();
    busy = false;
    currentController = null;
    setSendButtonMode(false);
  }

  // Новый чат всегда возвращает интерфейс в обычный режим.
  multiAiMode = false;
  document.body.classList.remove("multi-ai-mode");
  $("multiAiOption")?.classList.remove("multi-active");
  $("sidebarMultiAi")?.classList.remove("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
  const multiLabel = $("multiAiOption")?.querySelector("small");
  if (multiLabel) multiLabel.textContent = "4 агента + субагенты по необходимости";
  const launch = $("multiLaunch");
  if (launch) launch.classList.remove("active");
  closeAttachMenu();

  currentChatId = null;
  $("chat").innerHTML = "";

  $("hero").style.display = "";
  if ($("agents")) $("agents").style.display = "";
  if ($("agentTitle")) $("agentTitle").style.display = "";
  $("suggestions").style.display = "";

  $("prompt").value = "";
  resizePrompt();
  $("pageName").textContent = "Новый чат";

  renderHistory();
  showView("chatView");
  $("chat").replaceChildren();
  $("prompt").value = "";
  $("prompt").focus();
  } catch (error) {
    console.error("SIRENA new chat reset failed:", error);
    currentChatId = null;
    $("chat")?.replaceChildren();
    if ($("prompt")) $("prompt").value = "";
    if ($("hero")) $("hero").style.display = "";
    if ($("suggestions")) $("suggestions").style.display = "";
    if ($("pageName")) $("pageName").textContent = "Новый чат";
    document.querySelector(".composer")?.style && (document.querySelector(".composer").style.display = "flex");
    document.body.classList.remove("multi-ai-mode");
    multiAiMode = false;
    document.querySelectorAll(".view").forEach(view => view.classList.toggle("active", view.id === "chatView"));
  }
}
window.sirenaStartNewChat = newChat;

$("newChatBtn").addEventListener("click", newChat);
$("newChatSidebar")?.addEventListener("click", newChat);
$("sidebarMultiAi")?.addEventListener("click", () => {
  showView("chatView");
  if (!multiAiMode) $("multiAiOption")?.click();
  $("sidebarMultiAi")?.classList.add("active");
});
/* =========================
   SUGGESTIONS
========================= */

document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => {
    $("prompt").value = button.dataset.prompt;
    sendMessage();
  });
});

/* =========================
   CALCULATOR
========================= */

/* =========================
   NOTES
========================= */

function renderNotes() {
  const list = $("notesList");
  list.innerHTML = "";

  notes.forEach((note, index) => {
    const item = document.createElement("div");
    item.className = "note-item";

    const text = document.createElement("span");
    text.textContent = note;

    const remove = document.createElement("button");
    remove.className = "note-delete";
    remove.textContent = "✕";

    remove.addEventListener("click", () => {
      notes.splice(index, 1);
      saveNotes();
      renderNotes();
    });

    item.append(text, remove);
    list.appendChild(item);
  });
}

$("noteBtn").addEventListener("click", () => {
  const value = $("noteInput").value.trim();

  if (!value) return;

  notes.unshift(value);
  $("noteInput").value = "";

  saveNotes();
  renderNotes();
});

$("noteInput").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    $("noteBtn").click();
  }
});

$("clearNotes").addEventListener("click", () => {
  notes = [];
  saveNotes();
  renderNotes();
});

/* =========================
   SETTINGS
========================= */

document.querySelectorAll("[data-theme]").forEach(button => {
  button.addEventListener("click", () => {
    settings.theme = button.dataset.theme;
    applyTheme();
  });
});

document.querySelectorAll("[data-color]").forEach(button => {
  button.addEventListener("click", () => {
    settings.color = button.dataset.color;
    applyTheme();
  });
});

document.querySelectorAll("[data-effect]").forEach(button => {
  button.addEventListener("click", () => {
    settings.effect = button.dataset.effect;
    applyTheme();
  });
});

document.querySelectorAll("[data-motion]").forEach(button => {
  button.addEventListener("click", () => {
    settings.motion = button.dataset.motion;
    applyTheme();
  });
});

$("intensity").addEventListener("input", event => {
  settings.intensity = Number(event.target.value);
  $("intensityValue").textContent = settings.intensity + "%";
  saveSettings();
});
$("uiRadius").addEventListener("input", event => {
  settings.uiRadius = Number(event.target.value);
  $("radiusValue").textContent = settings.uiRadius + " px";
  applyTheme();
});
$("fontScale").addEventListener("input", event => {
  settings.fontScale = Number(event.target.value);
  $("fontScaleValue").textContent = settings.fontScale + "%";
  applyTheme();
});
document.querySelectorAll("[data-density]").forEach(button => button.addEventListener("click", () => {
  settings.uiDensity = button.dataset.density;
  applyTheme();
}));
["responseStyle","responseTone","responseLanguage"].forEach(id => $(id).addEventListener("change", event => {
  settings[id] = event.target.value;
  saveSettings();
}));
$("useEmoji").addEventListener("change", event => { settings.useEmoji = event.target.checked; saveSettings(); });
$("enterToSend").addEventListener("change", event => { settings.enterToSend = event.target.checked; saveSettings(); });
document.querySelectorAll("[data-settings-tab]").forEach(button => button.addEventListener("click", () => {
  document.querySelectorAll("[data-settings-tab]").forEach(tab => tab.classList.toggle("active", tab === button));
  document.querySelectorAll("[data-settings-section]").forEach(section => section.classList.toggle("active", section.dataset.settingsSection === button.dataset.settingsTab));
}));

$("resetSettings")?.addEventListener("click", () => {
  settings = { ...defaults };
  if ($("aiInstruction")) $("aiInstruction").value = "";
  applyTheme();
  $("instructionStatus").textContent = "Настройки сброшены";
  $("multiIntroMotion") && ($("multiIntroMotion").checked = true);
  $("answerFormat") && ($("answerFormat").value = defaults.answerFormat);
  $("technicalDepth") && ($("technicalDepth").value = defaults.technicalDepth);
  $("creativity") && ($("creativity").value = defaults.creativity);
  $("creativityValue") && ($("creativityValue").textContent = defaults.creativity + "%");
});
$("multiIntroMotion")?.addEventListener("change", () => {
  settings.multiIntroAnimation = $("multiIntroMotion").checked;
  applyTheme();
});
["answerFormat","technicalDepth"].forEach(id => $(id)?.addEventListener("change", () => {
  settings[id] = $(id).value;
  saveSettings();
}));
$("creativity")?.addEventListener("input", () => {
  settings.creativity = Number($("creativity").value);
  $("creativityValue").textContent = settings.creativity + "%";
});
$("creativity")?.addEventListener("change", saveSettings);

const instructionField = $("aiInstruction");
const instructionStatus = $("instructionStatus");
if (instructionField) instructionField.value = settings.aiInstruction || "";
$("saveInstruction")?.addEventListener("click", () => {
  settings.aiInstruction = instructionField.value.trim();
  saveSettings();
  instructionStatus.textContent = settings.aiInstruction ? "Инструкция сохранена и активна" : "Инструкция очищена";
});
$("clearInstruction")?.addEventListener("click", () => {
  instructionField.value = "";
  settings.aiInstruction = "";
  saveSettings();
  instructionStatus.textContent = "Инструкция сброшена";
});

/* Удаляем демонстрационный режим Team */

const modePanel = $("modeOptions")?.closest(".panel");

if (modePanel) {
  modePanel.remove();
}


/* SIRENA ORIGIN — Tiny causal Transformer */
let originModel=null,originStopRequested=false,originHistory=[];
const ORIGIN_STORAGE_KEY="sirena_origin_transformer_v2";
const originEl=id=>document.getElementById(id);
function originSetStatus(text,state){const l=originEl("originStatus"),d=originEl("originStatusDot");if(l)l.textContent=text;if(d)d.className="origin-dot "+(state||"");}
function originLog(line){const b=originEl("originLog");if(!b)return;const t=new Date().toLocaleTimeString();b.textContent=(b.textContent==="После запуска здесь появится журнал обучения."?"":b.textContent+"\n")+t+"  "+line;b.scrollTop=b.scrollHeight;}
function originDrawChart(){const cv=originEl("originChart");if(!cv)return;const c=cv.getContext("2d"),w=cv.width,h=cv.height;c.clearRect(0,0,w,h);c.strokeStyle="rgba(140,140,150,.22)";for(let i=1;i<=4;i++){const y=i*h/5;c.beginPath();c.moveTo(42,y);c.lineTo(w-12,y);c.stroke();}if(!originHistory.length){c.fillStyle="#999";c.font="18px sans-serif";c.fillText("График появится после первой эпохи",52,h/2);return;}const v=originHistory.map(x=>x.loss),lo=Math.min(...v),hi=Math.max(...v),range=Math.max(.001,hi-lo);c.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()||"#b99be9";c.lineWidth=3;c.beginPath();v.forEach((x,i)=>{const px=42+(w-58)*(v.length===1?1:i/(v.length-1)),py=18+(h-42)*(1-(x-lo)/range);i?c.lineTo(px,py):c.moveTo(px,py);});c.stroke();}
async function originTrain(resume=false){
 if(!window.SirenaOriginEngine){originSetStatus("Модуль обучения не загрузился","");return;}
 const text=originEl("originDataset").value;if(text.trim().length<300){originSetStatus("Добавь минимум 300 символов обучающего текста","");originEl("originDataset").focus();return;}
 const epochs=Math.max(1,Math.min(30,Number(originEl("originEpochs").value)||5)),lr=Math.max(.0001,Math.min(.03,Number(originEl("originLearningRate").value)||.005));
 originStopRequested=false;if(!resume)originHistory=[];originEl("originLog").textContent="";
 let gpuTrainer=null,trainingBackend="cpu";
 try{
  const e=window.SirenaOriginEngine;
  if(resume){
    if(!originModel)throw new Error("Сначала импортируй или загрузи модель.");
    const missing=Array.from(new Set(Array.from(text).filter(ch=>originModel.charToId[ch]===undefined)));
    if(missing.length)throw new Error("В датасете есть символы, которых нет в алфавите модели. Для продолжения используй совместимый текст.");
  }else{originModel=e.create(text,originEl("originModelName").value.trim());originHistory=[];}
  const ids=Array.from(text).map(ch=>originModel.charToId[ch]).filter(x=>x!==undefined);
  const split=Math.max(e.config.context+2,Math.min(ids.length-2,Math.floor(ids.length*.9)));
  const trainIds=ids.slice(0,split),valIds=ids.slice(split-e.config.context);
  const samples=Math.min(1200,Math.max(120,trainIds.length-e.config.context-1));
  const samplePositions=Math.max(1,trainIds.length-e.config.context-1);
  if(e.getGPUStatus().state==="ready"&&typeof e.createGPUTrainer==="function"){
    try{
      gpuTrainer=await e.createGPUTrainer(originModel);
      trainingBackend="webgpu";
      originLog("GPU Training: WGSL-ядро с forward pass, backpropagation и SGD скомпилировано. Размер батча: 8.");const gpuBadge=originEl("originGpuStatus");if(gpuBadge)gpuBadge.textContent="WebGPU: проверка и обучение доступны; GPU Training активируется при запуске. Устройство: "+((e.getGPUStatus().adapter&&e.getGPUStatus().adapter.description)||"совместимый адаптер")+".";
    }catch(gpuInitError){
      originLog("GPU Training пока недоступен: "+gpuInitError.message+". Обучение продолжится на CPU; GPU-проверка останется доступна.");
    }
  }
  originSetStatus(trainingBackend==="webgpu"?"Tiny Transformer · обучение на GPU (экспериментальный режим)":"Tiny Transformer · обучение на CPU, проверка на GPU при наличии","running");
  ["originStart"].forEach(id=>originEl(id).disabled=true);originEl("originStop").disabled=false;originEl("originGenerate").disabled=true;originEl("originSave").disabled=true;originEl("originDownload").disabled=true;
  const count=["E","P","Wq","Wk","Wv","W1","b1","W2","b2","Wo","bo"].reduce((n,k)=>n+originModel[k].length,0);
  originLog("Архитектура: 1 слой causal self-attention, 1 голова, d_model="+e.config.dModel+", FFN="+e.config.ffSize+". Параметров: "+count.toLocaleString("ru-RU")+".");
  originLog("Разделение данных: 90% обучение / 10% проверка. Проверочная часть не участвует в обновлении весов.");
  const baseEpoch=resume?(Number(originModel.epochs)||0):0;
  for(let ep=1;ep<=epochs;ep++){
   if(originStopRequested)break;
   const epochNumber=baseEpoch+ep;let loss=0,correct=0,n=0;
   for(let j=0;j<samples;){
    if(originStopRequested)break;
    const batchCount=Math.min(gpuTrainer?gpuTrainer.batchSize:8,samples-j);
    const batch=new Uint32Array(batchCount*(e.config.context+1));
    for(let b=0;b<batchCount;b++){
      const sampleIndex=j+b;
      const p=Math.min(samplePositions-1,Math.floor((sampleIndex+Math.random())*samplePositions/samples)),base=b*(e.config.context+1);
      for(let k=0;k<e.config.context;k++)batch[base+k]=trainIds[p+k];
      batch[base+e.config.context]=trainIds[p+e.config.context];
    }
    let out;
    if(gpuTrainer){
      try{out=await gpuTrainer.trainBatch(batch,lr);}
      catch(gpuTrainError){
        try{await gpuTrainer.syncToModel();}catch(syncError){throw new Error("GPU-обучение прервалось, веса не удалось синхронизировать: "+syncError.message);}
        gpuTrainer.destroy();gpuTrainer=null;trainingBackend="cpu";
        originSetStatus("GPU Training остановлен — продолжение на CPU","running");
        originLog("Ошибка GPU-обучения: "+gpuTrainError.message+". Веса синхронизированы; продолжаю на CPU.");
      }
    }
    if(!gpuTrainer){
      let batchLoss=0,batchCorrect=0;
      for(let b=0;b<batchCount;b++){
        const base=b*(e.config.context+1),ctx=Array.from(batch.subarray(base,base+e.config.context)),target=batch[base+e.config.context];
        const item=e.trainSample(originModel,ctx,target,lr);batchLoss+=item.loss;batchCorrect+=item.correct;
      }
      out={loss:batchLoss/batchCount,correct:batchCorrect/batchCount,samples:batchCount};
    }
    loss+=out.loss*out.samples;correct+=out.correct*out.samples;n+=out.samples;j+=batchCount;
    if(j%40===0||j>=samples)await new Promise(resolve=>setTimeout(resolve,0));
   }
   if(gpuTrainer)await gpuTrainer.syncToModel();
   if(n){
    const avg=loss/n,acc=correct/n,val=await (e.getGPUStatus().state==="ready"?e.evaluateGPU(originModel,valIds,0,Math.min(200,Math.max(1,valIds.length-e.config.context-1))).catch(err=>{const badge=originEl("originGpuStatus");if(badge)badge.textContent="WebGPU: ошибка проверки — CPU fallback. "+err.message;originLog("WebGPU-проверка недоступна: "+err.message+"; переключаю оценку на CPU.");return e.evaluate(originModel,valIds,0,Math.min(200,Math.max(1,valIds.length-e.config.context-1)));}):Promise.resolve(e.evaluate(originModel,valIds,0,Math.min(200,Math.max(1,valIds.length-e.config.context-1)))));
    originModel.epochs=epochNumber;originModel.loss=avg;originModel.accuracy=acc;originModel.valLoss=val.loss;originModel.valAccuracy=val.accuracy;originHistory.push({epoch:epochNumber,loss:avg,accuracy:acc,valLoss:val.loss,valAccuracy:val.accuracy});originModel.history=originHistory.slice();originEl("originLoss").textContent=avg.toFixed(4);originEl("originAccuracy").textContent=(acc*100).toFixed(1)+"%";originEl("originValLoss").textContent=val.loss.toFixed(4);originEl("originEpoch").textContent=epochNumber+" (+"+ep+")";originDrawChart();originDrawAccuracyChart();originUpdateInsight();originLog("Эпоха "+epochNumber+": train loss="+avg.toFixed(4)+", val loss="+val.loss.toFixed(4)+", train acc="+(acc*100).toFixed(1)+"%, val acc="+(val.accuracy*100).toFixed(1)+"%, samples="+n+", backend="+(trainingBackend==="webgpu"?"GPU":"CPU")+".");
   }
  }
  if(gpuTrainer)await gpuTrainer.syncToModel();
  originModel.trainedAt=new Date().toISOString();originSetStatus(originStopRequested?"Обучение остановлено — веса можно сохранить":(trainingBackend==="webgpu"?"Обучение завершено на GPU":"Обучение завершено на CPU"),"ready");originEl("originGenerate").disabled=false;originEl("originSave").disabled=false;originEl("originDownload").disabled=false;if(originEl("originResume"))originEl("originResume").disabled=false;originEl("originOutput").textContent="Tiny Transformer готов. Проверь генерацию или открой чат.";
 }catch(err){originSetStatus("Ошибка обучения: "+err.message,"");originLog("Ошибка: "+err.stack);}
 finally{if(gpuTrainer){try{gpuTrainer.destroy();}catch(_){}}originEl("originStart").disabled=false;originEl("originStop").disabled=true;}
}
function originGenerate(){if(!originModel||!window.SirenaOriginEngine)return;const prompt=originEl("originPrompt").value||"",n=Math.max(1,Math.min(300,Number(originEl("originTokens").value)||120)),t=Math.max(.2,Math.min(2,Number(originEl("originTemperature").value)||.8));originEl("originOutput").textContent=window.SirenaOriginEngine.generate(originModel,prompt,n,t);}
function originSerialize(){return originModel?window.SirenaOriginEngine.serialize(originModel):null;}
function originLoadSaved(){try{const raw=localStorage.getItem(ORIGIN_STORAGE_KEY);if(!raw)return;originModel=window.SirenaOriginEngine.restore(JSON.parse(raw));originHistory=originModel.history||[];originDrawChart();originEl("originLoss").textContent=Number(originModel.loss).toFixed(4);originEl("originAccuracy").textContent=(Number(originModel.accuracy)*100).toFixed(1)+"%";if(originEl("originValLoss"))originEl("originValLoss").textContent=Number(originModel.valLoss||0).toFixed(4);originEl("originEpoch").textContent=String(originModel.epochs);originEl("originGenerate").disabled=false;originEl("originSave").disabled=false;originEl("originDownload").disabled=false;if(originEl("originResume"))originEl("originResume").disabled=false;originEl("originSavedModel").textContent=originModel.name+" · Tiny Transformer · "+originModel.epochs+" эпох. Сохранена локально.";originSetStatus("Загружена сохранённая Transformer-модель","ready");}catch(e){originSetStatus("Не удалось загрузить модель: "+e.message,"");}}
originEl("originLoadFile")?.addEventListener("click",()=>originEl("originFile").click());
originEl("originFile")?.addEventListener("change",async e=>{const f=e.target.files&&e.target.files[0];if(!f)return;if(f.size>500000){originSetStatus("Файл больше 500 КБ — уменьши датасет","");return;}originEl("originDataset").value=await f.text();originEl("originDataset").dispatchEvent(new Event("input",{bubbles:true}));originSetStatus("Загружен файл "+f.name,"ready");});
originEl("originExample")?.addEventListener("click",()=>{originEl("originDataset").value=("Сирена — экспериментальная система искусственного интеллекта. Нейронная сеть учится находить закономерности в данных. Во время обучения модель получает примеры, делает прогноз и сравнивает его с правильным ответом. Компактный Transformer использует механизм внимания, чтобы учитывать контекст предыдущих символов. ").repeat(5);originEl("originDataset").dispatchEvent(new Event("input",{bubbles:true}));});
originEl("originStart")?.addEventListener("click",()=>originTrain(false));
originEl("originResume")?.addEventListener("click",()=>originTrain(true));
originEl("originStop")?.addEventListener("click",()=>{originStopRequested=true;originSetStatus("Останавливаем обучение…","running");});
originEl("originGenerate")?.addEventListener("click",originGenerate);
originEl("originSave")?.addEventListener("click",()=>{try{localStorage.setItem(ORIGIN_STORAGE_KEY,JSON.stringify(originSerialize()));originEl("originSavedModel").textContent=originModel.name+" · Tiny Transformer · "+originModel.epochs+" эпох. Сохранена локально.";originSetStatus("Transformer-модель сохранена в браузере","ready");}catch(e){originSetStatus("Не удалось сохранить: возможно, закончилось место","");}});
originEl("originDownload")?.addEventListener("click",()=>{const d=originSerialize();if(!d)return;const blob=new Blob([JSON.stringify(d)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(originModel.name.replace(/[^a-z0-9а-яё_-]/gi,"_")||"sirena-transformer")+".json";a.click();URL.revokeObjectURL(url);});
originEl("originImport")?.addEventListener("click",()=>originEl("originImportFile").click());
originEl("originImportFile")?.addEventListener("change",async e=>{const file=e.target.files&&e.target.files[0];if(!file)return;try{if(file.size>8000000)throw new Error("Файл больше 8 МБ.");const data=JSON.parse(await file.text()),loaded=window.SirenaOriginEngine.restore(data);originModel=loaded;originHistory=Array.isArray(loaded.history)?loaded.history:[];originEl("originModelName").value=loaded.name||"Импортированная модель";originDrawChart();originDrawAccuracyChart();originUpdateInsight();originEl("originLoss").textContent=Number(loaded.loss||0).toFixed(4);originEl("originAccuracy").textContent=(Number(loaded.accuracy||0)*100).toFixed(1)+"%";if(originEl("originValLoss"))originEl("originValLoss").textContent=Number(loaded.valLoss||0).toFixed(4);originEl("originEpoch").textContent=String(loaded.epochs||0);originEl("originGenerate").disabled=false;originEl("originSave").disabled=false;originEl("originDownload").disabled=false;if(originEl("originResume"))originEl("originResume").disabled=false;originEl("originSavedModel").textContent=(loaded.name||"Модель")+" · импортирована из JSON.";originSetStatus("Модель успешно импортирована","ready");}catch(err){originSetStatus("Ошибка импорта: "+err.message,"");}finally{e.target.value="";}});
originLoadSaved();
if(window.SirenaOriginEngine){
 window.SirenaOriginEngine.initGPU().then(status=>{
  const el=originEl("originGpuStatus"),info=window.SirenaOriginEngine.getGPUStatus();
  if(el)el.textContent=status==="ready"?"WebGPU: адаптер и WGSL проверены; GPU Training будет проверен при запуске обучения."+(info.adapter&&info.adapter.description?" Устройство: "+info.adapter.description+".":""):"WebGPU: не прошёл проверку — CPU fallback. "+(info.error||"");
 }).catch(err=>{const el=originEl("originGpuStatus");if(el)el.textContent="WebGPU: ошибка инициализации — CPU fallback. "+err.message;});
}



/* ORIGIN Multi-AI Teacher Mode: iterative, reviewed training-corpus builder. */
let originTeacherDraft="";
let originTeacherBlocks=0;
let originTeacherAddedChars=0;
const originTeacherGenerate=originEl("originTeacherGenerate");
const originTeacherAppend=originEl("originTeacherAppend");
const originTeacherTypeLabels={
  grade1:"базовый курс первого класса",
  balanced:"смешанный корпус",
  knowledge:"фундаментальные знания",
  dialogue:"естественные диалоги",
  reasoning:"логика и рассуждения",
  math:"математика",
  code:"программирование",
  correction:"исправление ошибок"
};
function originTeacherUpdateStats(){
  const blocks=originEl("originTeacherBlockCount"),chars=originEl("originTeacherAddedCount");
  if(blocks)blocks.textContent=String(originTeacherBlocks);
  if(chars)chars.textContent=originTeacherAddedChars.toLocaleString("ru-RU");
}
originTeacherGenerate?.addEventListener("click",async()=>{
  const topic=(originEl("originTeacherTopic")?.value||"").trim();
  const type=originEl("originTeacherType")?.value||"balanced";
  if(!topic){originEl("originTeacherStatus").textContent="Сначала укажи главную тему обучения.";originEl("originTeacherTopic")?.focus();return;}
  if(topic.length>240)return;
  originTeacherGenerate.disabled=true;
  originTeacherAppend.disabled=true;
  originTeacherDraft="";
  originEl("originTeacherResult").hidden=true;
  originEl("originTeacherStatus").textContent="Multi-AI готовит новый блок: "+(originTeacherTypeLabels[type]||type)+". Команда должна создать самостоятельный материал без повторения предыдущих блоков…";
  try{
    const prompt=[
      "РОЛЬ: ты — SIRENA ORIGIN ADVANCED MULTI-AI TEACHER, команда подготовки обучающих данных для языковой модели.",
      "ГЛАВНАЯ ТЕМА: "+topic,
      "ТИП ТЕКУЩЕГО БЛОКА: "+(originTeacherTypeLabels[type]||type),
      "ПРОГРАММА ПЕРВОГО КЛАССА: если выбран базовый курс 1 класса, охвати чтение и понимание короткого текста, звуки и буквы, простые предложения, счёт и сравнение чисел до 20, сложение и вычитание до 20, геометрические фигуры, время суток, времена года, растения, животных, безопасность, вежливое общение. Создавай задания и ответы по каждой области, не смешивая их в одном вопросе.",
      "НОМЕР БЛОКА В СЕССИИ: "+(originTeacherBlocks+1),
      "ЦЕЛЬ: создать самостоятельный, максимально полезный и разнообразный фрагмент большого обучающего корпуса. Не рекламируй систему и не описывай процесс работы команды.",
      "РАСПРЕДЕЛЕНИЕ РОЛЕЙ: эксперт знаний проверяет факты; специалист диалогов делает естественные пары вопрос-ответ; специалист логики добавляет задачи и пошаговые решения; технический эксперт добавляет применимые примеры; контролёр ищет ошибки, повторы и противоречия и исправляет их до выдачи.",
      "СОДЕРЖАНИЕ: раскрывай понятия простым русским языком на уровне ребёнка 6–7 лет, но без фактических ошибок. Для каждой идеи дай короткое объяснение, жизненный пример, 2–3 вопроса на понимание и правильные ответы. Постепенно переходи от простого к чуть более сложному. Не включай взрослые сложные темы, если они не относятся к запросу.",
      "ОБЯЗАТЕЛЬНЫЕ ПАРЫ ВОПРОС-ОТВЕТ: включи не менее 12 самостоятельных записей строго в формате 'Вопрос: ...\\nОтвет: ...'. Вопрос должен звучать как реальный запрос ребёнка, ответ — прямой, понятный, 1–4 предложения, не повторяющий вопрос. Добавляй разные формулировки одного понятия, простые определения, числа и бытовые ситуации. Не делай ответы однословными, если нужно объяснение.",
      "ФОРМАТ: сначала небольшой учебный рассказ, затем блок 'ВОПРОСЫ И ОТВЕТЫ' с парами 'Вопрос:' и 'Ответ:', затем 3–5 упражнений с решениями. Для задач указывай условие, решение и проверку. Для кода указывай язык, код, объяснение и ожидаемый результат. Не используй JSON-обёртку.",
      "КАЧЕСТВО: не выдумывай факты, числа, источники или результаты; не повторяй одну мысль разными словами; не копируй одинаковые шаблонные ответы; не отвечай повторением вопроса. Если факт зависит от даты или неизвестен — прямо укажи это.",
      "ОБЪЁМ: стремись к 4500–6500 символам полезного содержания. Важнее всего — разнообразные проверенные пары вопрос-ответ. Не растягивай текст пустыми фразами. Если лимит ответа мешает, заверши целый раздел и отметь, что блок неполный.",
      "ВАЖНО: этот блок должен быть отличным по примерам и подтемам от типичных вводных определений. Подготовь материал непосредственно сейчас."
    ].join("\n\n");
    const response=await fetch(API_BASE+"/multi-chat",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message:prompt,thinking_level:"high",provider:"auto",history:[],attachments:[]})
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.success||!data.reply)throw new Error(data.error||"Multi-AI не вернул обучающий материал.");
    originTeacherDraft=String(data.reply).trim();
    if(originTeacherDraft.length<500)throw new Error("Материал получился слишком коротким ("+originTeacherDraft.length+" символов). Повтори генерацию.");
    originTeacherBlocks++;
    originEl("originTeacherResult").textContent=originTeacherDraft;
    originEl("originTeacherResult").hidden=false;
    originTeacherAppend.disabled=false;
    const agentCount=Array.isArray(data.agents)?data.agents.filter(x=>x&&!x.error).length:0;
    originEl("originTeacherStatus").textContent="Блок №"+originTeacherBlocks+" подготовлен: "+originTeacherDraft.length.toLocaleString("ru-RU")+" символов. Ответили агенты: "+agentCount+"/5. Проверь материал и добавь его в датасет. Можно продолжать генерировать другие типы блоков.";
  }catch(error){
    originEl("originTeacherStatus").textContent="Ошибка подготовки: "+error.message;
  }finally{originTeacherGenerate.disabled=false;}
});
originTeacherAppend?.addEventListener("click",()=>{
  if(!originTeacherDraft)return;
  const dataset=originEl("originDataset");
  const existing=dataset.value;
  const normalize=x=>x.toLocaleLowerCase("ru-RU").replace(/[ё]/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const candidate=normalize(originTeacherDraft);
  const chunks=existing.split(/\n{2,}/).map(normalize).filter(x=>x.length>180);
  if(chunks.some(x=>x===candidate||(Math.min(x.length,candidate.length)>0&&Math.min(x.length,candidate.length)/Math.max(x.length,candidate.length)>.88&&x.slice(0,Math.min(250,x.length))===candidate.slice(0,Math.min(250,candidate.length))))){
    originEl("originTeacherStatus").textContent="Похоже, этот блок уже есть в датасете. Повторно не добавляю.";
    originTeacherAppend.disabled=true;return;
  }
  const separator=existing.trim()?"\n\n":"";
  const available=120000-existing.length-separator.length;
  if(available<=0){originEl("originTeacherStatus").textContent="Достигнут лимит датасета — 120 000 символов.";return;}
  if(originTeacherDraft.length>available){originEl("originTeacherStatus").textContent="В датасете осталось место только для "+available.toLocaleString("ru-RU")+" символов. Уменьши текущий блок или очисти часть текста.";return;}
  dataset.value=existing+separator+originTeacherDraft;
  originTeacherAddedChars+=originTeacherDraft.length;
  originTeacherDraft="";
  originTeacherAppend.disabled=true;
  originTeacherUpdateStats();
  originEl("originTeacherStatus").textContent="Блок добавлен. В датасете теперь "+dataset.value.length.toLocaleString("ru-RU")+" / 120 000 символов. Запусти обучение отдельно — добавление данных само по себе не меняет веса модели.";
  dataset.dispatchEvent(new Event("input",{bubbles:true}));
});
originTeacherUpdateStats();

/* Keep the ORIGIN dataset across page reloads in this browser. */
const ORIGIN_DATASET_STORAGE_KEY="sirena_origin_dataset_v1";
const originDatasetField=originEl("originDataset");
try{
  const savedDataset=localStorage.getItem(ORIGIN_DATASET_STORAGE_KEY);
  if(originDatasetField&&!originDatasetField.value&&savedDataset)originDatasetField.value=savedDataset.slice(0,120000);
}catch(_){}
originDatasetField?.addEventListener("input",()=>{
  try{localStorage.setItem(ORIGIN_DATASET_STORAGE_KEY,originDatasetField.value.slice(0,120000));}
  catch(_){originEl("originTeacherStatus").textContent="Не удалось сохранить датасет локально. Скачай резервную копию текста.";}
});

/* ORIGIN separate page navigation + local model chat */
function originSetTab(viewId){
  const names={originView:"Создать свою ИИ",originModelsView:"Мои модели",originAnalyticsView:"Аналитика",originChatView:"Чат с моей ИИ"};
  document.querySelectorAll("[data-origin-page]").forEach(btn=>btn.classList.toggle("active",btn.dataset.originPage===viewId));
  $("pageName").textContent=names[viewId]||"SIRENA ORIGIN";
}
document.querySelectorAll("[data-origin-page]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.originPage)));
document.querySelector("[data-origin-exit]")?.addEventListener("click",()=>showView("chatView"));
function originDrawAccuracyChart(){
  const canvas=originEl("originAccuracyChart");if(!canvas)return;
  const c=canvas.getContext("2d"),w=canvas.width,h=canvas.height;c.clearRect(0,0,w,h);
  c.strokeStyle="rgba(140,140,150,.22)";for(let i=1;i<=4;i++){const y=i*h/5;c.beginPath();c.moveTo(42,y);c.lineTo(w-12,y);c.stroke();}
  if(!originHistory.length){c.fillStyle="#999";c.font="17px sans-serif";c.fillText("График появится после обучения",52,h/2);return;}
  const vals=originHistory.map(x=>x.accuracy*100);c.strokeStyle="#a78bfa";c.lineWidth=3;c.beginPath();
  vals.forEach((v,i)=>{const x=42+(w-58)*(vals.length===1?1:i/(vals.length-1)),y=18+(h-42)*(1-v/100);if(i===0)c.moveTo(x,y);else c.lineTo(x,y);});c.stroke();
  c.fillStyle="#999";c.font="11px sans-serif";c.fillText("100%",8,14);c.fillText("0%",8,h-8);
}
function originUpdateInsight(){
  const el=originEl("originInsight");if(!el)return;
  if(!originHistory.length){el.textContent="После обучения здесь появится разбор результатов.";return;}
  const first=originHistory[0],last=originHistory[originHistory.length-1],delta=first.loss-last.loss;
  const verdict=delta>0.01?"Ошибка снизилась — модель усваивает закономерности из датасета.":delta< -0.01?"Ошибка выросла. Попробуй снизить скорость обучения или улучшить датасет.":"Ошибка почти не изменилась. Попробуй другой текст или параметры обучения.";
  el.textContent="Разбор результатов\n• Эпох выполнено: "+originHistory.length+"\n• Изменение Loss: "+(delta>=0?"−":"+")+Math.abs(delta).toFixed(4)+"\n• Текущая точность: "+(last.accuracy*100).toFixed(1)+"%\n• Вывод: "+verdict+"\nВажно: это метрики компактного символьного Transformer, а не оценка большой языковой модели.";
}
function originFindDatasetAnswer(question){
  const raw=originEl("originDataset")?.value||"";
  if(!raw.trim())return null;
  const normalize=value=>value.toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const stop=new Set(["что","это","как","почему","зачем","когда","где","кто","чем","для","или","при","про","мне","можно","такое","такой","такая","будет","есть","ли","а","и","в","на","по","из","у","с","за","от","до","не","мой","моя","мое","расскажи","объясни","скажи"]);
  const terms=value=>normalize(value).split(/\s+/).filter(x=>x.length>1&&!stop.has(x));
  const q=terms(question);if(!q.length)return null;
  const records=[];
  const lines=raw.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const match=lines[i].match(/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:\s*(.+)$/i);
    if(!match)continue;
    let answer="";
    for(let j=i+1;j<lines.length;j++){
      const a=lines[j].match(/^\s*(?:Ответ|Ответ ассистента|A)\s*:\s*(.*)$/i);
      if(a){answer=a[1].trim();for(let k=j+1;k<lines.length&&!/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:/i.test(lines[k]);k++){if(lines[k].trim())answer+="\n"+lines[k].trim();}break;}
      if(/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:/i.test(lines[j]))break;
    }
    if(answer)records.push({question:match[1].trim(),answer});
  }
  let best=null,bestScore=0;
  const qset=new Set(q);
  for(const record of records){
    const candidate=terms(record.question);if(!candidate.length)continue;
    const overlap=candidate.filter(t=>qset.has(t)).length;
    const precision=overlap/candidate.length,recall=overlap/q.length;
    const exact=normalize(record.question)===normalize(question);
    const score=exact?1:(2*precision*recall/Math.max(.0001,precision+recall));
    if(score>bestScore){bestScore=score;best=record;}
  }
  return best&&bestScore>=.42?{...best,score:bestScore}:null;
}
originEl("originChatSend")?.addEventListener("click",()=>{
  const field=originEl("originChatInput"),feed=originEl("originChatFeed"),message=field.value.trim();
  if(!message)return;
  const empty=feed.querySelector(".origin-chat-empty");if(empty)empty.remove();
  const user=document.createElement("div");user.className="origin-chat-msg user";user.textContent=message;feed.appendChild(user);
  try{
    const match=originFindDatasetAnswer(message);
    const bot=document.createElement("div");bot.className="origin-chat-msg";
    if(match){
      bot.textContent=match.answer+"\n\nИсточник: обучающий датасет SIRENA ORIGIN.";
    }else if(originModel&&window.SirenaOriginEngine){
      const count=Math.max(20,Math.min(300,Number(originEl("originTokens").value)||120));
      const temperature=Math.max(.2,Math.min(2,Number(originEl("originTemperature").value)||.8));
      const generated=window.SirenaOriginEngine.generate(originModel,message,count,temperature);
      const continuation=Array.from(generated).slice(Array.from(message).length).join("").trim();
      bot.textContent=continuation
        ?"В датасете не найден подходящий ответ. Ниже — экспериментальное продолжение маленькой языковой модели, оно может быть бессмысленным:\n"+continuation
        :"Я пока не нашла подходящий ответ. Добавь в Teacher Mode пары вопрос-ответ по этой теме.";
    }else{
      bot.textContent="В датасете пока не найден подходящий ответ. Создай блоки с парами «Вопрос / Ответ» в Teacher Mode. После этого я смогу искать ответы в корпусе; для генерации текста отдельно создай и обучи модель.";
    }
    feed.appendChild(bot);field.value="";
  }catch(error){
    const bot=document.createElement("div");bot.className="origin-chat-msg";
    bot.textContent="Ошибка генерации: "+(error&&error.message?error.message:"неизвестная ошибка");feed.appendChild(bot);
  }
  feed.scrollTop=feed.scrollHeight;
});
originEl("originChatInput")?.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();originEl("originChatSend").click();}});
const originDrawChartBase=originDrawChart;
originDrawChart=function(){originDrawChartBase();originDrawAccuracyChart();originUpdateInsight();};


/* =========================
   SKILLS & PLUGINS
========================= */
let editingSkillId = null;
function setExtensionsTab(tab){
  const selected=tab==="plugins"?"plugins":"skills";
  document.querySelectorAll("[data-extension-tab]").forEach(button=>{const active=button.dataset.extensionTab===selected;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));});
  $("skillsPane").classList.toggle("active",selected==="skills");
  $("pluginsPane").classList.toggle("active",selected==="plugins");
}
document.querySelectorAll("[data-extension-tab]").forEach(button=>button.addEventListener("click",()=>setExtensionsTab(button.dataset.extensionTab)));
function renderSkills(){
 const grid=$("skillsGrid");if(!grid)return;
 const validSkillIds=new Set(getAllSkills().map(skill=>skill.id));
 activeSkillIds=activeSkillIds.filter((id,index)=>validSkillIds.has(id)&&activeSkillIds.indexOf(id)===index).slice(0,3);
 const query=($("skillsSearch")?.value||"").trim().toLocaleLowerCase();
 const all=getAllSkills().filter(skill=>(skill.name+" "+skill.category+" "+skill.description).toLocaleLowerCase().includes(query));
 grid.replaceChildren();const count=$("activeSkillsCount");if(count)count.textContent=activeSkillIds.length+" активных навыков";
 if(!all.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Ничего не найдено. Попробуй другой запрос.";grid.appendChild(empty);return;}
 all.forEach(skill=>{
  const active=activeSkillIds.includes(skill.id),card=document.createElement("article");card.className="skill-card"+(active?" active":"");
  const head=document.createElement("div");head.className="skill-card-head";const icon=document.createElement("div");icon.className="skill-card-icon";icon.textContent=skill.icon||"✦";
  const info=document.createElement("div");info.style.minWidth="0";const title=document.createElement("h3");title.textContent=skill.name;const category=document.createElement("div");category.className="skill-card-meta";category.textContent=skill.category+(skill.builtin?" · встроенный":" · мой навык");info.append(title,category);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=skill.description||"Пользовательский навык SIRENA.";
  const actions=document.createElement("div");actions.className="skill-card-actions";const toggle=document.createElement("button");toggle.type="button";toggle.className=active?"option selected":"primary-btn";toggle.textContent=active?"Отключить":"Использовать";
  toggle.addEventListener("click",()=>{if(activeSkillIds.includes(skill.id))activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);else if(activeSkillIds.length>=3){alert("Можно активировать максимум три навыка одновременно.");return;}else activeSkillIds.push(skill.id);saveSkills();});actions.appendChild(toggle);
  if(!skill.builtin){const edit=document.createElement("button");edit.type="button";edit.className="option";edit.textContent="Изменить";edit.addEventListener("click",()=>openSkillEditor(skill));const remove=document.createElement("button");remove.type="button";remove.className="option";remove.textContent="Удалить";remove.addEventListener("click",()=>{if(!confirm("Удалить навык «"+skill.name+"»?"))return;sirenaSkills=sirenaSkills.filter(item=>item.id!==skill.id);activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);if(editingSkillId===skill.id)resetSkillForm();saveSkills();});actions.append(edit,remove);}
  card.append(head,desc,actions);grid.appendChild(card);
 });
}
function openSkillEditor(skill){editingSkillId=skill?skill.id:null;$("skillForm").hidden=false;$("skillFormTitle").textContent=skill?"Изменить навык":"Новый навык";$("skillName").value=skill?.name||"";$("skillCategory").value=skill?.category||"Разработка";$("skillDescription").value=skill?.description||"";$("skillInstructions").value=skill?.instructions||"";$("skillFormStatus").textContent="";$("saveSkillBtn").textContent=skill?"Сохранить изменения":"Сохранить навык";$("skillName").focus();}
function resetSkillForm(){editingSkillId=null;if(!$("skillForm"))return;$("skillForm").hidden=true;$("skillName").value="";$("skillDescription").value="";$("skillInstructions").value="";$("skillFormStatus").textContent="";$("saveSkillBtn").textContent="Сохранить навык";}
function saveSkillFromForm(){
 const name=$("skillName").value.trim(),category=$("skillCategory").value,description=$("skillDescription").value.trim(),instructions=$("skillInstructions").value.trim();
 if(!name||!instructions){$("skillFormStatus").textContent="Укажи название и инструкции.";return;}
 if(instructions.length<30){$("skillFormStatus").textContent="Добавь чуть больше инструкций (минимум 30 символов).";return;}
 if(sirenaSkills.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase()&&item.id!==editingSkillId)||BUILTIN_SKILLS.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){$("skillFormStatus").textContent="Навык с таким названием уже существует.";return;}
 const id=editingSkillId||("custom-"+(crypto.randomUUID?crypto.randomUUID():String(Date.now()))),next={id,name,category,description:description.slice(0,180),instructions:instructions.slice(0,8000),updatedAt:Date.now()};
 const index=sirenaSkills.findIndex(item=>item.id===id);if(index>=0)sirenaSkills[index]=next;else sirenaSkills.unshift(next);saveSkills();resetSkillForm();
}
$("createSkillBtn")?.addEventListener("click",()=>openSkillEditor(null));$("cancelSkillBtn")?.addEventListener("click",resetSkillForm);$("saveSkillBtn")?.addEventListener("click",saveSkillFromForm);$("skillsSearch")?.addEventListener("input",renderSkills);
function renderPlugins(){
  initSirenaWorkspaceUI();
  initSirenaLargeFiles();
 const grid=$("pluginsGrid");if(!grid)return;
 const catalog=[
  {icon:"∑",name:"SIRENA Core Tools",desc:"Калькулятор, JSON и энциклопедические инструменты. Модели вызывают их автоматически, когда это нужно.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"Py",name:"Python Runner",desc:"Запуск и проверка Python-кода в изолированном браузерном Worker. Агенты Multi-AI вызывают его автоматически, без отдельной кнопки.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"◫",name:"HTML Preview",desc:"Рендер HTML-проектов с CSS и JavaScript в изолированном предпросмотре. Агенты открывают его автоматически после сборки.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"▣",name:"ZIP Builder",desc:"Сборка проекта из файлов Workspace в ZIP-архив с подготовкой скачивания. Агенты запускают автоматически.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"⌂",name:"GitHub Reader",desc:"Чтение публичных репозиториев: дерево файлов, исходники, сведения и история коммитов. Доступно агентам автоматически; приватные репозитории и запись пока не подключены.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"⌘",name:"MCP Connectors",desc:"Подключение внешних сервисов и вызов их инструментов через MCP Hub.",status:"Доступен",ready:true,action:"mcp"},
  {icon:"◎",name:"Browser & Research",desc:"Веб-поиск, чтение страниц и рендер JavaScript-сайтов через Browser Run. Доступно агентам автоматически.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"▤",name:"File Workspace",desc:"Постоянное хранилище файлов проекта. Агенты создают, читают и изменяют файлы, затем могут открыть HTML Preview и собрать ZIP.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"▶",name:"Video Studio & Render Engine",desc:"Создание MP4 из анимированных Canvas-сцен: рендер кадров и кодирование H.264 через FFmpeg.wasm прямо в браузере. Также обрабатывает загруженные видео и аудио.",status:"MP4 Render · автоматически агентам",ready:true,action:"agent"},
  {icon:"◇",name:"3D & Game Workspace",desc:"Three.js с HTML Preview; генерация нативных Godot 4.x проектов и Blender Python-сцен. Агенты автоматически создают файлы, проверяют структуру и собирают ZIP. Запуск Godot/Blender требует установленного приложения.",status:"Автоматически агентам",ready:true,action:"agent"}
 ];
 grid.replaceChildren();
 catalog.forEach(plugin=>{
  const card=document.createElement("article");card.className="plugin-card";const head=document.createElement("div");head.className="plugin-card-head";const icon=document.createElement("div");icon.className="plugin-card-icon";icon.textContent=plugin.icon;
  const info=document.createElement("div");info.style.minWidth="0";const title=document.createElement("h3");title.textContent=plugin.name;const status=document.createElement("span");status.className="plugin-status "+(plugin.ready?"ready":"soon");status.textContent=plugin.status;info.append(title,status);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=plugin.desc;card.append(head,desc);if(plugin.action==="mcp"){const actions=document.createElement("div");actions.className="skill-card-actions";const button=document.createElement("button");button.type="button";button.className="primary-btn";button.textContent="Открыть подключения";button.addEventListener("click",()=>showView("mcpHubView"));actions.appendChild(button);card.appendChild(actions);}grid.appendChild(card);
 });
 const list=$("connectedPluginsList");if(!list)return;list.replaceChildren();
 if(!Array.isArray(mcpConnections)||!mcpConnections.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Пока нет подключённых MCP-сервисов. Нажми «Подключить плагин», чтобы добавить первый.";list.appendChild(empty);return;}
 mcpConnections.forEach(server=>{const row=document.createElement("div");row.className="connected-plugin";const info=document.createElement("div");const title=document.createElement("strong");title.textContent=server.name||"MCP-сервис";const meta=document.createElement("small");meta.textContent=(server.tools?.length||0)+" инструментов · "+server.url;info.append(title,meta);const button=document.createElement("button");button.type="button";button.className="option";button.textContent="Управлять";button.addEventListener("click",()=>{showView("mcpHubView");$("mcpServerSelect").value=server.id;mcpUpdateSelected();});row.append(info,button);list.appendChild(row);});
}
$("openMcpFromPlugins")?.addEventListener("click",()=>showView("mcpHubView"));
/* =========================
   REMOTE MCP HUB
========================= */
const MCP_STORAGE_KEY = "sirena_mcp_connections_v1";
const mcpRuntime = new Map();
let mcpConnections = [];
function mcpLoadConnections() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MCP_STORAGE_KEY) || "[]");
    mcpConnections = Array.isArray(parsed) ? parsed.filter(x => x && typeof x.id === "string" && typeof x.url === "string") : [];
  } catch (_) { mcpConnections = []; }
  mcpRenderConnections();
}
function mcpSaveConnections() {
  try {
    localStorage.setItem(MCP_STORAGE_KEY, JSON.stringify(mcpConnections.map(({id,name,url,tools,serverInfo,protocolVersion}) => ({id,name,url,tools,serverInfo,protocolVersion}))));
  } catch (_) { mcpSetStatus("Не удалось сохранить список подключений в браузере.", true); }
  renderPlugins();
}
function mcpSetStatus(message, error = false) {
  const node = $("mcpStatus");
  if (node) { node.textContent = message; node.style.color = error ? "#ff8290" : "var(--muted)"; }
}
function mcpSelected() {
  return mcpConnections.find(item => item.id === $("mcpServerSelect")?.value) || null;
}
function mcpRenderConnections() {
  const select = $("mcpServerSelect");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  if (!mcpConnections.length) {
    const option = document.createElement("option"); option.value = ""; option.textContent = "Пока нет подключений"; select.appendChild(option);
  } else {
    mcpConnections.forEach(server => {
      const option = document.createElement("option"); option.value = server.id; option.textContent = server.name || server.url; select.appendChild(option);
    });
    if (mcpConnections.some(x => x.id === previous)) select.value = previous;
  }
  mcpUpdateSelected();
}
function mcpRenderTools(server) {
  const select = $("mcpToolSelect");
  select.replaceChildren();
  const tools = Array.isArray(server?.tools) ? server.tools : [];
  if (!tools.length) {
    const option = document.createElement("option"); option.value = ""; option.textContent = "Сервер не предоставил инструменты"; select.appendChild(option);
  } else {
    tools.forEach(tool => {
      const option = document.createElement("option"); option.value = tool.name; option.textContent = tool.name; select.appendChild(option);
    });
  }
  select.disabled = !tools.length;
  $("mcpToolArgs").disabled = !tools.length;
  $("mcpCallBtn").disabled = !tools.length || !mcpRuntime.has(server?.id);
  mcpUpdateToolDescription();
}
function mcpUpdateSelected() {
  const server = mcpSelected();
  $("mcpReconnectBtn").disabled = !server;
  $("mcpRemoveBtn").disabled = !server;
  if (!server) {
    $("mcpServerDetails").textContent = "Нет активного подключения.";
    mcpRenderTools(null);
    return;
  }
  const active = mcpRuntime.has(server.id);
  $("mcpServerDetails").textContent = (server.serverInfo?.name || server.name || "MCP-сервер") + " · " + server.url + " · " + (active ? "сессия активна" : "сохранено, требуется переподключение");
  mcpRenderTools(server);
}
function mcpUpdateToolDescription() {
  const server = mcpSelected();
  const tool = server?.tools?.find(item => item.name === $("mcpToolSelect").value);
  $("mcpToolDescription").textContent = tool ? (tool.description || "Описание не предоставлено.") + "\n\nСхема аргументов:\n" + JSON.stringify(tool.inputSchema || {}, null, 2) : "Описание инструмента появится здесь.";
  if (tool && $("mcpToolArgs").value.trim() === "{}") {
    const schema = tool.inputSchema || {};
    const props = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
    const defaults = {};
    Object.entries(props).forEach(([key, value]) => {
      if (value && value.type === "string") defaults[key] = "";
      else if (value && value.type === "boolean") defaults[key] = false;
      else if (value && value.type === "array") defaults[key] = [];
      else if (value && value.type === "object") defaults[key] = {};
    });
    $("mcpToolArgs").value = JSON.stringify(defaults, null, 2);
  }
}
async function mcpPost(payload) {
  if (!sirenaAuth?.currentUser) throw new Error("Для использования MCP Hub сначала войди в аккаунт SIRENA.");
  const idToken = await sirenaAuth.currentUser.getIdToken();
  const response = await fetch(API_BASE + "/mcp/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + idToken },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "MCP запрос завершился ошибкой.");
  return data;
}
async function mcpConnect(url, name, token, existingId) {
  const button = $("mcpConnectBtn");
  button.disabled = true;
  button.textContent = "Подключаем...";
  mcpSetStatus("Проверяю HTTPS, запускаю MCP initialize и запрашиваю tools/list…");
  try {
    const data = await mcpPost({ action: "connect", url, token });
    const id = existingId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    const server = {
      id, name: name || data.serverInfo?.name || new URL(url).hostname,
      url, tools: data.tools || [], serverInfo: data.serverInfo || {},
      protocolVersion: data.protocolVersion || "2025-03-26"
    };
    mcpConnections = mcpConnections.filter(item => item.id !== id);
    mcpConnections.push(server);
    mcpRuntime.set(id, { sessionId: data.sessionId || null, protocolVersion: server.protocolVersion, token: token || "" });
    mcpSaveConnections();
    mcpRenderConnections();
    $("mcpServerSelect").value = id;
    $("mcpServerName").value = server.name;
    $("mcpServerUrl").value = url;
    $("mcpServerToken").value = "";
    mcpUpdateSelected();
    mcpSetStatus("Подключено: " + server.name + ". Найдено инструментов: " + server.tools.length + ". Токен не сохранён.");
    $("mcpResult").textContent = data.instructions || "Сервер готов. Выбери инструмент, изучи аргументы и подтверди его запуск.";
  } catch (error) {
    mcpSetStatus("Не удалось подключить: " + error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Проверить и подключить";
  }
}
$("mcpConnectBtn")?.addEventListener("click", () => {
  const url = $("mcpServerUrl").value.trim();
  const name = $("mcpServerName").value.trim();
  const token = $("mcpServerToken").value.trim();
  if (!url) { mcpSetStatus("Вставь MCP URL.", true); return; }
  mcpConnect(url, name, token, mcpSelected()?.url === url ? mcpSelected().id : null);
});
$("mcpClearFormBtn")?.addEventListener("click", () => {
  $("mcpServerName").value = ""; $("mcpServerUrl").value = ""; $("mcpServerToken").value = "";
});
$("mcpServerSelect")?.addEventListener("change", mcpUpdateSelected);
$("mcpToolSelect")?.addEventListener("change", () => {
  $("mcpToolArgs").value = "{}";
  mcpUpdateToolDescription();
});
$("mcpReconnectBtn")?.addEventListener("click", () => {
  const server = mcpSelected(); if (!server) return;
  $("mcpServerName").value = server.name;
  $("mcpServerUrl").value = server.url;
  $("mcpServerToken").focus();
  mcpSetStatus("Введи Bearer token, если он нужен, затем нажми «Проверить и подключить». Пустое поле означает подключение без токена.");
});
$("mcpRemoveBtn")?.addEventListener("click", () => {
  const server = mcpSelected(); if (!server) return;
  if (!confirm("Удалить подключение «" + server.name + "» из SIRENA?")) return;
  mcpRuntime.delete(server.id);
  mcpConnections = mcpConnections.filter(item => item.id !== server.id);
  mcpSaveConnections(); mcpRenderConnections();
  mcpSetStatus("Подключение удалено из этого браузера.");
});
$("mcpCallBtn")?.addEventListener("click", async () => {
  const server = mcpSelected();
  const runtime = server && mcpRuntime.get(server.id);
  const tool = server?.tools?.find(item => item.name === $("mcpToolSelect").value);
  if (!server || !tool || !runtime) { mcpSetStatus("Переподключи MCP-сервер перед вызовом инструмента.", true); return; }
  let args;
  try {
    args = JSON.parse($("mcpToolArgs").value || "{}");
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Аргументы должны быть JSON-объектом.");
  } catch (error) { mcpSetStatus("Ошибка JSON: " + error.message, true); return; }
  const confirmation = "Разрешить MCP-серверу «" + server.name + "» выполнить инструмент «" + tool.name + "»?\n\n" + (tool.description || "Описание отсутствует.") + "\n\nАргументы:\n" + JSON.stringify(args, null, 2).slice(0, 1800);
  if (!confirm(confirmation)) return;
  const button = $("mcpCallBtn");
  button.disabled = true; button.textContent = "Выполняется…";
  $("mcpResult").textContent = "Ожидаю ответ MCP-сервера…";
  try {
    const data = await mcpPost({
      action: "call", url: server.url, token: runtime.token,
      sessionId: runtime.sessionId, protocolVersion: runtime.protocolVersion,
      toolName: tool.name, arguments: args
    });
    const output = JSON.stringify(data.result, null, 2);
    $("mcpResult").textContent = output.length > 30000 ? output.slice(0, 30000) + "\n[результат сокращён]" : output;
    mcpSetStatus("Инструмент «" + tool.name + "» выполнен. Проверь результат перед дальнейшими действиями.");
  } catch (error) {
    $("mcpResult").textContent = error.message;
    mcpSetStatus("Ошибка вызова MCP-инструмента: " + error.message, true);
  } finally {
    button.disabled = !mcpRuntime.has(server.id);
    button.textContent = "Выполнить инструмент";
  }
});
mcpLoadConnections();
renderPlugins();

/* =========================
   BACKGROUND
========================= */

const canvas = $("fx");
const ctx = canvas.getContext("2d");

let particles = [];

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;

  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  particles = Array.from({ length: 45 }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    size: Math.random() * 2 + 1,
    speed: Math.random() * 0.35 + 0.1
  }));
}

function drawBackground() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  const intensity = settings.intensity / 100;

  if (settings.effect !== "none" && intensity > 0) {
    const color = (colors[settings.color] || colors.red)[0];

    if (settings.effect === "particles") {
      particles.forEach(particle => {
        particle.y -= particle.speed;

        if (particle.y < 0) {
          particle.y = window.innerHeight;
          particle.x = Math.random() * window.innerWidth;
        }

        ctx.globalAlpha = intensity * 0.7;
        ctx.fillStyle = color;

        ctx.beginPath();
        ctx.arc(
          particle.x,
          particle.y,
          particle.size,
          0,
          Math.PI * 2
        );
        ctx.fill();
      });
    }

    if (settings.effect === "aurora") {
      const gradient = ctx.createRadialGradient(
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        0,
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        window.innerWidth * 0.7
      );

      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");

      ctx.globalAlpha = intensity * 0.12;
      ctx.fillStyle = gradient;
      ctx.fillRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
      );
    }
  }

  ctx.globalAlpha = 1;
  animationFrame = requestAnimationFrame(drawBackground);
}

window.addEventListener("resize", resizeCanvas);

/* =========================
   INITIALIZATION
========================= */

function init() {
  loadStorage();
  initFirebaseAuth();
  applyTheme();
  renderNotes();
  renderMemories();
  renderSkills();
  renderPlugins();

  resizeCanvas();
  drawBackground();

  const footer = document.querySelector(".footer");

  if (footer) {
    footer.textContent =
      "SIRENA AI • Искусственный интеллект. Может ошибаться — проверяй важную информацию.";
  }

  if (chats.length > 0) {
  const latestChat = chats.slice().sort(
    (a, b) => b.updatedAt - a.updatedAt
  )[0];

  openChat(latestChat.id);
} else {
  renderHistory();
  showView("chatView");
  }

  loadProviders();

  console.log("SIRENA AI initialized successfully.");
}

init();
