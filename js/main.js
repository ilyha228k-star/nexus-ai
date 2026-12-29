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

function makeChatTitle(message) {
  let title = message.replace(/\s+/g, " ").trim();
  if (title.length > 32) {
    title = title.slice(0, 32).trim() + "...";
  }
  return title || "Новый чат";
}

