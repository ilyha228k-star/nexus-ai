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
let authInitPromise = null;
let authActionRunning = false;
let cloudSyncTimer = null;
let cloudSyncReady = false;
let cloudLoadInProgress = false;
let cloudWriteInProgress = false;
let sirenaMemories = [];
const MEMORY_STORAGE_KEY = "sirena_long_term_memory_v1";

// Guests continue using the original keys. Account data never enters these keys.
// The UID is a storage namespace, not a secret or an authentication mechanism.
let sirenaLocalWorkspaceUid = null;
let sirenaWorkspaceEpoch = 0;
function sirenaStorageKey(base, uid = sirenaLocalWorkspaceUid) {
  return uid ? "sirena_account_v1:" + encodeURIComponent(uid) + ":" + base : base;
}
function sirenaWorkspaceSessionToken() {
  return sirenaWorkspaceEpoch;
}
function firebaseConfigured() {
  return !!FIREBASE_CONFIG.apiKey && !!FIREBASE_CONFIG.projectId &&
    FIREBASE_CONFIG.apiKey !== "PASTE_FIREBASE_API_KEY" &&
    FIREBASE_CONFIG.projectId !== "PASTE_PROJECT_ID";
}
function authReady() { return !!sirenaAuth && !!sirenaDb; }
function firebaseSDKReady() {
  return typeof firebase !== "undefined" && typeof firebase.initializeApp === "function" &&
    typeof firebase.auth === "function" && typeof firebase.firestore === "function";
}
function loadFirebaseSDKScript(file) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.gstatic.com/firebasejs/10.14.1/" + file;
    script.async = true;
    let timer;
    const done = error => {
      clearTimeout(timer);
      script.onload = script.onerror = null;
      if (error) { script.remove(); reject(error); }
      else resolve();
    };
    script.onload = () => done();
    script.onerror = () => done(new Error("Firebase SDK недоступен."));
    timer = setTimeout(() => done(new Error("Ожидание Firebase SDK истекло.")), 12000);
    document.head.appendChild(script);
  });
}
async function loadFirebaseSDK() {
  if (firebaseSDKReady()) return;
  if (typeof firebase === "undefined" || typeof firebase.initializeApp !== "function") {
    await loadFirebaseSDKScript("firebase-app-compat.js");
  }
  await Promise.all([
    typeof firebase.auth === "function" ? Promise.resolve() : loadFirebaseSDKScript("firebase-auth-compat.js"),
    typeof firebase.firestore === "function" ? Promise.resolve() : loadFirebaseSDKScript("firebase-firestore-compat.js")
  ]);
  if (!firebaseSDKReady()) throw new Error("Не загрузились компоненты Firebase.");
}
function setAuthMessage(message, isError = false) {
  const node = $("authMessage");
  if (node) {
    node.textContent = message;
    node.style.color = isError ? "#ff8290" : "var(--muted)";
  }
}
function ensureAccountSyncUI() {
  if ($("accountSyncStatus")) return;
  const actions = $("accountSignIn")?.parentElement;
  if (!actions) return;
  const row = document.createElement("div");
  row.className = "account-sync-state";
  row.style.cssText = "display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;";
  const status = document.createElement("p");
  status.id = "accountSyncStatus";
  status.className = "settings-help";
  status.setAttribute("role", "status");
  status.style.cssText = "flex:1 1 200px;margin:0;";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.id = "accountSyncRetry";
  retry.className = "option";
  retry.textContent = "Синхронизировать";
  retry.hidden = true;
  retry.addEventListener("click", () => {
    if (sirenaAuth?.currentUser) void saveCloudWorkspace();
    else void initFirebaseAuth();
  });
  row.append(status, retry);
  actions.after(row);
}
function setAccountSyncStatus(message, state = "local", canRetry = false) {
  ensureAccountSyncUI();
  const status = $("accountSyncStatus");
  if (status) {
    status.textContent = message;
    status.dataset.state = state;
    status.style.color = state === "error" || state === "conflict" ? "#ff8290" : "var(--muted)";
  }
  const retry = $("accountSyncRetry");
  if (retry) {
    retry.hidden = !canRetry;
    retry.textContent = sirenaAuth?.currentUser ? "Синхронизировать" : "Повторить подключение";
    retry.disabled = state === "working";
  }
}
function openAuth() {
  $("authOverlay").classList.add("open");
  $("authOverlay").setAttribute("aria-hidden", "false");
  setAuthMessage(!firebaseConfigured()
    ? "Вход ещё не настроен. Нужна Web-конфигурация Firebase."
    : authReady() ? "" : "Подключаем безопасный вход…");
  if (!authReady()) void initFirebaseAuth().then(ready => {
    if (!$("authOverlay").classList.contains("open") || authActionRunning) return;
    if (ready) setAuthMessage("");
    else setAuthMessage("Вход недоступен. Проверь интернет и попробуй ещё раз.", true);
  });
}
function closeAuth() {
  $("authOverlay").classList.remove("open");
  $("authOverlay").setAttribute("aria-hidden", "true");
  $("authPassword").value = "";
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
  ensureAccountSyncUI();
  if (authReady()) return Promise.resolve(true);
  if (authInitPromise) return authInitPromise;
  if (!firebaseConfigured()) {
    setAccountSyncStatus("Вход ещё не настроен. Данные остаются на этом устройстве.", "error");
    return Promise.resolve(false);
  }
  setAccountSyncStatus("Подключаем аккаунты…", "working");
  authInitPromise = (async () => {
    try {
      await loadFirebaseSDK();
      if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      sirenaAuth = firebase.auth();
      sirenaDb = firebase.firestore();
      sirenaAuth.onAuthStateChanged(user => {
        // The callback owns the transition. It never writes a previous UID's data into a new session.
        void handleSirenaAuthState(user).catch(error => {
          console.warn("SIRENA auth transition:", error);
          if ((sirenaAuth?.currentUser?.uid || null) === (user?.uid || null)) {
            setAccountSyncStatus("Не удалось открыть сохранённые данные. Новая сессия не синхронизирована.", "error", true);
          }
        });
      }, () => {
        setAccountSyncStatus("Не удалось восстановить вход. Данные гостя остаются локальными.", "error", true);
      });
      return true;
    } catch (error) {
      sirenaAuth = null;
      sirenaDb = null;
      console.warn("SIRENA Firebase unavailable:", error);
      setAccountSyncStatus("Сервис входа недоступен. Можно продолжать как гость.", "error", true);
      return false;
    } finally {
      authInitPromise = null;
    }
  })();
  return authInitPromise;
}
async function requireAuth() {
  if (authReady()) return true;
  const ready = await initFirebaseAuth();
  if (!ready) setAuthMessage("Сервис входа недоступен. Проверь интернет и повтори попытку.", true);
  return ready;
}
function friendlyAuthError(error) {
  return ({
    "auth/invalid-email": "Проверь адрес электронной почты.",
    "auth/user-not-found": "Неверная почта или пароль. Если аккаунта нет — создай его.",
    "auth/wrong-password": "Неверная почта или пароль.",
    "auth/invalid-credential": "Неверная почта или пароль.",
    "auth/email-already-in-use": "Этот адрес уже зарегистрирован. Войди.",
    "auth/weak-password": "Пароль должен содержать не менее 6 символов.",
    "auth/unauthorized-domain": "На этом домене вход не разрешён. В Firebase Console → Authentication → Settings → Authorized domains нужно добавить текущий домен SIRENA.",
    "auth/operation-not-allowed": "Этот способ входа ещё не включён в Firebase.",
    "auth/popup-blocked": "Браузер заблокировал окно Google. Разреши всплывающее окно и повтори.",
    "auth/popup-closed-by-user": "Окно входа было закрыто. Можно попробовать снова.",
    "auth/account-exists-with-different-credential": "У аккаунта другой способ входа. Используй тот же способ, что при регистрации.",
    "auth/network-request-failed": "Нет связи с сервисом входа. Проверь интернет.",
    "auth/too-many-requests": "Слишком много попыток. Попробуй позже.",
    "auth/invalid-api-key": "Не настроен ключ Firebase.",
    "auth/configuration-not-found": "Не найдена конфигурация Authentication. Нужно проверить Firebase."
  })[error?.code] || "Не удалось войти. Попробуй ещё раз.";
}
function setAuthBusy(active) {
  authActionRunning = active;
  ["googleSignIn", "emailSignIn", "emailSignUp"].forEach(id => { if ($(id)) $(id).disabled = active; });
}
$("authOpenBtn").addEventListener("click", openAuth);
$("accountSignIn").addEventListener("click", openAuth);
$("authClose").addEventListener("click", closeAuth);
$("authOverlay").addEventListener("click", event => { if (event.target === $("authOverlay")) closeAuth(); });
$("googleSignIn").addEventListener("click", async () => {
  if (authActionRunning) return;
  setAuthBusy(true);
  setAuthMessage("Подключаем вход через Google…");
  try {
    if (!await requireAuth()) return;
    await sirenaAuth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
  } catch (error) { setAuthMessage(friendlyAuthError(error), true); }
  finally { setAuthBusy(false); }
});
$("emailAuthForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (authActionRunning) return;
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  const mode = authMode;
  if (!email || !password) return;
  setAuthBusy(true);
  setAuthMessage(mode === "signup" ? "Создаём аккаунт…" : "Выполняем вход…");
  try {
    if (!await requireAuth()) return;
    if (mode === "signup") await sirenaAuth.createUserWithEmailAndPassword(email, password);
    else await sirenaAuth.signInWithEmailAndPassword(email, password);
  } catch (error) { setAuthMessage(friendlyAuthError(error), true); }
  finally { setAuthBusy(false); }
});
$("emailSignUp").addEventListener("click", () => {
  if (authActionRunning) return;
  authMode = authMode === "signin" ? "signup" : "signin";
  $("authTitle").textContent = authMode === "signup" ? "Создать аккаунт" : "Твой аккаунт";
  $("emailSignIn").textContent = authMode === "signup" ? "Создать аккаунт" : "Войти";
  $("emailSignUp").textContent = authMode === "signup" ? "Уже есть аккаунт? Войти" : "Создать новый аккаунт";
  $("authPassword").autocomplete = authMode === "signup" ? "new-password" : "current-password";
  setAuthMessage("");
});
$("accountSignOut").addEventListener("click", async () => {
  if (!sirenaAuth?.currentUser || $("accountSignOut").disabled) return;
  $("accountSignOut").disabled = true;
  try { await sirenaAuth.signOut(); }
  catch (_) { setAccountSyncStatus("Не удалось выйти из аккаунта. Попробуй ещё раз.", "error"); }
  finally { $("accountSignOut").disabled = false; }
});
