"use strict";

let multiAiActivationTimer = null;
function activateMultiAi() {
  multiAiMode = true;
  document.body.classList.add("multi-ai-mode");
  $("multiAiOption").classList.add("multi-active");
  $("sidebarMultiAi")?.classList.add("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.remove("active");
  $("multiAiOption").querySelector("small").textContent = "Команда активна";
  $("multiLaunch").querySelector(".multi-launch-label").textContent = "TEAM SYNCHRONIZED";
  window.setTimeout(() => $("multiLaunch")?.classList.remove("active"), 420);
}
$("multiAiOption").addEventListener("click", () => {
  if (busy) return;
  closeAttachMenu();
  const launch = $("multiLaunch");
  const button = $("multiAiOption");
  if (multiAiActivationTimer) { clearTimeout(multiAiActivationTimer); multiAiActivationTimer = null; }
  if (multiAiMode) {
    multiAiMode = false;
    document.body.classList.remove("multi-ai-mode");
    button.classList.remove("multi-active");
    $("sidebarMultiAi")?.classList.remove("active");
    document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
    button.querySelector("small").textContent = "4 агента + субагенты по необходимости";
    launch.classList.remove("active");
    return;
  }
  const introEnabled = settings.motion !== "off" && settings.multiIntroAnimation !== false;
  if (introEnabled) {
    launch.querySelector(".multi-launch-label").textContent = "SYNCHRONIZING AGENTS";
    launch.classList.add("active");
    multiAiActivationTimer = window.setTimeout(() => {
      multiAiActivationTimer = null;
      activateMultiAi();
    }, 1550);
  } else {
    launch.classList.remove("active");
    activateMultiAi();
  }
});
