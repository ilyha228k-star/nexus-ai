"use strict";

let sirenaStorageWarningShown = false;
function sirenaLocalKey(base) { return typeof sirenaStorageKey === "function" ? sirenaStorageKey(base) : base; }

function readSirenaLocalValue(base, fallback) {
  try {
    const value = localStorage.getItem(sirenaLocalKey(base));
    return value === null ? fallback : JSON.parse(value);
  } catch (error) {
    console.warn("SIRENA could not load " + base, error);
    return fallback;
  }
}

function writeSirenaLocalValue(base, value) {
  try {
    localStorage.setItem(sirenaLocalKey(base), JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn("SIRENA could not save " + base, error);
    // Do not lose a response or wedge the composer when storage is full or
    // inaccessible; retain in-memory state and explain it once per page.
    if (!sirenaStorageWarningShown) {
      sirenaStorageWarningShown = true;
      const note = document.createElement("div");
      note.setAttribute("role", "status");
      note.textContent = "Не удалось сохранить часть данных в этом браузере. Освободи место или проверь настройки хранения; не закрывай страницу, если важна текущая переписка. После окончания ответа можно скачать её в меню: «Скачать .md».";
      note.style.cssText = "position:fixed;bottom:92px;left:50%;transform:translateX(-50%);width:min(460px,88vw);z-index:500;padding:11px 14px;background:var(--panel2,#202124);color:var(--text,#f4f5f6);border:1px solid var(--line,#45474b);border-radius:12px;font-size:12px;box-shadow:0 8px 24px #0005;line-height:1.5";
      document.body.appendChild(note);
      setTimeout(() => note.remove(), 9000);
    }
    return false;
  }
}

function queueSirenaCloudSave() {
  try { if (typeof scheduleCloudSave === "function") scheduleCloudSave(); }
  catch (error) { console.warn("SIRENA cloud scheduling failed", error); }
}

/* Load each key independently so a single malformed record doesn't prevent
 * valid settings, chat history or memories from restoring. Clear missing keys
 * on scope changes rather than carrying another account's state forward. */
function loadStorage() {
  try { localStorage.removeItem(sirenaLocalKey("nexus_notes")); } catch (_) {}
  const savedMemories = readSirenaLocalValue(MEMORY_STORAGE_KEY, []);
  sirenaMemories = Array.isArray(savedMemories) ? savedMemories.filter(item => item && typeof item.text === "string").slice(0, 60) : [];
  const savedSkills = readSirenaLocalValue(SKILLS_STORAGE_KEY, []);
  sirenaSkills = Array.isArray(savedSkills) ? savedSkills.filter(item => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.instructions === "string") : [];
  const savedActiveSkills = readSirenaLocalValue(ACTIVE_SKILLS_STORAGE_KEY, []);
  activeSkillIds = Array.isArray(savedActiveSkills) ? [...new Set(savedActiveSkills.filter(id => typeof id === "string"))].slice(0, 12) : [];
  const savedSettings = readSirenaLocalValue("nexus_settings", null);
  const validSettings = savedSettings && typeof savedSettings === "object" && !Array.isArray(savedSettings);
  settings = validSettings ? restoreSirenaSettings(savedSettings) : { ...defaults };
  // Legacy provider was a global localStorage key. It belongs only to the
  // guest namespace; never import it on login or into a different account.
  if (typeof sirenaLocalWorkspaceUid !== "undefined" && sirenaLocalWorkspaceUid === null &&
      (!validSettings || !Object.prototype.hasOwnProperty.call(savedSettings, "preferredProvider"))) {
    try {
      const legacyProvider = localStorage.getItem("nexus_provider");
      if (legacyProvider !== null) {
        settings.preferredProvider = normalizeSirenaProviderPreference(legacyProvider);
        if (writeSirenaLocalValue("nexus_settings", settings)) localStorage.removeItem("nexus_provider");
      }
    } catch (_) { /* keep legacy data if local migration could not persist */ }
  }
  const savedChats = readSirenaLocalValue("nexus_chats", []);
  chats = Array.isArray(savedChats) ? savedChats.filter(item => item && typeof item.id === "string" && Array.isArray(item.messages)).map(item => ({
    ...item,
    title: typeof item.title === "string" ? item.title : "Новый чат",
    updatedAt: Number(item.updatedAt) || 0,
    messages: item.messages.filter(message => message && ["user", "assistant"].includes(message.role) && typeof message.text === "string")
  })) : [];
}

function saveSettings() {
  writeSirenaLocalValue("nexus_settings", settings);
  queueSirenaCloudSave();
}
function saveChats() {
  writeSirenaLocalValue("nexus_chats", chats);
  queueSirenaCloudSave();
}
function saveMemories() {
  writeSirenaLocalValue(MEMORY_STORAGE_KEY, sirenaMemories);
  queueSirenaCloudSave();
  renderMemories();
}

function sirenaMemoryLabel(count) {
  if (count % 100 >= 11 && count % 100 <= 14) return count + " фактов";
  if (count % 10 === 1) return count + " факт";
  if (count % 10 >= 2 && count % 10 <= 4) return count + " факта";
  return count + " фактов";
}
function renderMemories() {
  const list = $("memoryList");
  const count = $("memoryCount");
  const enabled = settings.memoryAutoEnabled !== false;
  if (count) count.textContent = sirenaMemoryLabel(sirenaMemories.length);
  const indicator = document.querySelector(".memory-live-indicator");
  if (indicator) {
    indicator.textContent = enabled ? "● активна" : "○ выключена";
    indicator.style.opacity = enabled ? "" : ".7";
  }
  const status = $("memoryStatus");
  if (status) status.textContent = enabled
    ? "SIRENA использует только подходящие к запросу факты и устойчивые предпочтения. Изменить или удалить их можно здесь."
    : "Память выключена. Новые факты не записываются, а сохранённые не передаются модели. Они остаются доступными для изменения или удаления.";
  const clear = $("memoryClearBtn");
  if (clear) clear.disabled = sirenaMemories.length === 0;
  if (!list) return;
  list.replaceChildren();
  if (!sirenaMemories.length) {
    const empty = document.createElement("p");
    empty.className = "memory-empty";
    empty.textContent = enabled
      ? "Пока ничего не сохранено. Например, напиши «Запомни: я работаю над проектом SIRENA»."
      : "Сохранённых сведений нет. Включи память, если хочешь сохранять полезный контекст между диалогами.";
    list.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  const sorted = sirenaMemories.slice().sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  for (const item of sorted) {
    const card = document.createElement("div");
    card.className = "memory-item";
    const body = document.createElement("div");
    body.className = "memory-item-text";
    const fact = document.createElement("div");
    fact.textContent = item.text;
    const detail = document.createElement("small");
    detail.style.cssText = "display:block;margin-top:5px;color:var(--muted,#9ca3ad);font-size:11px;line-height:1.4";
    const date = Number(item.updatedAt || item.createdAt);
    detail.textContent = (item.source === "automatic" ? "Из диалога" : "Сохранено вручную") +
      (Number.isFinite(date) && date > 0 ? " · " + new Date(date).toLocaleDateString("ru-RU") : "") +
      (typeof isSirenaMemorySensitive === "function" && isSirenaMemorySensitive(item.text) ? " · не передаётся модели" : "");
    body.append(fact, detail);

    const actions = document.createElement("div");
    actions.className = "memory-actions";
    const edit = document.createElement("button");
    edit.className = "option"; edit.type = "button"; edit.textContent = "Изменить";
    edit.addEventListener("click", () => {
      if (!sirenaMemories.includes(item)) return;
      const next = prompt("Измени сохранённое сведение:", item.text);
      if (next === null || !next.trim()) return;
      const clean = next.trim().slice(0, 700);
      if (typeof isSirenaMemorySensitive === "function" && isSirenaMemorySensitive(clean)) {
        alert("Не сохраняй в памяти пароли, ключи, платёжные и другие чувствительные данные.");
        return;
      }
      item.text = clean;
      item.updatedAt = Date.now();
      item.source = "manual";
      delete item.kind; // re-evaluate relevance using the edited text
      saveMemories();
    });
    const remove = document.createElement("button");
    remove.className = "option memory-delete"; remove.type = "button"; remove.textContent = "Удалить";
    remove.addEventListener("click", () => {
      const index = sirenaMemories.indexOf(item);
      if (index >= 0) { sirenaMemories.splice(index, 1); saveMemories(); }
    });
    actions.append(edit, remove);
    card.append(body, actions);
    fragment.appendChild(card);
  }
  list.appendChild(fragment);
}
$("memoryClearBtn")?.addEventListener("click", () => {
  if (!sirenaMemories.length || !confirm("Очистить всю долговременную память SIRENA?")) return;
  sirenaMemories = [];
  saveMemories();
});
$("memoryAutoEnabled")?.addEventListener("change", event => {
  settings.memoryAutoEnabled = event.target.checked;
  saveSettings();
  renderMemories();
});
