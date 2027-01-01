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

// Keep preflight side-effect free so an invalid edit cannot delete history.
function validateSirenaChatDraft(message, attachments, requestOptions) {
  const workspaceError=validateSirenaWorkspaceSnapshots(attachments,requestOptions);
  if(workspaceError)return {error:workspaceError};
  const plan = planSirenaChatAttachments(attachments);
  const localPlan = plan.filter(item => !item.inline);
  const referenceSpace = addSirenaLargeFilesContext("", localPlan.map(({ file, mime }) => ({
    id: "x".repeat(36), name: file.name, size: file.size, mime_type: mime
  }))).length;
  const available = SIRENA_CHAT_MESSAGE_LIMIT - referenceSpace - sirenaWorkspaceSnapshotContext(attachments).length;
  if (message.length > available) {
    return { error: "Введите не более " + available + " символов для этого запроса. Большой текст можно прикрепить отдельным файлом." };
  }
  const visuals = plan.filter(item => item.inline && SIRENA_INLINE_VISUAL_TYPES.has(item.mime));
  if (visuals.some(item => item.mime === "application/pdf")) {
    return { error: "Qwen пока не читает PDF напрямую. Извлеки текст или приложи изображения нужных страниц." };
  }
  if (visuals.length > 3) {
    return { error: "Qwen поддерживает до трёх изображений за один запрос. Убери лишние вложения." };
  }
  if (sirenaExperimentalProvider(requestOptions.provider) && visuals.length) {
    return { error: "Экспериментальная модель пока поддерживает только текстовые запросы. Для изображений выбери Auto." };
  }
  if (sirenaExperimentalProvider(requestOptions.provider) &&
      (requestOptions.multiAiMode || localPlan.length || plan.some(item => item.media))) {
    return { error: "Экспериментальная модель пока недоступна для Multi-AI и клиентских инструментов. Выбери Auto." };
  }
  return { plan };
}

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
  const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  if (!message && !attachments.length) return;
  prompt.setCustomValidity("");

  const requestOptions = sirenaChatRequestOptions();
  const preflight = validateSirenaChatDraft(message, attachments, requestOptions);
  if (preflight.error) {
    prompt.setCustomValidity(preflight.error);
    prompt.reportValidity();
    prompt.focus();
    return;
  }
  const { plan } = preflight;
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
    const rawWithFiles = addSirenaLargeFilesContext(message, largeAttachmentRefs) + sirenaWorkspaceSnapshotContext(attachments);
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
