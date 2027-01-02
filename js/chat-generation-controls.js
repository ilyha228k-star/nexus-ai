"use strict";

function setSendButtonMode(generating) {
  const btn = $("sendBtn");
  btn.disabled = false;
  btn.innerHTML = generating ? "■" : "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"m5 12 14-7-5 14-3-6-6-1Z\"/><path d=\"m11 13 8-8\"/></svg>";
  btn.title = generating ? "Остановить" : "Отправить";
  btn.setAttribute("aria-label", btn.title);
  if (typeof syncSirenaChatExport === "function") syncSirenaChatExport();
}

function stopGeneration() {
  if (!busy || !currentController) return;
  stoppedByUser = true;
  const controller = currentController;
  controller.abort();
  try {
    handleSirenaChatRequestError(controller.signal.reason);
  } finally {
    finishSirenaChatRequest(controller, $("prompt"));
  }
}

$("sendBtn").addEventListener("click", () => {
  if (busy) {
    stopGeneration();
  } else {
    sendMessage();
  }
});
