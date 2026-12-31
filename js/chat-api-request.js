"use strict";

/** Send one JSON request, with the provider/settings snapshotted at Send. */
async function requestSirenaChatApi({ requestMessage, attachmentData, history, signal, requestOptions = sirenaChatRequestOptions(), videoPlan = false, videoSceneCount = 1, videoPlanRetry = false, videoReview = false }) {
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
      multi_ai_subagents: requestOptions.subagents,
      ...(videoReview?{video_review:true}:{}),
      ...(videoPlan || requestOptions.videoPlan ? { video_plan: true, video_scene_count: videoSceneCount, video_plan_retry: videoPlanRetry === true } : {})
    }),
    signal
  });

  const data = await response.json().catch(() => null);
  if (signal?.aborted) signal.throwIfAborted();
  if (!response.ok) throw Object.assign(new Error(data?.error || data?.message || "Ошибка сервера: " + response.status), { status: response.status });
  if (!data || typeof data !== "object") throw new Error("Сервер вернул некорректный ответ.");
  return data;
}
