"use strict";

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
  const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  let requestMessage = buildSirenaRequestMessage(message);

  if (!message && !attachments.length) return;

  const controller = new AbortController();
  let typing;
  try {
    const request = beginSirenaChatRequest(prompt, message, attachments, controller);
    const { history } = request;
    typing = request.typing;
    controller.signal.addEventListener("abort", () => typing.remove(), { once: true });
    const { attachmentData, largeAttachmentRefs } =
      await prepareSirenaChatAttachments(attachments);
    controller.signal.throwIfAborted();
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
    controller.signal.throwIfAborted();
    if (routeHandled) {
      if (!window.__sirenaAnimationsSession && typeof captureSirenaAutomaticMemory === "function" && message) captureSirenaAutomaticMemory(message);
      return;
    }
    const data = await requestSirenaChatApi({
      requestMessage,
      attachmentData,
      history,
      signal: controller.signal
    });

    controller.signal.throwIfAborted();
    if (typeof captureSirenaAutomaticMemory === 'function' && message) captureSirenaAutomaticMemory(message);
    renderSirenaChatApiResponse(data, typing);

  } catch (error) {
    if (controller === currentController) handleSirenaChatRequestError(error, typing);

  } finally {
    finishSirenaChatRequest(controller, prompt);
  }
}
