"use strict";

function newChat() {
  try {
  resetChatRequest();

  deactivateMultiAi();
  closeAttachMenu();
  selectedAttachments.length = 0;
  renderAttachments();

  currentChatId = null;
  clearSirenaChatMessages();

  $("hero").style.display = "";
  if ($("agents")) $("agents").style.display = "";
  if ($("agentTitle")) $("agentTitle").style.display = "";

  $("prompt").value = "";
  $("prompt").setCustomValidity("");
  resizePrompt();
  $("pageName").textContent = "Новый чат";

  renderHistory();
  showView("chatView");
  $("prompt").focus();
  } catch (error) {
    console.error("SIRENA new chat reset failed:", error);
    currentChatId = null;
    if ($("chat")) clearSirenaChatMessages();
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

const startNewChatFromUser = () => { if (confirmSirenaDraftDiscard()) newChat(); };
$("newChatBtn").addEventListener("click", startNewChatFromUser);
$("newChatSidebar")?.addEventListener("click", startNewChatFromUser);
$("sidebarMultiAi")?.addEventListener("click", () => {
  if (busy) {
    if (multiAiMode) showView("chatView");
    return;
  }
  if (!multiAiMode && currentChatId) {
    if (!confirmSirenaDraftDiscard()) return;
    newChat();
  }
  showView("chatView");
  if (!multiAiMode) $("multiAiOption")?.click();
  $("sidebarMultiAi")?.classList.add("active");
});
