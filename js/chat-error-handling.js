"use strict";

function handleSirenaChatRequestError(error, typing) {
  typing?.remove();
  if (error.name === "AbortError" && stoppedByUser) {
    addMessage("assistant", "Генерация остановлена.", false);
  } else if (error.name === "AbortError") {
    addMessage("assistant", "Превышено время ожидания ответа. Попробуй ещё раз.", false);
  } else {
    addMessage("assistant", "Ошибка: " + (error.message || "неизвестная ошибка"), false);
  }
}
