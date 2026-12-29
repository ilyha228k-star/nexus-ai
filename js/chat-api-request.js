"use strict";

/**
 * Отправляет запрос в основной SIRENA API и нормализует ошибки HTTP/JSON.
 */
async function requestSirenaChatApi({ requestMessage, attachmentData, history, signal }) {
  const response = await fetch(API_BASE + "/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: requestMessage,
      thinking_level: $("thinkingLevel").value,
      provider: getSelectedProvider(),
      history,
      attachments: attachmentData,
      multi_ai_optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
      multi_ai_subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true
    }),
    signal
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || "Server error: " + response.status);
  }

  return data;
}
