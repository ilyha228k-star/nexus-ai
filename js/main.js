"use strict";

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

