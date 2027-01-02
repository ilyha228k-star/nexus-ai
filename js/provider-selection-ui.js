/* ===== Smart Router: выбор провайдера и подпись под ответом ===== */
const PROVIDER_LABELS = {
  qwen: "Qwen 3.8 · Groq",
  groq: "GPT-OSS 120B · Groq",
  openrouter: "OpenRouter Free",
  gemini: "Gemini",
  groq20: "GPT-OSS 20B · Groq",
  cohere: "North Mini Code · Cohere",
  flint: "Flint 1.1",
  nemotron: "Nemotron 3 Ultra",
  muse: "Nemotron 3.5 Lightning",
  "kimi-k31":"Kimi K3.1 Pro · NVIDIA · эксперимент",
  "glm53-flash":"GLM 5.3 Flash · Free · эксперимент",
  "glm53-free":"GLM 5.3 · OpenRouter Free · эксперимент"
};

let sirenaSandbaseVideoReserveAvailable = false;
let sirenaKimiChatReserveConfigured = false;
const SIRENA_EXPERIMENTAL_PROVIDER_IDS = Object.freeze(["kimi-k31","glm53-flash","glm53-free"]);
function sirenaExperimentalProvider(value){return SIRENA_EXPERIMENTAL_PROVIDER_IDS.includes(value)?value:null;}
const SIRENA_SELECTABLE_PROVIDER_IDS=Object.freeze(["qwen",...SIRENA_EXPERIMENTAL_PROVIDER_IDS]);
function normalizeSirenaProviderPreference(value) {
  return SIRENA_SELECTABLE_PROVIDER_IDS.includes(value) ? value : "auto";
}
function getSelectedProvider() {
  const el = $("providerSelect");
  const v = normalizeSirenaProviderPreference(el?.value);
  const option = el && Array.from(el.options).find(item => item.value === v);
  return option && !option.disabled ? v : "auto";
}

// Model availability is shared service metadata, not a saved account choice.
// Keep the desired setting even when the currently usable model is Auto.
function applySirenaModelPreferences() {
  const select = $("providerSelect");
  const preference = normalizeSirenaProviderPreference(settings.preferredProvider);
  const option = select && Array.from(select.options).find(item => item.value === preference);
  if (select) select.value = option && !option.disabled ? preference : "auto";
  const thinking = $("thinkingLevel");
  if (thinking) thinking.value = ["low","medium","high"].includes(settings.thinkingLevel) ? settings.thinkingLevel : "medium";
  updateProviderPicker();
  updateThinkingPicker();
}
let sirenaProviderLoadSequence = 0;
// This metadata flag controls browser UX only. Worker authorization is
// authoritative even if a client has stale or missing metadata.
let sirenaPrivateModeEnabled = false;
let sirenaPrivateScopeEpoch = 0;
document.addEventListener("sirena-account-changing", () => ++sirenaPrivateScopeEpoch);
function sirenaPrivateModeActive() { return sirenaPrivateModeEnabled; }
function sirenaPrivateModeDenial(value) {
  return ["private_mode_owner_required","private_mode_unconfigured","private_mode_websocket_disabled"].includes(value?.code);
}
function sirenaPrivateAccessError(message) {
  return Object.assign(new Error(message), {code:"private_mode_owner_required"});
}

async function sirenaGenerationAccess(signal) {
  signal?.throwIfAborted();
  const headers = { "Content-Type": "application/json" };
  if (!sirenaPrivateModeActive()) return { headers };
  // The Firebase bearer may only be sent to the actual HTTPS SIRENA Worker.
  if (API_BASE !== "https://nexusaiapi.ilyha228k.workers.dev") throw sirenaPrivateAccessError("Личный режим недоступен для этого адреса API.");
  const user = sirenaAuth?.currentUser, uid = user?.uid, epoch = sirenaPrivateScopeEpoch;
  if (!uid || uid !== sirenaLocalWorkspaceUid || typeof user.getIdToken !== "function") {
    throw sirenaPrivateAccessError("Личный режим SIRENA: войди в аккаунт владельца.");
  }
  let token, timer, abortListener;
  try {
    token = await Promise.race([
      user.getIdToken(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Identity timeout")), 5000);
        if (signal) {
          abortListener = () => reject(new DOMException("Stopped", "AbortError"));
          if (signal.aborted) abortListener();
          else signal.addEventListener("abort", abortListener, {once:true});
        }
      })
    ]);
  }
  catch (_) {
    signal?.throwIfAborted();
    throw sirenaPrivateAccessError("Не удалось подтвердить аккаунт владельца. Войди снова.");
  } finally {
    clearTimeout(timer);
    if (abortListener) signal?.removeEventListener("abort", abortListener);
  }
  signal?.throwIfAborted();
  if (epoch !== sirenaPrivateScopeEpoch || sirenaAuth?.currentUser?.uid !== uid || sirenaLocalWorkspaceUid !== uid) {
    throw new DOMException("Account changed", "AbortError");
  }
  if (typeof token !== "string" || !token || token.length > 5000 || !/^[A-Za-z0-9._-]+$/.test(token)) {
    throw sirenaPrivateAccessError("Не удалось подтвердить аккаунт владельца.");
  }
  headers.Authorization = "Bearer " + token;
  // No redirects with bearer credentials; no token in URL, body or storage.
  return { headers, redirect:"error" };
}


