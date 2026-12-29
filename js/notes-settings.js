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
