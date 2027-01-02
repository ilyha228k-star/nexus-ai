"use strict";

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
  if (name === "new-chat" && !confirmSirenaDraftDiscard()) return;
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
