"use strict";

/* A single UID-scoped local workspace and a transaction-protected cloud document.
   No guest import is implied by login. Large IndexedDB blobs and MCP credentials are never uploaded here. */
const SIRENA_SYNC_META_KEY = "workspace_sync_v2";
const SIRENA_CLOUD_BYTES_LIMIT = 790000; // conservative headroom under Firestore's 1 MiB document limit
let sirenaCloudSession = null;
const sirenaUnsavedLocal = new Map();
const sirenaCloudRecordKeys = {
  chats: item => item.id,
  files: item => item.path,
  memories: item => item.id || ("legacy:" + item.text),
  skills: item => item.id,
  activeSkillIds: item => item
};

function copySirenaJSON(value) { return JSON.parse(JSON.stringify(value)); }
function canonicalSirenaJSON(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalSirenaJSON).join(",") + "]";
  return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonicalSirenaJSON(value[key])).join(",") + "}";
}
function sirenaCloudSettings(data) {
  const raw = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const allowed = [...Object.keys(defaults), "memoryAutoEnabled"];
  const values = Object.fromEntries(allowed.filter(key => Object.prototype.hasOwnProperty.call(raw, key) &&
    ["string", "number", "boolean"].includes(typeof raw[key])).map(key => [key, raw[key]]));
  return { memoryAutoEnabled: true, ...restoreSirenaSettings(values) };
}
function normalizeSirenaCloudSnapshot(data = {}) {
  if (!data || typeof data !== "object" || Number(data.schemaVersion || 0) > 2) {
    throw Object.assign(new Error("Неизвестная версия облачного формата"), { code: "sirena/invalid-data" });
  }
  const array = (name, valid) => {
    const value = data[name];
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || !value.every(valid)) {
      throw Object.assign(new Error("Некорректный формат " + name), { code: "sirena/invalid-data" });
    }
    return copySirenaJSON(value);
  };
  const result = {
    settings: sirenaCloudSettings(data.settings),
    chats: array("chats", chat => chat && typeof chat.id === "string" && typeof chat.title === "string" &&
      Array.isArray(chat.messages) && chat.messages.every(message => message &&
        ["user", "assistant"].includes(message.role) && typeof message.text === "string")),
    files: array("files", file => file && sirenaWorkspaceValidPath(file.path) && typeof file.content === "string" &&
      (!file.encoding || ["base64", "utf8"].includes(file.encoding))),
    memories: array("memories", item => item && typeof item.text === "string"),
    skills: array("skills", item => item && typeof item.id === "string" && typeof item.name === "string" &&
      typeof item.instructions === "string"),
    activeSkillIds: array("activeSkillIds", item => typeof item === "string"),
    currentChatId: typeof data.currentChatId === "string" ? data.currentChatId : null
  };
  for (const [field, key] of Object.entries(sirenaCloudRecordKeys)) {
    if (new Set(result[field].map(key)).size !== result[field].length) {
      throw Object.assign(new Error("Повторяющиеся записи " + field), { code: "sirena/invalid-data" });
    }
  }
  return result;
}
function captureSirenaCloudSnapshot() {
  return normalizeSirenaCloudSnapshot({ settings, chats, files: sirenaWorkspaceFiles,
    memories: sirenaMemories, skills: sirenaSkills, activeSkillIds, currentChatId });
}
function cloudSnapshotPayload(data) {
  const payload = { ...data, schemaVersion: 2 };
  // Never truncate data to reach the quota: the complete copy remains local.
  if (data.activeSkillIds.length > 12 || data.files.length > SIRENA_WORKSPACE_MAX_FILES ||
      data.files.reduce((total, f) => total + f.content.length, 0) > SIRENA_WORKSPACE_MAX_TOTAL ||
      new TextEncoder().encode(JSON.stringify(payload)).byteLength > SIRENA_CLOUD_BYTES_LIMIT) {
    throw Object.assign(new Error("Объём данных превышает безопасный лимит синхронизации"), { code: "sirena/cloud-size" });
  }
  return payload;
}
async function sirenaCloudHash(value) {
  const input = new TextEncoder().encode(canonicalSirenaJSON(value));
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
async function sirenaSnapshotBaseline(snapshot) {
  const pairs = Object.entries(snapshot.settings);
  const baseline = { settings: Object.fromEntries(await Promise.all(pairs.map(async ([key, value]) =>
    [key, await sirenaCloudHash(value)]))) };
  await Promise.all(Object.entries(sirenaCloudRecordKeys).map(async ([field, key]) => {
    baseline[field] = Object.fromEntries(await Promise.all(snapshot[field].map(async item =>
      [key(item), await sirenaCloudHash(item)])));
  }));
  return baseline;
}
function readSirenaSyncBaseline(uid) {
  try {
    const meta = JSON.parse(localStorage.getItem(sirenaStorageKey(SIRENA_SYNC_META_KEY, uid)) || "null");
    return meta?.version === 2 && meta.base &&
      Object.keys({ settings: 0, ...sirenaCloudRecordKeys }).every(key => meta.base[key] && typeof meta.base[key] === "object")
      ? meta.base : null;
  } catch (_) { return null; }
}
function persistSirenaSyncBaseline(session) {
  try {
    localStorage.setItem(sirenaStorageKey(SIRENA_SYNC_META_KEY, session.uid),
      JSON.stringify({ version: 2, base: session.base, dirty: !!session.dirty }));
  } catch (_) { /* Without metadata the next sync is conservative, never destructive. */ }
}
function cloudFingerprintEqual(left, right) {
  return canonicalSirenaJSON(left) === canonicalSirenaJSON(right);
}
function ownValue(map, key) {
  return Object.prototype.hasOwnProperty.call(map || {}, key) ? map[key] : undefined;
}
async function mergeSirenaCloudSnapshots(local, remote, base) {
  const [localHashes, remoteHashes] = await Promise.all([sirenaSnapshotBaseline(local), sirenaSnapshotBaseline(remote)]);
  // The v2 baseline predates these additive settings on existing accounts.
  // Their ancestor is the default, not a deletion or a concurrent edit.
  const previousSettings = { ...base.settings };
  for (const key of ["preferredProvider", "thinkingLevel"]) {
    if (!Object.prototype.hasOwnProperty.call(previousSettings, key)) previousSettings[key] = await sirenaCloudHash(defaults[key]);
  }
  base = { ...base, settings: previousSettings };
  const conflicts = [];
  function mergeField(field, localEntries, remoteEntries) {
    const l = new Map(localEntries), r = new Map(remoteEntries);
    const keys = new Set([...l.keys(), ...r.keys(), ...Object.keys(base[field] || {})]);
    const out = [];
    for (const key of keys) {
      const oldHash = ownValue(base[field], key);
      const lh = ownValue(localHashes[field], key), rh = ownValue(remoteHashes[field], key);
      let source;
      if (lh === rh || rh === oldHash) source = l;
      else if (lh === oldHash) source = r;
      else { conflicts.push(field); source = l; }
      if (source.has(key)) out.push([key, source.get(key)]);
    }
    return out;
  }
  const merged = { settings: Object.fromEntries(mergeField("settings", Object.entries(local.settings), Object.entries(remote.settings))) };
  for (const [field, key] of Object.entries(sirenaCloudRecordKeys)) {
    merged[field] = mergeField(field, local[field].map(item => [key(item), item]),
      remote[field].map(item => [key(item), item])).map(([,item]) => item);
  }
  // A conflicting edit/delete of the same record is never silently resolved by overwriting either side.
  if (conflicts.length) throw Object.assign(new Error("Изменения одной записи на разных устройствах"), { code: "sirena/conflict" });
  // Current open chat is a per-device navigation preference, not a destructive shared edit.
  merged.currentChatId = merged.chats.some(chat => chat.id === local.currentChatId) ? local.currentChatId
    : merged.chats.some(chat => chat.id === remote.currentChatId) ? remote.currentChatId : null;
  return { data: normalizeSirenaCloudSnapshot(merged), localHashes, remoteHashes };
}

function cloudDocument(uid = sirenaLocalWorkspaceUid) {
  return uid && sirenaDb ? sirenaDb.collection("users").doc(uid).collection("private").doc("workspace") : null;
}
function isCurrentCloudSession(session) {
  return !!session && sirenaCloudSession === session && sirenaLocalWorkspaceUid === session.uid &&
    sirenaAuth?.currentUser?.uid === session.uid;
}
function persistSirenaScopedSnapshot(snapshot, uid = sirenaLocalWorkspaceUid) {
  // Scope is explicit: a late operation cannot choose the next user's storage keys.
  const values = {
    nexus_settings: snapshot.settings, nexus_chats: snapshot.chats,
    [SIRENA_WORKSPACE_KEY]: snapshot.files, [MEMORY_STORAGE_KEY]: snapshot.memories,
    [SKILLS_STORAGE_KEY]: snapshot.skills, [ACTIVE_SKILLS_STORAGE_KEY]: snapshot.activeSkillIds
  };
  let saved = true;
  for (const [key, value] of Object.entries(values)) {
    try { localStorage.setItem(sirenaStorageKey(key, uid), JSON.stringify(value)); }
    catch (_) { saved = false; }
  }
  const cacheKey = uid;
  if (!saved) sirenaUnsavedLocal.set(cacheKey, copySirenaJSON(snapshot));
  else sirenaUnsavedLocal.delete(cacheKey);
  return saved;
}
function applySirenaScopedSnapshot(snapshot, resetEditor = false) {
  const keepFileDraft = !resetEditor && typeof sirenaWorkspaceEditorHasChanges === "function" && sirenaWorkspaceEditorHasChanges();
  const editorPath = $("workspaceFilePath")?.value || "";
  const instructionField = $("aiInstruction");
  const keepInstructionDraft = !resetEditor && instructionField && instructionField.value !== (settings.aiInstruction || "");
  settings = restoreSirenaSettings(snapshot.settings);
  if (typeof applySirenaModelPreferences === "function") applySirenaModelPreferences();
  chats = snapshot.chats;
  sirenaWorkspaceFiles = snapshot.files;
  sirenaMemories = snapshot.memories;
  sirenaSkills = snapshot.skills;
  activeSkillIds = snapshot.activeSkillIds;
  if (resetEditor) {
    if (typeof sirenaWorkspaceEditorSelect === "function") sirenaWorkspaceEditorSelect(null);
    sirenaWorkspaceSelected = "";
    if ($("workspaceFilePath")) $("workspaceFilePath").value = "";
    if ($("workspaceFileContent")) {
      $("workspaceFileContent").value = "";
      $("workspaceFileContent").readOnly = false;
    }
    if ($("workspaceSaveFile")) $("workspaceSaveFile").disabled = false;
  }
  if (!resetEditor && !keepFileDraft && editorPath && typeof sirenaWorkspaceEditorSelect === "function") {
    const currentFile = sirenaWorkspaceFiles.find(file => file.path === editorPath);
    sirenaWorkspaceEditorSelect(currentFile || null);
  }
  const saved = persistSirenaScopedSnapshot(snapshot);
  applyTheme();
  if (instructionField && !keepInstructionDraft) instructionField.value = settings.aiInstruction || "";
  renderMemories();
  renderSkills();
  renderSirenaWorkspace();
  return saved;
}
function clearSirenaPrivateUI() {
  // Notify independent animation/media sessions before switching the namespace.
  // UI optional modules must not prevent the privacy boundary from advancing.
  const safely = fn => { try { fn(); } catch (error) { console.warn("SIRENA session cleanup:", error); } };
  safely(() => resetChatRequest());
  safely(() => document.dispatchEvent(new Event("sirena-account-changing")));
  safely(() => { if (typeof resetSirenaChatAttachmentSession === "function") resetSirenaChatAttachmentSession(); });
  safely(() => newChat());
  safely(() => {
    if (typeof selectedAttachments !== "undefined") selectedAttachments.length = 0;
    if (typeof renderAttachments === "function") renderAttachments();
  });
  $("chat")?.replaceChildren();
  $("chatHistory")?.replaceChildren();
  $("memoryList")?.replaceChildren();
  $("skillsGrid")?.replaceChildren();
  $("workspaceFileList")?.replaceChildren();
  if ($("prompt")) $("prompt").value = "";
  if ($("workspaceFilePath")) $("workspaceFilePath").value = "";
  if ($("workspaceFileContent")) $("workspaceFileContent").value = "";
  if ($("aiInstruction")) $("aiInstruction").value = "";
  safely(() => { if (typeof resetSkillForm === "function") resetSkillForm(); });
  safely(() => { if (typeof mcpResetRuntime === "function") mcpResetRuntime(); });
  safely(() => { if (typeof mcpRuntime !== "undefined") mcpRuntime.clear(); });
  safely(() => { if (typeof mcpConnections !== "undefined") mcpConnections = []; });
  ["mcpServerName", "mcpServerUrl", "mcpServerToken", "mcpToolArgs"].forEach(id => {
    if ($(id)) $(id).value = "";
  });
  if ($("mcpResult")) $("mcpResult").textContent = "Здесь появится результат вызова.";
  $("workspacePreviewFrame")?.remove();
  $("workspaceGameScreenshot")?.remove();
  if ($("workspacePreviewCdn")) $("workspacePreviewCdn").checked = false;
  const zip = $("sirenaAgentZipDownload");
  if (zip?.dataset.objectUrl) URL.revokeObjectURL(zip.dataset.objectUrl);
  zip?.remove();
  if ($("sirenaLargeFiles")) $("sirenaLargeFiles").replaceChildren();
  if ($("sirenaLargeStatus")) $("sirenaLargeStatus").textContent = "Локальное хранилище этого рабочего пространства · IndexedDB";
  if ($("skillsFeedback")) $("skillsFeedback").textContent = "";
  if ($("instructionStatus")) $("instructionStatus").textContent = "";
  safely(() => setSirenaWorkspaceStatus("Файлы этого рабочего пространства."));
}

function displaySirenaScopedChat(snapshot, previousView, previousTab, preserveDraft = false) {
  const draft = preserveDraft ? $("prompt")?.value || "" : "";
  const files = preserveDraft ? selectedAttachments.slice() : [];
  const draftMulti = preserveDraft && multiAiMode;
  // Remote sync must not choose a different conversation for an unsent
  // draft. In particular, a new chat (null ID) remains a new chat. If another
  // device deleted the open chat, move its draft to a new one, not an old one.
  const selected = preserveDraft
    ? snapshot.chats.find(item => item.id === currentChatId)
    : snapshot.chats.find(item => item.id === snapshot.currentChatId) ||
      snapshot.chats.slice().sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (selected) openChat(selected.id);
  else {
    newChat();
    if (draftMulti) activateMultiAi();
  }
  if (preserveDraft && $("prompt")) {
    selectedAttachments.splice(0, selectedAttachments.length, ...files);
    renderAttachments();
    $("prompt").value = draft;
    resizePrompt();
  }
  if (previousView && previousView !== "chatView" && $(previousView)) {
    showView(previousView);
    if (previousView === "settingsView" && previousTab) activateSettingsTab(previousTab);
  }
}

async function handleSirenaAuthState(user) {
  const nextUid = typeof user?.uid === "string" && user.uid ? user.uid : null;
  if (nextUid !== (sirenaAuth?.currentUser?.uid || null)) return;
  if (nextUid === sirenaLocalWorkspaceUid) {
    renderAuthUser(user);
    if (!nextUid) setAccountSyncStatus("Режим гостя. Данные хранятся только в этом браузере.", "local");
    else if (sirenaCloudSession && !sirenaCloudSession.ready) queueSirenaCloudSync(sirenaCloudSession, 50);
    return;
  }
  const previousView = document.querySelector(".view.active")?.id;
  const previousTab = document.querySelector("[data-settings-tab].active")?.dataset.settingsTab;
  const previousSession = sirenaCloudSession;
  if (previousSession) {
    clearTimeout(previousSession.timer);
    previousSession.unsubscribe?.();
    persistSirenaSyncBaseline(previousSession);
  }
  clearTimeout(cloudSyncTimer);
  sirenaCloudSession = null;
  cloudSyncReady = false;
  cloudLoadInProgress = false;
  cloudWriteInProgress = false;

  const oldUid = sirenaLocalWorkspaceUid;
  let oldSaved = true;
  try { oldSaved = persistSirenaScopedSnapshot(captureSirenaCloudSnapshot(), oldUid); }
  catch (_) { oldSaved = false; }
  clearSirenaPrivateUI();
  sirenaWorkspaceEpoch++;
  sirenaLocalWorkspaceUid = nextUid;
  const session = nextUid ? {
    uid: nextUid, epoch: sirenaWorkspaceEpoch, base: readSirenaSyncBaseline(nextUid),
    version: 0, dirty: false, ready: false, applying: true, working: false, timer: null, unsubscribe: null
  } : null;
  sirenaCloudSession = session;
  currentChatId = null;

  try {
    // loadStorage clears missing account keys; the guest's original keys are unchanged.
    const cached = sirenaUnsavedLocal.get(nextUid);
    settings = { ...defaults }; chats = []; sirenaMemories = []; sirenaSkills = []; activeSkillIds = [];
    sirenaWorkspaceFiles = [];
    loadStorage();
    sirenaWorkspaceLoad();
    const snapshot = cached ? copySirenaJSON(cached) : captureSirenaCloudSnapshot();
    applySirenaScopedSnapshot(snapshot, true);
    displaySirenaScopedChat(snapshot, previousView, previousTab);
    if (typeof mcpLoadConnections === "function") mcpLoadConnections();
    renderPlugins();
    if (typeof renderSirenaLargeFiles === "function") void renderSirenaLargeFiles();
  } finally {
    if (session) session.applying = false;
    renderAuthUser(user);
  }
  if (!nextUid) {
    setAccountSyncStatus(oldSaved
      ? "Режим гостя. Данные аккаунта сохранены отдельно."
      : "Режим гостя. Предыдущая сессия хранится в памяти вкладки — освободите место перед перезагрузкой.", oldSaved ? "local" : "error");
    return;
  }
  if (session) {
    setAccountSyncStatus("Вход выполнен. Проверяем облачные данные…", "working");
    await syncSirenaCloudSession(session);
    if (isCurrentCloudSession(session) && session.ready) subscribeSirenaCloud(session);
  }
}

function scheduleCloudSave() {
  const session = sirenaCloudSession;
  if (!isCurrentCloudSession(session) || session.applying) return;
  session.version++;
  session.dirty = true;
  persistSirenaSyncBaseline(session);
  if (session.ready) queueSirenaCloudSync(session, 900);
}
function queueSirenaCloudSync(session, delay = 900) {
  if (!isCurrentCloudSession(session)) return;
  clearTimeout(session.timer);
  cloudSyncTimer = session.timer = setTimeout(() => {
    session.timer = null;
    cloudSyncTimer = null;
    if (isCurrentCloudSession(session)) void syncSirenaCloudSession(session);
  }, delay);
}
function saveCloudWorkspace() {
  const session = sirenaCloudSession;
  if (!isCurrentCloudSession(session)) return Promise.resolve(false);
  clearTimeout(session.timer);
  session.timer = null;
  return syncSirenaCloudSession(session);
}
function loadCloudWorkspace(user) { return handleSirenaAuthState(user); }

function subscribeSirenaCloud(session) {
  if (!isCurrentCloudSession(session) || session.unsubscribe) return;
  const ref = cloudDocument(session.uid);
  if (typeof ref?.onSnapshot !== "function") return;
  // Firestore delivers updates only while signed in. No polling or paid storage service.
  session.unsubscribe = ref.onSnapshot(snapshot => {
    if (!isCurrentCloudSession(session) || snapshot.metadata?.hasPendingWrites || snapshot.metadata?.fromCache) return;
    if (session.working) {
      session.remoteChangedWhileWorking = true;
      return;
    }
    // Initial snapshot or this device's commit: no echo write when data matches the baseline.
    void (async () => {
      try {
        const remote = normalizeSirenaCloudSnapshot(snapshot.exists ? snapshot.data() : {});
        const hashes = await sirenaSnapshotBaseline(remote);
        if (!isCurrentCloudSession(session)) return;
        // Hashing is asynchronous; a transaction can start while hashing.
        // Do not drop the remote update in that race.
        if (session.working) { session.remoteChangedWhileWorking = true; return; }
        if (!session.base || !cloudFingerprintEqual(hashes, session.base) || session.dirty) queueSirenaCloudSync(session, 250);
      } catch (_) {
        if (isCurrentCloudSession(session)) setAccountSyncStatus("Облачные данные имеют неизвестный формат. Локальные данные сохранены.", "error", true);
      }
    })();
  }, () => {
    if (isCurrentCloudSession(session)) setAccountSyncStatus("Не удалось подписаться на облачные изменения. Можно синхронизировать вручную.", "error", true);
  });
}
async function syncSirenaCloudSession(session) {
  if (!isCurrentCloudSession(session) || session.working) return false;
  // Avoid replacing an unsaved file edit or cancelling a chat generation just
  // because another device published new data.
  const unsavedEditor = typeof sirenaWorkspaceEditorHasChanges === "function" && sirenaWorkspaceEditorHasChanges();
  if (unsavedEditor) {
    setAccountSyncStatus("Синхронизация ждёт сохранения или закрытия редактируемого файла.", "local", true);
    queueSirenaCloudSync(session, 1800);
    return false;
  }
  if (typeof busy !== "undefined" && busy) {
    queueSirenaCloudSync(session, 1200);
    return false;
  }
  if (!sirenaDb || typeof sirenaDb.runTransaction !== "function") {
    if (isCurrentCloudSession(session)) setAccountSyncStatus("Вход выполнен, но транзакции Firestore недоступны. Данные остаются локальными.", "error", true);
    return false;
  }
  session.working = true;
  session.remoteChangedWhileWorking = false;
  cloudWriteInProgress = true;
  cloudLoadInProgress = !session.ready;
  setAccountSyncStatus("Синхронизируем рабочее пространство…", "working");
  let success = false;
  const version = session.version;
  try {
    const local = captureSirenaCloudSnapshot();
    const defaultSnapshot = normalizeSirenaCloudSnapshot({});
    // No prior baseline: a new account starts from empty/default data. Distinct
    // offline records can merge, but conflicting records are never guessed.
    const base = session.base || await sirenaSnapshotBaseline(defaultSnapshot);
    if (!isCurrentCloudSession(session)) return false;
    const ref = cloudDocument(session.uid);
    const result = await sirenaDb.runTransaction(async transaction => {
      if (!isCurrentCloudSession(session)) throw new Error("Сессия изменена");
      const remoteDoc = await transaction.get(ref);
      if (!isCurrentCloudSession(session)) throw new Error("Сессия изменена");
      const remote = normalizeSirenaCloudSnapshot(remoteDoc.exists ? remoteDoc.data() : {});
      const merge = await mergeSirenaCloudSnapshots(local, remote, base);
      const mergedHashes = await sirenaSnapshotBaseline(merge.data);
      if (!isCurrentCloudSession(session)) throw new Error("Сессия изменена");
      if (!cloudFingerprintEqual(mergedHashes, merge.remoteHashes)) {
        const payload = cloudSnapshotPayload(merge.data);
        transaction.set(ref, { ...payload, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
      }
      return { data: merge.data, mergedHashes, localHashes: merge.localHashes };
    });
    if (!isCurrentCloudSession(session)) return false;
    const wasReady = session.ready;
    session.ready = true;
    cloudSyncReady = true;
    // Preserve edits made during a network transaction. Keep its starting local
    // fingerprint as the ancestor until the follow-up merge can incorporate them.
    if (session.version !== version || (typeof busy !== "undefined" && busy)) {
      session.base = result.localHashes;
      session.dirty = true;
      queueSirenaCloudSync(session, 900);
    } else {
      session.base = result.mergedHashes;
      session.dirty = false;
      if (!cloudFingerprintEqual(result.localHashes, result.mergedHashes)) {
        const previousView = document.querySelector(".view.active")?.id;
        const previousTab = document.querySelector("[data-settings-tab].active")?.dataset.settingsTab;
        const currentId = currentChatId;
        // Initial account restore may select the cloud's latest conversation
        // only when the local composer has not acquired a draft or an open chat.
        const preserveChatDraft = wasReady || currentId !== null ||
          Boolean($("prompt")?.value) || selectedAttachments.length > 0 || multiAiMode;
        const snapshot = { ...result.data, currentChatId: currentId || result.data.currentChatId };
        session.applying = true;
        // Keep file buffers if they haven't changed on the other device. The cloud
        // writes only saved files; drafts remain outside the shared data.
        try {
          const saved = applySirenaScopedSnapshot(snapshot);
          if (!saved) {
            setAccountSyncStatus("Облачная копия сохранена, но не хватает места в браузере.", "error", true);
          }
          displaySirenaScopedChat(snapshot, previousView, previousTab, preserveChatDraft);
        } finally { session.applying = false; }
      }
    }
    persistSirenaSyncBaseline(session);
    if (session.dirty) setAccountSyncStatus("Есть новые локальные изменения — синхронизация продолжится.", "working");
    else if (!sirenaUnsavedLocal.has(session.uid)) setAccountSyncStatus("Данные синхронизированы. Большие файлы остаются на этом устройстве.", "synced", true);
    success = true;
    return true;
  } catch (error) {
    if (!isCurrentCloudSession(session)) return false;
    session.dirty = true;
    persistSirenaSyncBaseline(session);
    const code = error?.code || "";
    if (code === "sirena/conflict") {
      setAccountSyncStatus("Одинаковые записи менялись на разных устройствах. Данные сохранены отдельно; ничего не перезаписано. Повторите после устранения конфликта.", "conflict", true);
    } else if (code === "sirena/cloud-size") {
      setAccountSyncStatus("Облачный лимит достигнут. Все данные остаются локально — освободите место в рабочем пространстве и повторите.", "error", true);
    } else if (code === "permission-denied" || code === "firestore/permission-denied") {
      setAccountSyncStatus("Вход выполнен, но Firestore запретил доступ. Нужно проверить правила для текущего UID. Данные сохранены локально.", "error", true);
    } else if (code === "sirena/invalid-data") {
      setAccountSyncStatus("Неизвестный формат облачных данных. Ничего не перезаписано.", "error", true);
    } else {
      console.warn("SIRENA cloud sync:", error);
      setAccountSyncStatus("Облако недоступно. Изменения сохранены в этом браузере; можно повторить синхронизацию.", "error", true);
    }
    return false;
  } finally {
    session.working = false;
    if (isCurrentCloudSession(session)) {
      cloudWriteInProgress = false;
      cloudLoadInProgress = false;
      // Do not spin on offline/permission/conflict. Online, visibility changes or manual retry suffice.
      if (success) {
        subscribeSirenaCloud(session);
        if ((session.dirty || session.remoteChangedWhileWorking) && !session.timer) queueSirenaCloudSync(session, 900);
      }
    }
  }
}
window.addEventListener("online", () => {
  if (sirenaCloudSession) queueSirenaCloudSync(sirenaCloudSession, 250);
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && sirenaCloudSession) queueSirenaCloudSync(sirenaCloudSession, 250);
});
