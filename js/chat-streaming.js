"use strict";

async function tryStream(message, level, history, signal, typing, provider = getSelectedProvider()) {
  const access = await sirenaGenerationAccess(signal);
  signal.throwIfAborted();
  const observe = beginSirenaInferenceObservation(provider, signal);
  let bubbleEl = null;
  let full = "";
  let streamError = null;
  let streamErrorCategory = "unverified";
  let meta = null;
  let streamComplete = false;
  let frame = null;
  let finalized = false;

  const content = document.querySelector(".content");
  const isChatVisible = () => $("chatView").classList.contains("active");
  const followsLatest = () => !content || content.scrollHeight - content.scrollTop - content.clientHeight < 140;
  const paint = () => {
    frame = null;
    if (!bubbleEl || finalized || !bubbleEl.isConnected) return;
    const follow = followsLatest();
    bubbleEl.textContent = normalizeDisplayText(full);
    if (follow && content && isChatVisible()) content.scrollTop = content.scrollHeight;
  };
  const schedulePaint = () => {
    // Coalesce streamed chunks into at most one layout/scroll operation per
    // browser frame. Finalization always flushes, even in a background tab.
    if (frame === null) frame = requestAnimationFrame(paint);
  };
  const finalize = (incomplete = false) => {
    if (finalized) return;
    finalized = true;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    const follow = followsLatest();
    if (bubbleEl) {
      bubbleEl.closest(".message")?.remove();
      bubbleEl = null;
    }
    if (full.trim() && (!signal.aborted || (stoppedByUser && currentController?.signal === signal))) {
      addMessage("assistant", full, true, meta ? { ...meta, thinking: meta.thinking || level, ...(incomplete ? { incomplete: true } : {}) } : incomplete ? { incomplete: true } : null, [], null, { scroll: follow });
    }
  };

  let response;
  try {
    response = await fetch(API_BASE + "/chat-stream", {
      method: "POST",
      ...access,
      body: JSON.stringify({ message, thinking_level: level, provider, history }),
      signal
    });
  } catch (error) {
    if (signal.aborted || error.name === "AbortError") throw error;
    console.warn("SIRENA stream unavailable; retrying with /chat:", error);
    return { handled: false };
  }

  // Retry only an unavailable stream/network path. Repeating validation,
  // access and rate-limit errors would waste a second provider request.
  if (!response.ok) {
    if ([404, 405, 501, 502, 503, 504].includes(response.status)) {
      try { await response.body?.cancel(); } catch (_) {}
      return { handled: false };
    }
    const data = await response.json().catch(() => ({}));
    signal.throwIfAborted();
    const privateDenial = sirenaPrivateModeDenial(data);
    if (!privateDenial) finishSirenaInferenceObservation(observe, sirenaInferenceFailureCategory(provider, data, response.status));
    throw Object.assign(new Error(data.error || data.message || "Ошибка сервера: " + response.status), privateDenial ? {code:data.code} : {});
  }
  if (!response.body) return { handled: false };

  signal.throwIfAborted();
  const reader = response.body.getReader();
  const cancelReading = () => {
    finalize(!streamComplete);
    reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancelReading, { once: true });
  const decoder = new TextDecoder();
  let buf = "";
  const onLine = line => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    let ev;
    try { ev = JSON.parse(trimmed.slice(5).trim()); } catch (_) { return; }
    if (!ev || typeof ev !== "object") return;
    if (ev.meta && ev.meta.provider) meta = ev.meta;
    if (ev.done === true) streamComplete = true;
    if (typeof ev.t === "string" && ev.t) {
      if (!bubbleEl) {
        typing?.remove();
        addMessage("assistant", "", false);
        bubbleEl = $("chat").lastElementChild.querySelector(".bubble");
      }
      full += ev.t;
      schedulePaint();
    }
    if (ev.error) {
      streamError = String(ev.error);
      streamErrorCategory = sirenaInferenceFailureCategory(provider, ev);
    }
  };
  const consume = () => {
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      onLine(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      consume();
    }
    buf += decoder.decode();
    consume();
    if (buf.trim()) onLine(buf);

    if (streamError) {
      finalize(true);
      throw new Error(streamError);
    }
    // The Worker sends metadata, content and an explicit completion event.
    // Preserve partial content, but never describe a broken stream as success
    // or spend another provider request after a provider already answered.
    if ((meta || full.trim()) && !streamComplete) throw new Error("Соединение прервалось до завершения ответа.");
    if (!full.trim()) {
      if (meta || streamComplete) throw new Error("Модель вернула пустой ответ. Повтори запрос.");
      finalize();
      return { handled: false };
    }
    finalize();
    finishSirenaInferenceObservation(observe, streamComplete ? sirenaInferenceResponseCategory(provider, meta, full) : "unverified");
    return { handled: true };
  } catch (error) {
    try { await reader.cancel(); } catch (_) {}
    if (signal.aborted || error.name === "AbortError" || streamError) {
      finalize(!streamComplete);
      if (streamError && !signal.aborted) finishSirenaInferenceObservation(observe, streamErrorCategory);
      throw error;
    }
    if (!full.trim() && !meta && !streamComplete) {
      console.warn("SIRENA stream failed before first token; retrying with /chat:", error);
      finalize(true);
      return { handled: false };
    }
    finalize(!streamComplete);
    finishSirenaInferenceObservation(observe, error?.name === "TypeError" ? "network" : "unverified");
    throw error;
  } finally {
    signal.removeEventListener("abort", cancelReading);
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    try { reader.releaseLock(); } catch (_) {}
  }
}
