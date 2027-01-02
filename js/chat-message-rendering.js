"use strict";

function addMessage(role, text, save = true, meta = null, attachments = [], messageIndex = null, renderOptions = {}) {
  // Animations sends a detailed internal production brief through the normal chat
  // request pipeline. Keep that brief private: show and persist only the user's idea.
  if (role === "user" && typeof text === "string" && text.startsWith("[SIRENA ANIMATIONS — CONTENT FLOW]")) {
    const idea = text.match(/^ИДЕЯ ПОЛЬЗОВАТЕЛЯ \(СОХРАНИ СМЫСЛ И ДЕТАЛИ\):\s*([\s\S]*?)(?=\nВИЗУАЛЬНЫЙ СТИЛЬ:)/m);
    if (idea && idea[1].trim()) text = idea[1].trim();
    else text = "Создание видео";
  }
  // User code, paths and literal escape sequences must survive editing/history.
  text = role === "user" ? String(text ?? "") : normalizeDisplayText(text);
  const scrollContent = document.querySelector(".content");
  const nearBottom = !scrollContent || scrollContent.scrollHeight - scrollContent.scrollTop - scrollContent.clientHeight < 140;
  let chat = null, entry = null;
  if (save) {
    if (!currentChatId || !chats.some(item => item.id === currentChatId)) {
      currentChatId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString() + "-" + Math.random().toString(36).slice(2);
      chats.push({ id: currentChatId, multiAi: multiAiMode, title: "Новый чат", messages: [], updatedAt: Date.now() });
    }
    chat = chats.find(item => item.id === currentChatId);
    messageIndex = chat.messages.length;
    entry = { role, text };
    if (role === "user" && attachments.length) {
      entry.attachmentKey = crypto.randomUUID ? crypto.randomUUID() : currentChatId + "-" + messageIndex + "-" + Date.now();
      entry.attachments = attachments.map(file => ({ name: String(file.name || "Файл"), size: Number(file.size || 0), type: String(file.type || file.mime_type || "") }));
      rememberSirenaChatFiles(entry, attachments);
    }
  }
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

  // A truncated answer is readable/copyable, but its incomplete project must
  // never get an executable preview or an import/download-as-project card.
  if(meta?.incomplete!==true)renderSirenaArtifacts(bubble, role, text);

  renderSirenaMessageAttachments(bubble, attachments);
  renderSirenaResponseMetadata(avatar, bubble, role, meta);
  renderSirenaMessageActions(bubble, role, text, attachments, messageIndex);

  message.append(avatar, bubble);
  $("chat").appendChild(message);

  if (chat && entry) {
    if (role === "assistant" && meta?.incomplete === true) entry.incomplete = true;
    if (role === "assistant" && meta && meta.provider) {
      // Persist useful model metadata but never transient reasoning traces or
      // unbounded tool results. Preserve the existing display fields.
      for (const key of ["provider", "provider_label", "label", "model", "incomplete", "coordinator", "fallback_from", "thinking", "mode", "optimizer", "subagents_count"]) {
        if (meta[key] !== undefined) entry[key] = meta[key];
      }
      const smallText = (value, max) => String(value ?? "").slice(0, max);
      if (Array.isArray(meta.agents)) entry.agents = meta.agents.slice(0, 24).filter(Boolean).map(agent => ({
        id: smallText(agent.id, 80), role: smallText(agent.role, 120),
        ...(sirenaTeamIdentity(agent.provider)?{provider:sirenaTeamIdentity(agent.provider)}:{}),
        ...(sirenaTeamIdentity(agent.model)?{model:sirenaTeamIdentity(agent.model)}:{}),
        ...(typeof agent.incomplete==="boolean"?{incomplete:agent.incomplete}:{}),
        text: smallText(agent.text, 3000), error: smallText(agent.error, 300),
        tool_calls: Array.isArray(agent.tool_calls) ? agent.tool_calls.slice(0, 16).filter(Boolean).map(call => ({ name: smallText(call.name, 80) })) : []
      }));
      if (Array.isArray(meta.rounds)) entry.rounds = meta.rounds.slice(0, 20).filter(Boolean).map(round => ({ name: smallText(round.name, 100), ...(["completed","failed","skipped"].includes(round.status)?{status:round.status}:{}) }));
      if (Array.isArray(meta.tool_calls)) entry.tool_calls = meta.tool_calls.slice(0, 32).filter(Boolean).map(call => ({
        name: smallText(call.name, 80), status: smallText(call.status, 30), agent: smallText(call.agent, 80),
        expression: smallText(call.expression, 400), result: smallText(call.result, 400),
        tool_call_id: smallText(call.tool_call_id, 120), duration_ms: Number(call.duration_ms) || 0
      }));
    }
    chat.messages.push(entry);
    if (role === "user" && !chat.messages.slice(0, -1).some(item => item.role === "user")) {
      chat.title = makeChatTitle(text);
      if ($("chatView").classList.contains("active")) $("pageName").textContent = chat.title;
    }
    chat.updatedAt = Date.now();
    saveChats();
    renderHistory();
  }

  if (scrollContent && $("chatView").classList.contains("active") && renderOptions.scroll !== false && (renderOptions.scroll === true || role === "user" || nearBottom)) scrollContent.scrollTop = scrollContent.scrollHeight;
  return entry;
}
