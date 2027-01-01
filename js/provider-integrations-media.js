"use strict";

function createThinking(host = $("chat")) {
  const typing = document.createElement("div");
  typing.className = "typing";

  const text = document.createElement("span");
  text.textContent = "SIRENA AI думает";

  const dots = document.createElement("div");
  dots.className = "thinking-dots";
  for (let i = 0; i < 3; i++) dots.appendChild(document.createElement("span"));

  typing.append(text, dots);
  host.appendChild(typing);
  if (host.closest(".view.active")) {
    const content = document.querySelector(".content");
    if (content) content.scrollTop = content.scrollHeight;
  }
  return typing;
}

/* Mirror the Worker history budget on the client; don't transmit discarded
 * context, full stored metadata, or base64 from old turns. */
const SIRENA_HISTORY_MESSAGE_LIMIT = 10;
const SIRENA_HISTORY_ITEM_LIMIT = 3000;
const SIRENA_HISTORY_TEXT_LIMIT = 12000;

function getCurrentChatHistory() {
  const chat = chats.find(item => item.id === currentChatId);
  if (!chat || !Array.isArray(chat.messages)) return [];

  const history = [];
  let remaining = SIRENA_HISTORY_TEXT_LIMIT;
  for (let index = chat.messages.length - 1; index >= 0 && history.length < SIRENA_HISTORY_MESSAGE_LIMIT && remaining > 0; index--) {
    const item = chat.messages[index];
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.text !== "string" || !item.text.trim()) continue;
    let text = item.text.trim();
    if (item.role === "assistant" && item.incomplete === true) {
      text += "\n[Предыдущий ответ был прерван до завершения.]";
    }
    const labels = Array.isArray(item.attachments) ? item.attachments.slice(0, 5).map(file => String(file?.name || "").replace(/[\r\n]/g, " ").slice(0, 120)).filter(Boolean) : [];
    if (labels.length) text += "\n[Ранее приложенные файлы: " + labels.join(", ") + ". Содержимое повторно не отправляется.]";
    const cap = Math.min(remaining, SIRENA_HISTORY_ITEM_LIMIT);
    if (text.length > cap) {
      const suffix = " [truncated]";
      text = cap > suffix.length ? text.slice(0, cap - suffix.length) + suffix : text.slice(0, cap);
    }
    remaining -= text.length;
    history.push({ role: item.role, text });
  }
  return history.reverse();
}

function fileToBase64(file, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const cleanup = () => {
      signal?.removeEventListener("abort", abort);
      reader.onload = reader.onerror = reader.onabort = null;
    };
    const abort = () => {
      try { reader.abort(); } catch (_) {}
      cleanup();
      reject(signal?.reason || new DOMException("Чтение файла остановлено.", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    reader.onload = () => {
      const result = String(reader.result);
      const splitAt = result.indexOf(",");
      cleanup();
      if (signal?.aborted) return reject(signal.reason);
      if (splitAt < 0) return reject(new Error("Не удалось прочитать файл"));
      resolve(result.slice(splitAt + 1));
    };
    reader.onerror = () => { cleanup(); reject(new Error("Не удалось прочитать файл")); };
    reader.onabort = () => { cleanup(); reject(signal?.reason || new DOMException("Чтение файла остановлено.", "AbortError")); };
    try { reader.readAsDataURL(file); } catch (error) { cleanup(); reject(error); }
  });
}
