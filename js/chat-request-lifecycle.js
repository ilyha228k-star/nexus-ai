"use strict";

/**
 * Запускает UI-жизненный цикл нового сообщения и создаёт контроллер запроса.
 */
function beginSirenaChatRequest(prompt, message, attachments) {
  busy = true;
  stoppedByUser = false;
  setSendButtonMode(true);

  if (!window.__sirenaAnimationsSession) {
    $("hero").style.display = "none";
    $("agents")?.style && ($("agents").style.display = "none");
    $("agentTitle")?.style && ($("agentTitle").style.display = "none");
    $("suggestions").style.display = "none";
  }

  const history = window.__sirenaAnimationsSession ? [] : getCurrentChatHistory();
  prompt.value = "";
  resizePrompt();

  if (!window.__sirenaAnimationsSession) {
    addMessage(
      "user",
      message || "Вложения: " + attachments.map(file => file.name).join(", "),
      true,
      null,
      attachments
    );
  }

  const typing = createThinking();

  if (attachments.length) {
    selectedAttachments.splice(0, attachments.length);
    renderAttachments();
  }

  const controller = new AbortController();
  currentController = controller;
  return { history, typing, controller };
}

/**
 * Освобождает общий UI только если завершается всё ещё активный запрос.
 */
function finishSirenaChatRequest(controller, prompt) {
  const wasAnimationsSession = Boolean(window.__sirenaAnimationsSession);
  window.__sirenaAnimationsSession = false;
  if (wasAnimationsSession) {
    multiAiMode = false;
    document.body.classList.remove("multi-ai-mode");
    $("multiAiOption")?.classList.remove("multi-active");
    $("sidebarMultiAi")?.classList.remove("active");
  }
  if (currentController !== controller) return;

  currentController = null;
  busy = false;
  setSendButtonMode(false);
  prompt.focus();
}
