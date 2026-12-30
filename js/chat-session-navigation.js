"use strict";

function newChat() {
  try {
  resetChatRequest();

  deactivateMultiAi();
  closeAttachMenu();
  selectedAttachments.length = 0;
  renderAttachments();

  currentChatId = null;
  $("chat").innerHTML = "";

  $("hero").style.display = "";
  if ($("agents")) $("agents").style.display = "";
  if ($("agentTitle")) $("agentTitle").style.display = "";

  $("prompt").value = "";
  resizePrompt();
  $("pageName").textContent = "Новый чат";

  renderHistory();
  showView("chatView");
  $("prompt").focus();
  } catch (error) {
    console.error("SIRENA new chat reset failed:", error);
    currentChatId = null;
    $("chat")?.replaceChildren();
    if ($("prompt")) $("prompt").value = "";
    if ($("hero")) $("hero").style.display = "";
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
  if (busy) {
    if (multiAiMode) showView("chatView");
    return;
  }
  if (!multiAiMode && currentChatId) newChat();
  showView("chatView");
  if (!multiAiMode) $("multiAiOption")?.click();
  $("sidebarMultiAi")?.classList.add("active");
});
