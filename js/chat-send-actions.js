"use strict";

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
    const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  let requestMessage = buildSirenaRequestMessage(message);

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
    if (routeHandled) {
      if (typeof captureSirenaAutomaticMemory === "function" && message) captureSirenaAutomaticMemory(message);
      return;
    }
    const data = await requestSirenaChatApi({
      requestMessage,
      attachmentData,
      history,
      signal: controller.signal
    });

    if (typeof captureSirenaAutomaticMemory === 'function' && message) captureSirenaAutomaticMemory(message);
    renderSirenaChatApiResponse(data, typing);

  } catch (error) {
      if (handleSirenaChatRequestError(error, typing)) return;

  } finally {
    finishSirenaChatRequest(controller, prompt);
  }
}
