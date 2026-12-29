"use strict";

/**
 * Добавляет агентам инструкции и ссылки на большие файлы из локального хранилища.
 */
function addSirenaLargeFilesContext(requestMessage, largeAttachmentRefs) {
  if (!largeAttachmentRefs.length) return requestMessage;

  return requestMessage +
    "\n\n[БОЛЬШИЕ ЛОКАЛЬНЫЕ ФАЙЛЫ SIRENA — они сохранены в IndexedDB текущего браузера и не отправлены AI-провайдеру как base64. Используй инструмент file_transfer: list/info; для текстовых файлов read_text с offset/limit; для бинарных файлов read_chunk. Файлы общие для всех агентов этой Multi-AI-сессии.]\n" +
    largeAttachmentRefs.map(file =>
      "- id: " + file.id + " | имя: " + file.name +
      " | размер: " + file.size + " байт | MIME: " + file.mime_type
    ).join("\n");
}
