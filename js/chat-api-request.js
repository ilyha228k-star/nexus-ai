"use strict";

/** Send one JSON request, with the provider/settings snapshotted at Send. */
async function requestSirenaChatApi({ requestMessage, attachmentData, history, signal, requestOptions = sirenaChatRequestOptions() }) {
  const response = await fetch(API_BASE + "/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: requestMessage,
      thinking_level: requestOptions.thinkingLevel,
      provider: requestOptions.provider,
      history,
      attachments: attachmentData,
      multi_ai_optimize: requestOptions.optimize,
      multi_ai_subagents: requestOptions.subagents
    }),
    signal
  });

  const data = await response.json().catch(() => null);
  if (signal?.aborted) signal.throwIfAborted();
  if (!response.ok) throw new Error(data?.error || data?.message || "Ошибка сервера: " + response.status);
  if (!data || typeof data !== "object") throw new Error("Сервер вернул некорректный ответ.");
  return data;
}
