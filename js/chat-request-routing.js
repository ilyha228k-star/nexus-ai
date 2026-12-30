"use strict";

/**
 * Выполняет специальные маршруты запроса до обычного POST /chat:
 * Multi-AI (и большие локальные файлы) либо потоковую генерацию.
 * Возвращает true, если запрос уже обработан и обычный маршрут не нужен.
 */
async function trySirenaChatSpecialRoutes({
  requestMessage,
  attachments,
  attachmentData,
  largeAttachmentRefs,
  history,
  signal,
  typing,
  animationsOutput,
  videoJob
}) {
  if (animationsOutput || multiAiMode || largeAttachmentRefs.length) {
    await tryMultiAiLive({
      message: requestMessage,
      thinking_level: $("thinkingLevel").value,
      provider: getSelectedProvider(),
      history,
      attachments: attachmentData,
      multi_ai_mode: true,
      multi_ai_optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
      multi_ai_subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true
    }, signal, typing, animationsOutput, videoJob);

    return true;
  }

  if (!attachments.length && !multiAiMode) {
    const streamResult = await tryStream(
      requestMessage,
      $("thinkingLevel").value,
      history,
      signal,
      typing
    );

    return streamResult.handled;
  }

  return false;
}
