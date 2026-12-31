/* Settings handlers */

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

document.querySelectorAll("[data-cursor-glow]").forEach(button => {
  button.addEventListener("click", () => {
    settings.cursorGlow = button.dataset.cursorGlow;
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
  window.syncLiquidLight?.();
  saveSettings();
});
[["cursorGlowSize", " px"], ["cursorGlowIntensity", "%"]].forEach(([id, unit]) => {
  $(id)?.addEventListener("input", event => {
    settings[id] = Number(event.target.value);
    $(id + "Value").textContent = settings[id] + unit;
    window.syncLiquidLight?.();
    renderSettingsAppearancePreview();
    saveSettings();
  });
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
function renderSettingsAppearancePreview() {
  const preview = $("appearancePreview");
  if (!preview) return;
  preview.dataset.previewEffect = settings.effect || defaults.effect;
  preview.dataset.previewCursor = settings.cursorGlow || defaults.cursorGlow;
  preview.style.setProperty("--preview-cursor-size", (Math.min(44, Math.max(18, Number(settings.cursorGlowSize) || defaults.cursorGlowSize))) + "px");
  preview.style.setProperty("--preview-cursor-intensity", Math.min(1, Math.max(0, Number(settings.cursorGlowIntensity) / 100 || 0)));
  preview.dataset.previewMotion = settings.motion || defaults.motion;
  preview.dataset.previewDensity = settings.uiDensity || defaults.uiDensity;
  preview.style.setProperty("--preview-intensity", Math.min(1, Math.max(0, Number(settings.intensity) / 100 || 0)));
  preview.style.setProperty("--preview-radius", (Number(settings.uiRadius) || defaults.uiRadius || 22) + "px");
  preview.style.setProperty("--preview-scale", (Number(settings.fontScale) || 100) / 100);
}
function activateSettingsTab(name) {
  const tabName = name === "memory" ? "personalization" : name;
  document.querySelectorAll("[data-settings-tab]").forEach(tab => {
    const active = tab.dataset.settingsTab === tabName;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-settings-section]").forEach(section => section.classList.toggle("active", section.dataset.settingsSection === tabName));
  $("memoryView")?.classList.toggle("active", tabName === "personalization");
  renderSettingsAppearancePreview();
  syncSettingsTeamOptions();
  if (typeof syncSettingsProvider === "function") syncSettingsProvider();
}
document.querySelectorAll("[data-settings-tab]").forEach(button => button.addEventListener("click", () => {
  activateSettingsTab(button.dataset.settingsTab);
  const scroller = document.querySelector(".content");
  if (scroller) scroller.scrollTop = 0;
}));
document.querySelectorAll("[data-open-settings-view]").forEach(button => button.addEventListener("click", () => showView(button.dataset.openSettingsView)));
$("settingsView")?.addEventListener("click", renderSettingsAppearancePreview);
$("settingsView")?.addEventListener("input", renderSettingsAppearancePreview);

const settingsTeamPairs = [["settingsMultiOptimize","multiAiOptimize"],["settingsMultiSubagents","multiAiSubagents"]];
function syncSettingsTeamOptions() {
  settingsTeamPairs.forEach(([mirror, original]) => {
    if ($(mirror) && $(original)) $(mirror).checked = $(original).checked;
  });
}
settingsTeamPairs.forEach(([mirror, original]) => {
  $(mirror)?.addEventListener("change", () => { if ($(original)) $(original).checked = $(mirror).checked; });
  $(original)?.addEventListener("change", syncSettingsTeamOptions);
});
renderSettingsAppearancePreview();

$("resetSettings")?.addEventListener("click", () => {
  if (!confirm("Вернуть настройки SIRENA по умолчанию? Чаты, файлы и сохранённые факты останутся.")) return;
  settings = { ...defaults, memoryAutoEnabled: true };
  if ($("aiInstruction")) $("aiInstruction").value = "";
  applyTheme();
  $("instructionStatus").textContent = "Настройки сброшены";
  if (typeof renderMemories === "function") renderMemories();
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
