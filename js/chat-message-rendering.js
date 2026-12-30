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
    avatar.innerHTML = `<svg class="sirena-mark" viewBox="0 0 64 64" role="img" aria-label="SIRENA">
  <defs>
    <linearGradient id="sirenaMarkGradient3" x1="12" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#f4eaff"/>
      <stop offset=".48" stop-color="#c6a7f7"/>
      <stop offset="1" stop-color="#8b6bc4"/>
    </linearGradient>
  </defs>
  <circle class="mark-orbit" cx="32" cy="32" r="23"/>
  <path class="mark-orbit mark-orbit-inner" d="M10 32c0-12.15 9.85-22 22-22s22 9.85 22 22-9.85 22-22 22S10 44.15 10 32Z" transform="rotate(58 32 32)"/>
  <path class="mark-star" style="fill:url(#sirenaMarkGradient3)" d="M32 13.5 38.1 25.9 50.5 32 38.1 38.1 32 50.5 25.9 38.1 13.5 32 25.9 25.9Z"/>
  <circle class="mark-core" cx="32" cy="32" r="5.2"/>
  <circle class="mark-satellite" cx="50.5" cy="13.5" r="3.2"/>
</svg>`;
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
