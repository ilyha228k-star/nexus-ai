"use strict";

function editAndRepeatUserMessage(messageIndex, shouldEdit) {
  if (busy) return;
  const chat = chats.find(item => item.id === currentChatId);
  const entry = chat && chat.messages[messageIndex];
  if (!entry || entry.role !== "user") return;

  const previousFiles = sirenaChatFilesForEntry(entry);
  // Never silently repeat a request with missing original attachments.
  if (previousFiles.some(file => !(file instanceof Blob))) return;
  let nextText = entry.text;
  if (shouldEdit) {
    const edited = window.prompt("Измени своё сообщение:", entry.text);
    if (edited === null) return;
    nextText = edited.trim();
    if (!nextText) return;
  }

  const { error } = validateSirenaChatDraft(nextText, previousFiles, sirenaChatRequestOptions());
  if (error) {
    alert(error);
    return;
  }

  // An invalid edit must leave the old answer and conversation untouched.
  // Удаляем старый запрос и ответы после него, чтобы повтор не дублировал историю.
  for (const item of chat.messages.slice(messageIndex)) {
    if (item.attachmentKey) sirenaChatSessionFiles.delete(item.attachmentKey);
  }
  chat.messages = chat.messages.slice(0, messageIndex);
  chat.updatedAt = Date.now();
  saveChats();
  openChat(chat.id);

  selectedAttachments.splice(0, selectedAttachments.length, ...previousFiles);
  renderAttachments();
  $("prompt").value = nextText;
  resizePrompt();
  sendMessage();
}

