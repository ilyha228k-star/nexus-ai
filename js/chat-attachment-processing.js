"use strict";

/**
 * Подготавливает вложения к отправке в SIRENA.
 * Небольшие файлы кодируются в base64, большие остаются в локальном
 * хранилище и передаются агентам через file_transfer.
 */
async function prepareSirenaChatAttachments(attachments) {
  const attachmentData = [];
  const largeAttachmentRefs = [];

  for (const file of attachments) {
    if (file.size > 8 * 1024 * 1024) {
      const saved = await sirenaLargeFileSave(file);
      largeAttachmentRefs.push(saved);
      await renderSirenaLargeFiles();
    } else {
      attachmentData.push({
        name: file.name,
        size: file.size,
        mime_type: file.type || sirenaMimeForName(file.name),
        data: await fileToBase64(file)
      });
    }
  }

  return { attachmentData, largeAttachmentRefs };
}
