"use strict";

let multiAiActivationTimer = null;
function deactivateMultiAi() {
  multiAiMode = false;
  document.body.classList.remove("multi-ai-mode");
  $("multiAiOption").classList.remove("multi-active");
  $("sidebarMultiAi")?.classList.remove("active");
  $("multiAiOption").querySelector("small").textContent = "Этапы по задаче · субагенты при необходимости";
  $("multiLaunch").classList.remove("active");
}

function activateMultiAi() {
  multiAiMode = true;
  document.body.classList.add("multi-ai-mode");
  $("multiAiOption").classList.add("multi-active");
  $("sidebarMultiAi")?.classList.add("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.remove("active");
  $("multiAiOption").querySelector("small").textContent = "Режим Multi-AI активен";
}
$("multiAiOption").addEventListener("click", () => {
  if (busy) return;
  if (currentChatId && !confirmSirenaDraftDiscard()) return;
  closeAttachMenu();
  const launch = $("multiLaunch");
  if (multiAiActivationTimer) { clearTimeout(multiAiActivationTimer); multiAiActivationTimer = null; }
  if (currentChatId) {
    const wasMulti = multiAiMode;
    newChat();
    if (wasMulti) return;
  }
  if (multiAiMode) {
    deactivateMultiAi();
    document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
    return;
  }
  const introEnabled = settings.motion !== "off" && settings.multiIntroAnimation !== false &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  activateMultiAi();
  // The mode is available immediately, with a brief, non-blocking confirmation.
  if (introEnabled) {
    launch.querySelector(".multi-launch-label").textContent = "Режим Multi-AI включён";
    launch.classList.add("active");
    multiAiActivationTimer = window.setTimeout(() => {
      launch.classList.remove("active");
      multiAiActivationTimer = null;
    }, 800);
  }
});
