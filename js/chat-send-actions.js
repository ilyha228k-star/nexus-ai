"use strict";

function editAndRepeatUserMessage(messageIndex, shouldEdit) {
  if (busy) return;
  const chat = chats.find(item => item.id === currentChatId);
  const entry = chat && chat.messages[messageIndex];
  if (!entry || entry.role !== "user") return;

  let nextText = entry.text;
  if (shouldEdit) {
    const edited = window.prompt("Измени своё сообщение:", entry.text);
    if (edited === null) return;
    nextText = edited.trim();
    if (!nextText) return;
  }

  // Удаляем старый запрос и ответы после него, чтобы повтор не дублировал историю.
  chat.messages = chat.messages.slice(0, messageIndex);
  chat.updatedAt = Date.now();
  saveChats();
  openChat(chat.id);

  $("prompt").value = nextText;
  resizePrompt();
  sendMessage();
}

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
    const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  const requestMessage = buildSirenaRequestMessage(message);

  if (!message && !attachments.length) return;

  const { history, typing, controller } =
    beginSirenaChatRequest(prompt, message, attachments);

  try {
    const { attachmentData, largeAttachmentRefs } =
      await prepareSirenaChatAttachments(attachments);
    requestMessage = addSirenaLargeFilesContext(requestMessage, largeAttachmentRefs);

    const routeHandled = await trySirenaChatSpecialRoutes({
      requestMessage,
      attachments,
      attachmentData,
      largeAttachmentRefs,
      history,
      signal: controller.signal,
      typing
    });
    if (routeHandled) return;
    const data = await requestSirenaChatApi({
      requestMessage,
      attachmentData,
      history,
      signal: controller.signal
    });

    renderSirenaChatApiResponse(data, typing);

  } catch (error) {
      if (handleSirenaChatRequestError(error, typing)) return;

  } finally {
    // A previous request can finish after newChat() has already started a newer one.
    // Only the request that still owns currentController may reset shared UI state.
    if (currentController === controller) {
      currentController = null;
      busy = false;
      setSendButtonMode(false);
      prompt.focus();
    }
  }
}
