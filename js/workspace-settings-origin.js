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
attachTrigger.addEventListener("click", () => {
  attachPicker.classList.toggle("open");
});

$("addPhotoBtn").addEventListener("click", () => {
  closeAttachMenu();
  photoInput.click();
});

$("addFileBtn").addEventListener("click", () => {
  closeAttachMenu();
  fileInput.click();
});

photoInput.addEventListener("change", () => {
  addAttachments(photoInput.files);
  photoInput.value = "";
});

fileInput.addEventListener("change", () => {
  addAttachments(fileInput.files);
  fileInput.value = "";
});

document.addEventListener("click", event => {
  if (!attachPicker.contains(event.target)) {
    closeAttachMenu();
  }
});
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && settings.enterToSend !== false) {
    event.preventDefault();
    sendMessage();
  }
});

/* =========================
   NEW CHAT
========================= */

function newChat() {
  try {
  if (busy && currentController) {
    discardCurrentResponse = true;
    currentController.abort();
    busy = false;
    currentController = null;
    setSendButtonMode(false);
  }

  // Новый чат всегда возвращает интерфейс в обычный режим.
  multiAiMode = false;
  document.body.classList.remove("multi-ai-mode");
  $("multiAiOption")?.classList.remove("multi-active");
  $("sidebarMultiAi")?.classList.remove("active");
  document.querySelector('.nav-btn[data-view="chatView"]')?.classList.add("active");
  const multiLabel = $("multiAiOption")?.querySelector("small");
  if (multiLabel) multiLabel.textContent = "4 агента + субагенты по необходимости";
  const launch = $("multiLaunch");
  if (launch) launch.classList.remove("active");
  closeAttachMenu();

  currentChatId = null;
  $("chat").innerHTML = "";

  $("hero").style.display = "";
  if ($("agents")) $("agents").style.display = "";
  if ($("agentTitle")) $("agentTitle").style.display = "";
  $("suggestions").style.display = "";

  $("prompt").value = "";
  resizePrompt();
  $("pageName").textContent = "Новый чат";

  renderHistory();
  showView("chatView");
  $("chat").replaceChildren();
  $("prompt").value = "";
  $("prompt").focus();
  } catch (error) {
    console.error("SIRENA new chat reset failed:", error);
    currentChatId = null;
    $("chat")?.replaceChildren();
    if ($("prompt")) $("prompt").value = "";
    if ($("hero")) $("hero").style.display = "";
    if ($("suggestions")) $("suggestions").style.display = "";
    if ($("pageName")) $("pageName").textContent = "Новый чат";
    document.querySelector(".composer")?.style && (document.querySelector(".composer").style.display = "flex");
    document.body.classList.remove("multi-ai-mode");
    multiAiMode = false;
    document.querySelectorAll(".view").forEach(view => view.classList.toggle("active", view.id === "chatView"));
  }
}
window.sirenaStartNewChat = newChat;

$("newChatBtn").addEventListener("click", newChat);
$("newChatSidebar")?.addEventListener("click", newChat);
$("sidebarMultiAi")?.addEventListener("click", () => {
  showView("chatView");
  if (!multiAiMode) $("multiAiOption")?.click();
  $("sidebarMultiAi")?.classList.add("active");
});
/* =========================
   SUGGESTIONS
========================= */

document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => {
    $("prompt").value = button.dataset.prompt;
    sendMessage();
  });
});

/* =========================
   CALCULATOR
========================= */

/* Tiny Transformer training UI moved to js/origin-model-training.js. */

/* ORIGIN Multi-AI Teacher Mode: iterative, reviewed training-corpus builder. */
let originTeacherDraft="";
let originTeacherBlocks=0;
let originTeacherAddedChars=0;
const originTeacherGenerate=originEl("originTeacherGenerate");
const originTeacherAppend=originEl("originTeacherAppend");
const originTeacherTypeLabels={
  grade1:"базовый курс первого класса",
  balanced:"смешанный корпус",
  knowledge:"фундаментальные знания",
  dialogue:"естественные диалоги",
  reasoning:"логика и рассуждения",
  math:"математика",
  code:"программирование",
  correction:"исправление ошибок"
};
