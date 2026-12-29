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
