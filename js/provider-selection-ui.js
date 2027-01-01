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

async function loadProviders() {
  const el = $("providerSelect");
  if (!el) return;

  const sequence = ++sirenaProviderLoadSequence;
  applySirenaModelPreferences();
  try {
    const response = await fetch(API_BASE + "/providers");
    if (!response.ok) throw new Error("providers " + response.status);
    const data = await response.json();
    if (sequence !== sirenaProviderLoadSequence) return;
    const reserve=data.video_reserve;
    sirenaSandbaseVideoReserveAvailable=reserve?.id==="deepseek-reserve"&&reserve.model==="deepseek/deepseek-v4.1-flash-1214:free"&&reserve.configured===true&&reserve.free_only===true&&reserve.automatic===true;
    const byId = {};
    (data.providers || []).forEach(p => { byId[p.id] = p; });

    SIRENA_SELECTABLE_PROVIDER_IDS.forEach(id => {
      const p = byId[id];
      if (!p || !p.configured) {
        setProviderOption(id, false, "нет ключа");
      } else if (p.key_valid === false) {
        setProviderOption(id, false, "ключ недействителен");
      } else {
        setProviderOption(id, true, p.experimental ? "доступность не проверена" : "", p.label);
      }
    });
  } catch (e) {
    if (sequence !== sirenaProviderLoadSequence) return;
    sirenaSandbaseVideoReserveAvailable=false;
    console.warn("SIRENA providers:", e);
    SIRENA_SELECTABLE_PROVIDER_IDS.forEach(id => {
      setProviderOption(id, false, "недоступно");
    });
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

  document.querySelectorAll(".provider-item").forEach(item => {
    const option = Array.from(select.options)
      .find(o => o.value === item.dataset.provider);

    item.disabled = !option || option.disabled;
    item.classList.toggle(
      "selected",
      item.dataset.provider === select.value
    );
  });
  syncSettingsProvider();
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

document.querySelectorAll(".provider-item").forEach(item => {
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
