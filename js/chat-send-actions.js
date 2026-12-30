"use strict";

function sirenaChatRequestOptions() {
  return {
    provider: getSelectedProvider(),
    thinkingLevel: $("thinkingLevel").value,
    optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
    subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true,
    multiAiMode: Boolean(multiAiMode)
  };
}

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
  const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  if (!message && !attachments.length) return;
  prompt.setCustomValidity("");

  // Preflight before clearing the draft or uploading anything. Required local
  // file references receive priority over optional context.
  const plan = planSirenaChatAttachments(attachments);
  const localPlan = plan.filter(item => !item.inline);
  const referenceSpace = addSirenaLargeFilesContext("", localPlan.map(({ file, mime }) => ({
    id: "x".repeat(36), name: file.name, size: file.size, mime_type: mime
  }))).length;
  const available = SIRENA_CHAT_MESSAGE_LIMIT - referenceSpace;
  if (message.length > available) {
    prompt.setCustomValidity("Введите не более " + available + " символов для этого запроса. Большой текст можно прикрепить отдельным файлом.");
    prompt.reportValidity();
    prompt.focus();
    return;
  }

  const requestOptions = sirenaChatRequestOptions();
  const controller = new AbortController();
  let typing;
  try {
    const request = beginSirenaChatRequest(prompt, message, attachments, controller);
    const { history, userEntry } = request;
    typing = request.typing;
    controller.signal.addEventListener("abort", () => typing.remove(), { once: true });
    const { attachmentData, largeAttachmentRefs, requiresMultiAi } =
      await prepareSirenaChatAttachments(attachments, controller.signal);
    controller.signal.throwIfAborted();
    if (userEntry?.attachments && largeAttachmentRefs.length) {
      let localIndex = 0;
      plan.forEach((item, index) => {
        if (!item.inline) userEntry.attachments[index].localId = largeAttachmentRefs[localIndex++]?.id;
      });
      saveChats();
    }
    const rawWithFiles = addSirenaLargeFilesContext(message, largeAttachmentRefs);
    const requestMessage = buildSirenaRequestMessage(rawWithFiles, { memoryQuery: message });

    const routeHandled = await trySirenaChatSpecialRoutes({
      requestMessage,
      attachments,
      attachmentData,
      largeAttachmentRefs,
      history,
      requiresMultiAi,
      requestOptions,
      signal: controller.signal,
      typing
    });
    controller.signal.throwIfAborted();
    if (routeHandled) {
      if (typeof captureSirenaAutomaticMemory === "function" && message) captureSirenaAutomaticMemory(message);
      return;
    }

    const data = await requestSirenaChatApi({
      requestMessage,
      attachmentData,
      history,
      requestOptions,
      signal: controller.signal
    });

    controller.signal.throwIfAborted();
    if (data && data.success && typeof data.reply === "string" && data.reply.trim() && typeof captureSirenaAutomaticMemory === "function" && message) captureSirenaAutomaticMemory(message);
    renderSirenaChatApiResponse(data, typing, requestOptions);

  } catch (error) {
    if (controller === currentController) handleSirenaChatRequestError(error, typing);
  } finally {
    finishSirenaChatRequest(controller, prompt);
  }
}
