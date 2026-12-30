"use strict";

function createThinking(host = $("chat")) {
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
  host.appendChild(typing);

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
