"use strict";

function createThinking() {
  const typing = document.createElement("div");
  typing.className = "typing";

  const text = document.createElement("span");
  text.textContent = "SIRENA AI думает";

  const dots = document.createElement("div");
  dots.className = "thinking-dots";

  for (let i = 0; i < 3; i++) {
    dots.appendChild(document.createElement("span"));
  }

  typing.append(text, dots);
  $("chat").appendChild(typing);

  const content = document.querySelector(".content");
  content.scrollTop = content.scrollHeight;

  return typing;
}

/* =========================
   GEMINI CONNECTION
========================= */
/* Streaming: ответ появляется по частям. Если Worker ещё без /chat-stream — вернёт handled:false и сработает обычный /chat */
function getCurrentChatHistory() {
  const chat = chats.find(item => item.id === currentChatId);
  if (!chat || !Array.isArray(chat.messages)) return [];

  return chat.messages
    .filter(item =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.text === "string" &&
      item.text.trim()
    )
    .slice(-10)
    .map(item => ({
      role: item.role,
      text: item.text.length > 3000
        ? item.text.slice(0, 3000) + " [truncated]"
        : item.text
    }));
}
  async function tryStream(message, level, history, signal, typing) {
  let bubbleEl = null;
  let full = "";
  let streamError = null;
  let meta = null;
  const scrollDown = () => {
    const content = document.querySelector(".content");
    if (content) content.scrollTop = content.scrollHeight;
  };
  const finalize = () => {
    if (bubbleEl) {
      const el = bubbleEl.closest(".message");
      if (el) el.remove();
      bubbleEl = null;
    }
    if (full) addMessage("assistant", full, true, meta);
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
  async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.split(",")[1]);
    };

    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));

    reader.readAsDataURL(file);
  });
  }
