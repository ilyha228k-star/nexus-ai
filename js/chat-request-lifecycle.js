"use strict";

/**
 * Запускает UI-жизненный цикл нового сообщения.
 */
function beginSirenaChatRequest(prompt, message, attachments, controller) {
  currentController = controller;
  busy = true;
  stoppedByUser = false;
  setSendButtonMode(true);

  $("hero").style.display = "none";
  $("agents")?.style && ($("agents").style.display = "none");
  $("agentTitle")?.style && ($("agentTitle").style.display = "none");

  const history = getCurrentChatHistory();
  prompt.value = "";
  resizePrompt();

  const userEntry = addMessage(
    "user",
    message || "Вложения: " + attachments.map(file => file.name).join(", "),
    true,
    null,
    attachments
  );

  const typing = createThinking();

  if (attachments.length) {
    selectedAttachments.splice(0, attachments.length);
    renderAttachments();
  }

  return { history, typing, userEntry };
}

/**
 * Освобождает общий UI только если завершается всё ещё активный запрос.
 */
function finishSirenaChatRequest(controller, prompt) {
  if (currentController !== controller) return;
  currentController = null;
  busy = false;
  setSendButtonMode(false);
  if ($("chatView").classList.contains("active")) prompt.focus();
}

function resetChatRequest() {
  if (typeof clearSirenaKimiReserveOffer === "function") clearSirenaKimiReserveOffer();
  clearTimeout(multiAiActivationTimer);
  multiAiActivationTimer = null;
  $("multiLaunch")?.classList.remove("active");
  const controller = currentController;
  stoppedByUser = false;
  controller?.abort();
  finishSirenaChatRequest(controller, $("prompt"));
}
