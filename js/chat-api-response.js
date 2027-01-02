"use strict";

/**
 * Отображает успешный ответ основного API или сообщение об ошибке провайдера.
 */
function renderSirenaChatApiResponse(data, typing, requestOptions = sirenaChatRequestOptions()) {
  typing?.remove();

  if (data.success && typeof data.reply === "string" && data.reply.trim()) {
    addMessage("assistant", data.reply, true, data.provider ? {
      provider: data.provider,
      provider_label: data.provider_label || data.label,
      model: data.model,
      coordinator: data.coordinator,
      fallback_from: data.fallback_from,
      ...(data.incomplete===true?{incomplete:true}:{}),
      thinking: requestOptions.thinkingLevel,
      mode: requestOptions.multiAiMode ? "multi-ai" : "single",
      agents: data.agents,
      rounds: data.rounds || [],
      optimizer: data.optimizer,
      subagents_count: data.subagents_count || 0,
      tool_calls: data.tool_calls || []
    } : null);
  } else {
    addMessage("assistant", data.error || "Модель вернула пустой ответ. Повтори запрос.", false);
  }
}
