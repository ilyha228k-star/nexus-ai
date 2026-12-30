"use strict";

async function tryStream(message, level, history, signal, typing) {
  let bubbleEl = null;
  let full = "";
  let streamError = null;
  let meta = null;
  const scrollDown = () => {
    const content = document.querySelector(".content");
    if (content && $("chatView").classList.contains("active")) content.scrollTop = content.scrollHeight;
  };
  let finalized = false;
  const finalize = () => {
    if (finalized) return;
    finalized = true;
    if (bubbleEl) {
      const el = bubbleEl.closest(".message");
      if (el) el.remove();
      bubbleEl = null;
    }
    if (full && (!signal.aborted || (stoppedByUser && currentController?.signal === signal))) {
      addMessage("assistant", full, true, meta);
    }
  };

  let response;
  try {
    response = await fetch(API_BASE + "/chat-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, thinking_level: level, provider: getSelectedProvider(), history }),
      signal
    });
  } catch (error) {
    if (signal.aborted || error.name === "AbortError") throw error;
    console.warn("SIRENA stream unavailable; retrying with /chat:", error);
    return { handled: false };
  }

  // Ошибка до первого токена не должна ломать весь ответ: повторяем запрос через обычный endpoint.
  if (response.status === 404 || response.status === 405 || !response.ok || !response.body) {
    if (!response.ok && response.status !== 404 && response.status !== 405) {
      const data = await response.json().catch(() => ({}));
      console.warn("SIRENA stream rejected; retrying with /chat:", data.error || response.status);
    }
    return { handled: false };
  }

  signal.throwIfAborted();
  signal.addEventListener("abort", finalize, { once: true });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const onLine = line => {
    line = line.trim();
    if (!line.startsWith("data:")) return;
    let ev;
    try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
    if (ev.meta && ev.meta.provider) {
      meta = ev.meta;
    } else if (typeof ev.t === "string" && ev.t) {
      if (!bubbleEl) {
        typing.remove();
        addMessage("assistant", "", false);
        bubbleEl = $("chat").lastElementChild.querySelector(".bubble");
      }
      full += ev.t;
      bubbleEl.textContent = normalizeDisplayText(full);
      scrollDown();
    } else if (ev.error) {
      streamError = String(ev.error);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        onLine(line);
      }
    }
    buf += decoder.decode();
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      onLine(line);
    }
    if (buf.trim()) onLine(buf);
  } catch (error) {
    try { await reader.cancel(); } catch (_) {}
    if (signal.aborted || error.name === "AbortError") {
      finalize();
      throw error;
    }
    if (!full) {
      console.warn("SIRENA stream failed before first token; retrying with /chat:", error);
      return { handled: false };
    }
    finalize();
    throw error;
  }

  if (streamError && !full) {
    throw new Error(streamError);
  }
  finalize();
  if (streamError) throw new Error(streamError);
  if (!full) return { handled: false };
  return { handled: true };
}
