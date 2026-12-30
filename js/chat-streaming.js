"use strict";

async function tryStream(message, level, history, signal, typing, provider = getSelectedProvider()) {
  let bubbleEl = null;
  let full = "";
  let streamError = null;
  let meta = null;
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
  const finalize = () => {
    if (finalized) return;
    finalized = true;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    const follow = followsLatest();
    if (bubbleEl) {
      bubbleEl.closest(".message")?.remove();
      bubbleEl = null;
    }
    if (full && (!signal.aborted || (stoppedByUser && currentController?.signal === signal))) {
      addMessage("assistant", full, true, meta ? { ...meta, thinking: meta.thinking || level } : null, [], null, { scroll: follow });
    }
  };

  let response;
  try {
    response = await fetch(API_BASE + "/chat-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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
    throw new Error(data.error || data.message || "Ошибка сервера: " + response.status);
  }
  if (!response.body) return { handled: false };

  signal.throwIfAborted();
  const reader = response.body.getReader();
  const cancelReading = () => {
    finalize();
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
    if (typeof ev.t === "string" && ev.t) {
      if (!bubbleEl) {
        typing?.remove();
        addMessage("assistant", "", false);
        bubbleEl = $("chat").lastElementChild.querySelector(".bubble");
      }
      full += ev.t;
      schedulePaint();
    }
    if (ev.error) streamError = String(ev.error);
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
      finalize();
      throw new Error(streamError);
    }
    finalize();
    if (!full) return { handled: false };
    return { handled: true };
  } catch (error) {
    try { await reader.cancel(); } catch (_) {}
    if (signal.aborted || error.name === "AbortError" || streamError) {
      finalize();
      throw error;
    }
    if (!full) {
      console.warn("SIRENA stream failed before first token; retrying with /chat:", error);
      return { handled: false };
    }
    finalize();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancelReading);
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    try { reader.releaseLock(); } catch (_) {}
  }
}
