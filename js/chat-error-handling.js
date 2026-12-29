"use strict";

/**
 * Обрабатывает отмену запроса и выводит понятное сообщение об ошибке.
 * true означает, что ответ намеренно отброшен и дальнейшая обработка не нужна.
 */
function handleSirenaChatRequestError(error, typing) {
  if (error.name === "AbortError" && discardCurrentResponse) {
    discardCurrentResponse = false;
    return true;
  }

  typing.remove();
  console.error("SIRENA API:", error);

  if (error.name === "AbortError" && stoppedByUser) {
    addMessage("assistant", "Генерация остановлена.", false);
  } else if (error.name === "AbortError") {
    addMessage("assistant", "Превышено время ожидания ответа. Попробуй ещё раз.");
  } else {
    addMessage("assistant", "Ошибка: " + (error.message || "неизвестная ошибка"));
  }

  return false;
}
