"use strict";

/** Send one JSON request, with the provider/settings snapshotted at Send. */
async function requestSirenaChatApi({ requestMessage, attachmentData, history, signal, requestOptions = sirenaChatRequestOptions(), videoPlan = false, videoSceneCount = 1, videoPlanRetry = false, videoReview = false, compactVideoPlan = false, videoPlanSpeech = false }) {
  const access = typeof sirenaGenerationAccess === "function" ? await sirenaGenerationAccess(signal) : {headers:{"Content-Type":"application/json"}};
  signal?.throwIfAborted();
  const observe = signal && typeof beginSirenaInferenceObservation === "function" && !videoPlan && !requestOptions.videoPlan && !videoReview && !requestOptions.multiAiMode
    ? beginSirenaInferenceObservation(requestOptions.provider, signal) : null;
  let response;
  try {
    response = await fetch(API_BASE + "/chat", {
      method: "POST",
      ...access,
      body: JSON.stringify({
        message: requestMessage,
        thinking_level: requestOptions.thinkingLevel,
        provider: requestOptions.provider,
        history,
        attachments: attachmentData,
        multi_ai_optimize: requestOptions.optimize,
        multi_ai_subagents: requestOptions.subagents,
        ...(videoReview?{video_review:true}:{}),
        ...(videoPlan || requestOptions.videoPlan ? { video_plan: true, video_scene_count: videoSceneCount, video_plan_retry: videoPlanRetry === true, ...(compactVideoPlan === true ? {video_plan_compact:true} : {}), ...(videoPlanSpeech === true ? {video_plan_speech:true} : {}) } : {})
      }),
      signal
    });
  } catch (error) {
    if (observe) finishSirenaInferenceObservation(observe, error?.name === "TypeError" ? "network" : "unverified");
    throw error;
  }

  const data = await response.json().catch(() => null);
  if (signal?.aborted) signal.throwIfAborted();
  if (!response.ok) {
    const privateDenial = typeof sirenaPrivateModeDenial === "function" && sirenaPrivateModeDenial(data);
    if (observe && !privateDenial) finishSirenaInferenceObservation(observe, sirenaInferenceFailureCategory(requestOptions.provider, data, response.status));
    // Gateway errors (502) may originate from a provider's account, quota or model
    // verification, not SIRENA authentication. Preserve the HTTP status separately,
    // and let reserve logic recognize permanent provider errors rather than retry them.
    const upstreamStatus = response.status === 502 && Number.isInteger(data?.upstream_status) &&
      data.upstream_status >= 400 && data.upstream_status <= 599 ? data.upstream_status : undefined;
    const blocked = response.status === 502 && data?.provider_blocked === true;
    const retryAfterSeconds = Number.isInteger(data?.retry_after_seconds) &&
      data.retry_after_seconds >= 0 && data.retry_after_seconds <= 86400 ? data.retry_after_seconds : undefined;
    throw Object.assign(new Error(data?.error || data?.message || "Ошибка сервера: " + response.status), {
      status: blocked ? 422 : (upstreamStatus || response.status),
      httpStatus: response.status,
      ...(privateDenial ? {code:data.code} : {}),
      ...(upstreamStatus ? { upstreamStatus } : {}),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {})
    });
  }
  if (observe) finishSirenaInferenceObservation(observe, data?.success === true
    ? sirenaInferenceResponseCategory(requestOptions.provider, data, data.reply) : "unverified");
  if (!data || typeof data !== "object") throw new Error("Сервер вернул некорректный ответ.");
  return data;
}
