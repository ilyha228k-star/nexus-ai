"use strict";

/** Explicit Multi-AI, browser-local files, and media requiring client tools
 * use the existing team bridge. Normal image/PDF/text stays on /chat. */
async function trySirenaChatSpecialRoutes({
  requestMessage,
  attachments,
  attachmentData,
  largeAttachmentRefs,
  history,
  signal,
  typing,
  animationsOutput,
  videoJob,
  requiresMultiAi = false,
  requestOptions = sirenaChatRequestOptions()
}) {
  const needsTeam = animationsOutput || requestOptions.multiAiMode || requiresMultiAi || largeAttachmentRefs.length ||
    attachmentData.some(file => SIRENA_INLINE_MEDIA_TYPES.has(file.mime_type));
  if (needsTeam) {
    if(sirenaExperimentalProvider(requestOptions.provider))throw Error("Экспериментальная модель пока недоступна для Multi-AI и клиентских инструментов. Выбери Auto.");
    await tryMultiAiLive({
      message: requestMessage,
      thinking_level: requestOptions.thinkingLevel,
      provider: requestOptions.provider,
      history,
      attachments: attachmentData,
      multi_ai_mode: true,
      multi_ai_optimize: requestOptions.optimize,
      multi_ai_subagents: requestOptions.subagents
    }, signal, typing, animationsOutput, videoJob);
    return true;
  }

  if (!attachments.length && !requestOptions.multiAiMode) {
    const streamResult = await tryStream(requestMessage, requestOptions.thinkingLevel, history, signal, typing, requestOptions.provider);
    return streamResult.handled;
  }
  return false;
}