// Last completed ordinary explicit-model text request, in memory only.
// This is historical evidence, not a live health check or a route decision.
const SIRENA_INFERENCE_MODELS = Object.freeze({
  qwen: ["qwen/qwen3.8-27b"],
  "kimi-k31": ["moonshotai/kimi-k3.1-pro"],
  "glm53-flash": ["z-ai/glm-5.3-flash", "z-ai/glm-5.3-flash-free"],
  "glm53-free": ["z-ai/glm-5.3:free"]
});
const SIRENA_INFERENCE_LABELS = Object.freeze({
  success: "ответ получен", timeout: "таймаут", rate: "лимит запросов",
  access: "ошибка доступа", network: "сбой соединения", truncated:"ответ обрезан лимитом", unverified: "ответ не подтверждён"
});
const sirenaInferenceResults = new Map();
const sirenaInferenceLatest = new Map();
let sirenaInferenceEpoch = 0;
let sirenaInferenceSequence = 0;

function beginSirenaInferenceObservation(provider, signal) {
  if (!SIRENA_SELECTABLE_PROVIDER_IDS.includes(provider) || !signal || signal.aborted) return null;
  const token = { provider, signal, scope: sirenaInferenceEpoch, id: ++sirenaInferenceSequence };
  sirenaInferenceLatest.set(provider, token.id);
  return token;
}
function sirenaInferenceResponseCategory(provider, meta, text) {
  const allowed = SIRENA_INFERENCE_MODELS[provider];
  if (!allowed || meta?.provider !== provider || meta.fallback_from || typeof text !== "string" ||
      !text.trim() || /^\s*<think>/i.test(text)) return "unverified";
  if (provider === "qwen") return allowed.includes(meta.model) ? (meta.incomplete===true?"truncated":"success") : "unverified";
  if (!allowed.includes(meta.requested_model)) return "unverified";
  // The Worker accepts this one official alias for the pinned free route.
  return meta.model === meta.requested_model || (provider === "glm53-free" && meta.model === "z-ai/glm-5.3")
    ? (meta.incomplete===true?"truncated":"success") : "unverified";
}
function sirenaInferenceFailureCategory(provider, data, httpStatus) {
  const attempt = Array.isArray(data?.attempts) ? data.attempts.find(a =>
    a?.provider === provider && SIRENA_INFERENCE_MODELS[provider]?.includes(a.model)) : null;
  if (data?.provider_blocked === true || attempt?.kind === "blocked" ||
      (Array.isArray(data?.attempts) && data.attempts.length && !attempt)) return "unverified";
  // Worker emits exact Timeout marker, not an inferred regex from raw errors.
  if (attempt?.error === "Timeout" || httpStatus === 408 || httpStatus === 504) return "timeout";
  const status = attempt?.status || (httpStatus === 502 ? data?.upstream_status : undefined) || (!httpStatus ? data?.status || data?.upstream_status : httpStatus);
  if (status === 429) return "rate";
  if ([401, 402, 403].includes(status)) return "access";
  return "unverified";
}
function finishSirenaInferenceObservation(token, category) {
  if (!token || token.signal.aborted || token.scope !== sirenaInferenceEpoch ||
      sirenaInferenceLatest.get(token.provider) !== token.id ||
      !Object.hasOwn(SIRENA_INFERENCE_LABELS, category)) return;
  // Store exactly category and timestamp, never message/model error/credentials.
  sirenaInferenceLatest.delete(token.provider);
  sirenaInferenceResults.set(token.provider, { category, at: Date.now() });
  updateProviderPicker();
}
function sirenaInferenceResultText(provider) {
  const result = sirenaInferenceResults.get(provider);
  return result ? SIRENA_INFERENCE_LABELS[result.category] + " · " +
    new Date(result.at).toLocaleString("ru-RU", { day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit" }) : "";
}
document.addEventListener("sirena-account-changing", () => {
  ++sirenaInferenceEpoch;
  sirenaInferenceResults.clear();
  sirenaInferenceLatest.clear();
  updateProviderPicker();
});


function providerTagText(meta) {
  const name = meta.label || meta.provider_label || PROVIDER_LABELS[meta.provider] || meta.provider;
  let text = "via " + name;
  if (meta.model) text += " · " + meta.model;
  if (meta.fallback_from) {
    text += " · резерв после " + (PROVIDER_LABELS[meta.fallback_from] || meta.fallback_from);
  }
  return text;
}

function setProviderOption(value, enabled, note, label) {
  const el = $("providerSelect");
  if (!el) return;
  const opt = Array.from(el.options).find(o => o.value === value);
  if (!opt) return;
  opt.disabled = !enabled;
  opt.textContent = (label || PROVIDER_LABELS[value]) + (note ? " (" + note + ")" : "");

}

// Metadata only: one bounded retry for transient transport/server errors.
// Neither a metadata response nor a retry probes an upstream model.
async function fetchSirenaProviderMetadata() {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(API_BASE + "/providers", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          const error = new Error("providers " + response.status);
          error.retryable = [408, 500, 502, 503, 504].includes(response.status) && !response.headers.get("Retry-After");
          throw error;
        }
        const data = await response.json();
        if (!Array.isArray(data?.providers) || !data.providers.length || !data.providers.every(p => p && typeof p.id === "string" && typeof p.configured === "boolean")) {
          throw new Error("Invalid provider metadata");
        }
        return data;
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const error = new Error("Provider metadata timeout");
          error.retryable = true;
          reject(error);
        }, 4000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function setSirenaProviderMetadataStatus(state) {
  const status = $("providerMetadataStatus"), refresh = $("providerMetadataRefresh");
  if (!status || !refresh) return;
  const active = state !== "ready";
  if (!active && document.activeElement === refresh) providerTrigger.focus();
  status.hidden = !active && !sirenaPrivateModeActive();
  refresh.hidden = !active;
  status.textContent = state === "loading" ? "Проверяем список моделей…" :
    state === "failed" ? "Не удалось получить список моделей. Статус подключения неизвестен." :
    state === "partial" ? "Получены не все сведения о моделях." : sirenaPrivateModeActive() ? "Личный режим: генерация только владельцу." : "";
  refresh.disabled = state === "loading";
  // Also explain the effective Auto selection when the dropdown is closed.
  providerTrigger.title = ["failed", "partial"].includes(state) ? "Статус моделей неизвестен. Откройте список, чтобы обновить." :
    sirenaPrivateModeActive() ? "Личный режим: генерация только владельцу." : "";
  const settingsStatus = $("settingsProviderMetadataStatus"), settingsRefresh = $("settingsProviderMetadataRefresh");
  if (settingsStatus && settingsRefresh) {
    settingsStatus.textContent = (state === "ready" ? "Список получен. Подключение настроено для доступных моделей, но это не проверка ответа ИИ." : status.textContent) +
      (sirenaPrivateModeActive() ? " Личный режим: только владелец. Команда с инструментами и ORIGIN отключены." : "");
    settingsRefresh.disabled = state === "loading";
  }
}

async function loadProviders() {
  const el = $("providerSelect");
  if (!el) return;

  const sequence = ++sirenaProviderLoadSequence;
  applySirenaModelPreferences();
  setSirenaProviderMetadataStatus("loading");
  try {
    let data;
    try {
      data = await fetchSirenaProviderMetadata();
    } catch (error) {
      if (sequence !== sirenaProviderLoadSequence) return;
      // Fetch rejects with TypeError on a network/CORS failure. Never retry
      // explicit rate limits, auth errors, Retry-After, or malformed metadata.
      if (error?.retryable !== true && !(error instanceof TypeError)) throw error;
      await new Promise(resolve => setTimeout(resolve, 350));
      if (sequence !== sirenaProviderLoadSequence) return;
      data = await fetchSirenaProviderMetadata();
    }
    if (sequence !== sirenaProviderLoadSequence) return;
    const reserve=data.video_reserve;
    sirenaSandbaseVideoReserveAvailable=reserve?.id==="deepseek-reserve"&&reserve.model==="deepseek/deepseek-v4.1-flash-1214:free"&&reserve.configured===true&&reserve.free_only===true&&reserve.automatic===true;
    if (typeof data.private_mode === "boolean") sirenaPrivateModeEnabled = data.private_mode;
    const chatReserve = data.chat_reserve;
    sirenaKimiChatReserveConfigured = chatReserve?.id === "deepseek-reserve" &&
      chatReserve.model === "deepseek/deepseek-v4.1-flash-1214:free" &&
      chatReserve.for_provider === "kimi-k31" && chatReserve.configured === true &&
      chatReserve.free_only === true && chatReserve.automatic === false && chatReserve.owner_only === true;

    const byId = new Map(data.providers.map(p => [p.id, p]));

    SIRENA_SELECTABLE_PROVIDER_IDS.forEach(id => {
      const p = byId.get(id);
      if (!p) {
        setProviderOption(id, false, "статус неизвестен");
      } else if (!p.configured) {
        setProviderOption(id, false, "нет ключа");
      } else if (p.key_valid === false) {
        setProviderOption(id, false, "ключ недействителен");
      } else {
        setProviderOption(id, true, SIRENA_EXPERIMENTAL_PROVIDER_IDS.includes(id) ? "доступность не проверена" : "", p.label);
      }
    });
    setSirenaProviderMetadataStatus(SIRENA_SELECTABLE_PROVIDER_IDS.every(id => byId.has(id)) ? "ready" : "partial");
  } catch (e) {
    if (sequence !== sirenaProviderLoadSequence) return;
    sirenaSandbaseVideoReserveAvailable=false;
    sirenaKimiChatReserveConfigured=false;
    console.warn("SIRENA providers:", e);
    SIRENA_SELECTABLE_PROVIDER_IDS.forEach(id => {
      setProviderOption(id, false, "статус неизвестен");
    });
    setSirenaProviderMetadataStatus("failed");
  }

  // Read the current account's desired preference, not the account or
  // selector value that happened to exist when this request started.
  applySirenaModelPreferences();
}

$("providerSelect").addEventListener("change", () => {
  const select = $("providerSelect"), preference = normalizeSirenaProviderPreference(select.value);
  const option = Array.from(select.options).find(item => item.value === preference);
  if (select.value !== preference || !option || option.disabled) return applySirenaModelPreferences();
  settings.preferredProvider = preference;
  saveSettings();
  updateProviderPicker();
});

const providerPicker = $("providerPicker");
const providerTrigger = $("providerTrigger");
const providerMenu = $("providerMenu");
const providerCurrent = $("providerCurrent");
const providerMetadataStatus = document.createElement("div");
providerMetadataStatus.id = "providerMetadataStatus";
providerMetadataStatus.className = "provider-item";
providerMetadataStatus.setAttribute("role", "status");
providerMetadataStatus.style.cursor = "default";
providerMetadataStatus.hidden = true;
const providerMetadataRefresh = document.createElement("button");
providerMetadataRefresh.id = "providerMetadataRefresh";
providerMetadataRefresh.type = "button";
providerMetadataRefresh.className = "provider-item";
providerMetadataRefresh.textContent = "Обновить список моделей";
providerMetadataRefresh.hidden = true;
providerMetadataRefresh.addEventListener("click", () => loadProviders());
providerMenu.prepend(providerMetadataStatus, providerMetadataRefresh);
const settingsProviderRow = $("settingsProvider")?.closest(".setting-control");
if (settingsProviderRow) {
  const row = document.createElement("div");
  row.className = "setting-control";
  const info = document.createElement("div");
  const heading = document.createElement("strong");
  heading.textContent = "Список моделей";
  const status = document.createElement("small");
  status.id = "settingsProviderMetadataStatus";
  status.setAttribute("role", "status");
  status.textContent = "Проверяем список моделей…";
  info.append(heading, status);
  const refresh = document.createElement("button");
  refresh.id = "settingsProviderMetadataRefresh";
  refresh.type = "button";
  refresh.className = "option";
  refresh.textContent = "Обновить";
  refresh.addEventListener("click", () => loadProviders());
  row.append(info, refresh);
  settingsProviderRow.after(row);
  const summary = document.createElement("div");
  summary.id = "settingsProviderInferenceResults";
  summary.className = "settings-help";
  summary.setAttribute("role", "status");
  row.after(summary);
}


function syncSettingsProvider() {
  const select = $("providerSelect");
  const mirror = $("settingsProvider");
  if (!select || !mirror) return;
  mirror.replaceChildren(...Array.from(select.options, item => item.cloneNode(true)));
  mirror.value = select.value;
}
$("settingsProvider")?.addEventListener("change", event => {
  const select = $("providerSelect");
  const option = Array.from(select.options).find(item => item.value === event.target.value);
  if (!option || option.disabled) return syncSettingsProvider();
  select.value = option.value;
  select.dispatchEvent(new Event("change"));
});
function updateProviderPicker() {
  const select = $("providerSelect");
  const current = select.options[select.selectedIndex];

  providerCurrent.textContent =
    select.value === "auto" ? "Auto" : current.textContent;

  document.querySelectorAll(".provider-item[data-provider]").forEach(item => {
    const option = Array.from(select.options)
      .find(o => o.value === item.dataset.provider);

    item.disabled = !option || option.disabled;
    if (option) {
      const result = sirenaInferenceResultText(item.dataset.provider);
      item.textContent = option.textContent + (result ? " · последний: " + result : "");
    }
    item.classList.toggle(
      "selected",
      item.dataset.provider === select.value
    );
  });
  syncSettingsProvider();
  const summary = $("settingsProviderInferenceResults");
  if (summary) {
    const hint = document.createElement("p");
    hint.textContent = "Последние ответы в этой сессии (только ручной выбор модели в чате, не проверка доступности сейчас).";
    summary.replaceChildren(hint);
    for (const id of SIRENA_SELECTABLE_PROVIDER_IDS) {
      const result = sirenaInferenceResultText(id);
      if (!result) continue;
      const line = document.createElement("div");
      line.textContent = PROVIDER_LABELS[id] + ": " + result;
      summary.append(line);
    }
  }
}

providerTrigger.setAttribute("aria-controls", "providerMenu");
providerTrigger.setAttribute("aria-expanded", "false");
function closeProviderMenu(restoreFocus = false) {
  // Match the logical state immediately, not after a timer. This keeps rapid
  // reopening, keyboard focus and background-tab timer throttling consistent.
  providerPicker.classList.remove("open");
  providerMenu.hidden = true;
  providerTrigger.setAttribute("aria-expanded", "false");
  if (restoreFocus) providerTrigger.focus();
}

providerTrigger.addEventListener("click", () => {
  if (providerMenu.hidden) {
    
    providerMenu.hidden = false;

    providerMenu.offsetHeight;
    providerPicker.classList.add("open");
    providerTrigger.setAttribute("aria-expanded", "true");
    
  } else {
    closeProviderMenu();
  }
});

document.querySelectorAll(".provider-item[data-provider]").forEach(item => {
  item.addEventListener("click", () => {
    const select = $("providerSelect");
    const option = Array.from(select.options)
      .find(o => o.value === item.dataset.provider);

    if (!option || option.disabled) return;

    select.value = item.dataset.provider;
    select.dispatchEvent(new Event("change"));

    closeProviderMenu(true);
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

thinkingTrigger.setAttribute("aria-controls", "thinkingMenu");
thinkingTrigger.setAttribute("aria-expanded", "false");
function closeThinkingMenu(restoreFocus = false) {
  // Match the logical state immediately, not after a timer. This keeps rapid
  // reopening, keyboard focus and background-tab timer throttling consistent.
  thinkingPicker.classList.remove("open");
  thinkingMenu.hidden = true;
  thinkingTrigger.setAttribute("aria-expanded", "false");
  if (restoreFocus) thinkingTrigger.focus();
}

thinkingTrigger.addEventListener("click", () => {
  if (thinkingMenu.hidden) {
    thinkingMenu.hidden = false;

    thinkingMenu.offsetHeight;
    thinkingPicker.classList.add("open");
    thinkingTrigger.setAttribute("aria-expanded", "true");
  } else {
    closeThinkingMenu();
  }
});

document.querySelectorAll(".thinking-item").forEach(item => {
  item.addEventListener("click", () => {
    thinkingSelect.value = item.dataset.level;
    thinkingSelect.dispatchEvent(new Event("change"));

    updateThinkingPicker();
    closeThinkingMenu(true);
  });
});

thinkingSelect.addEventListener("change", () => {
  if (!["low", "medium", "high"].includes(thinkingSelect.value)) return applySirenaModelPreferences();
  settings.thinkingLevel = thinkingSelect.value;
  saveSettings();
  updateThinkingPicker();
});

document.addEventListener("click", event => {
  if (
    !thinkingPicker.contains(event.target) &&
    !thinkingMenu.hidden
  ) {
    closeThinkingMenu();
  }
});

updateThinkingPicker();

// Escape applies only to the currently open compact selector.
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (!providerMenu.hidden) { event.preventDefault(); closeProviderMenu(true); }
  else if (!thinkingMenu.hidden) { event.preventDefault(); closeThinkingMenu(true); }
});
