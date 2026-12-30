"use strict";

function handleSirenaChatRequestError(error, typing) {
  typing?.remove();
  if (window.__sirenaAnimationsSession) {
    $("cfStatus").textContent = stoppedByUser ? "Остановлено" : "Не удалось выполнить задачу Animations.";
    return;
  }

  if (error.name === "AbortError" && stoppedByUser) {
    addMessage("assistant", "Генерация остановлена.", false);
  } else if (error.name === "AbortError") {
    addMessage("assistant", "Превышено время ожидания ответа. Попробуй ещё раз.");
  } else {
    addMessage("assistant", "Ошибка: " + (error.message || "неизвестная ошибка"));
  }
}
