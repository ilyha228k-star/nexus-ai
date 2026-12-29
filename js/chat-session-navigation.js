"use strict";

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
