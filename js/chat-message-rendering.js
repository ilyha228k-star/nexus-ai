"use strict";

function addMessage(role, text, save = true, meta = null, attachments = [], messageIndex = null) {
  // Animations sends a detailed internal production brief through the normal chat
  // request pipeline. Keep that brief private: show and persist only the user's idea.
  if (role === "user" && typeof text === "string" && text.startsWith("[SIRENA ANIMATIONS — CONTENT FLOW]")) {
    const idea = text.match(/^ИДЕЯ ПОЛЬЗОВАТЕЛЯ \(СОХРАНИ СМЫСЛ И ДЕТАЛИ\):\s*([\s\S]*?)(?=\nВИЗУАЛЬНЫЙ СТИЛЬ:)/m);
    if (idea && idea[1].trim()) text = idea[1].trim();
    else text = "Создание видео";
  }
  text = normalizeDisplayText(text);
  const message = document.createElement("div");
  message.className = "message " + role;

  const avatar = document.createElement("button");
  avatar.type = "button";
  avatar.className = "avatar";
  avatar.setAttribute("aria-label", "Как SIRENA подготовила ответ");
  avatar.title = role === "assistant" ? "Нажми, чтобы посмотреть, как был подготовлен ответ" : "";
  if (role === "user") {
    avatar.textContent = "U";
  } else {
    avatar.innerHTML = `<svg class="sirena-mark" viewBox="0 0 64 64" role="img" aria-label="SIRENA"><path fill="currentColor" d="M48.7 10.5C41.8 4.8 29.4 3.8 19.7 8.3 9.2 13.1 5.1 22.5 10.1 30.3c3.9 6.1 13.2 8.1 23 11 8.4 2.5 11.4 6.7 7.1 11.1-4.8 4.8-14.2 4.9-21.2.8-2.3-1.4-4.1-3.3-5.3-5.3L5.8 55.1c5.5 7.8 16.7 11.2 27.8 8.1 12-3.4 19.5-12.4 15.9-21.2-2.8-6.8-12.1-9.8-22.3-12.7-7.3-2.1-9.6-5.4-5-9.1 5.1-4.1 14.2-3.7 20.1.6z" transform="translate(2 -2) scale(.94)"/></svg>`;
  }

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  renderSirenaMarkdown(bubble, String(text));

  renderSirenaArtifacts(bubble, role, text);

  renderSirenaMessageAttachments(bubble, attachments);
  renderSirenaResponseMetadata(avatar, bubble, role, meta);
  renderSirenaMessageActions(bubble, role, text, attachments, messageIndex);

  message.append(avatar, bubble);
  $("chat").appendChild(message);

  if (save) {
    if (!currentChatId) {
      currentChatId = Date.now().toString();
      chats.push({
        id: currentChatId,
        multiAi: multiAiMode,
        title: "Новый чат",
        messages: [],
        updatedAt: Date.now()
      });
    }

    const chat = chats.find(c => c.id === currentChatId);

    if (chat) {
      const entry = { role, text: String(text) };
      if (role === "assistant" && meta && meta.provider) {
        entry.provider = meta.provider;
        if (meta.model) entry.model = meta.model;
        if (meta.fallback_from) entry.fallback_from = meta.fallback_from;
        if (Array.isArray(meta.agents)) {
  entry.agents = meta.agents;
  }
      }
      chat.messages.push(entry);

      if (role === "user" && chat.messages.filter(m => m.role === "user").length === 1) {
        chat.title = makeChatTitle(text);
        if ($("chatView").classList.contains("active")) $("pageName").textContent = chat.title;
      }

      chat.updatedAt = Date.now();
      saveChats();
      renderHistory();
    }
  }

  const content = document.querySelector(".content");
  if ($("chatView").classList.contains("active")) content.scrollTop = content.scrollHeight;
}
