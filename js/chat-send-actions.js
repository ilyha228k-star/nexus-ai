"use strict";

function editAndRepeatUserMessage(messageIndex, shouldEdit) {
  if (busy) return;
  const chat = chats.find(item => item.id === currentChatId);
  const entry = chat && chat.messages[messageIndex];
  if (!entry || entry.role !== "user") return;

  let nextText = entry.text;
  if (shouldEdit) {
    const edited = window.prompt("Измени своё сообщение:", entry.text);
    if (edited === null) return;
    nextText = edited.trim();
    if (!nextText) return;
  }

  // Удаляем старый запрос и ответы после него, чтобы повтор не дублировал историю.
  chat.messages = chat.messages.slice(0, messageIndex);
  chat.updatedAt = Date.now();
  saveChats();
  openChat(chat.id);

  $("prompt").value = nextText;
  resizePrompt();
  sendMessage();
}

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
    const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  const requestMessage = buildSirenaRequestMessage(message);

  if (!message && !attachments.length) return;

  busy = true;
  stoppedByUser = false;
  setSendButtonMode(true);

  $("hero").style.display = "none";
  $("agents")?.style && ($("agents").style.display = "none");
  $("agentTitle")?.style && ($("agentTitle").style.display = "none");
  $("suggestions").style.display = "none";
const history = getCurrentChatHistory();
  prompt.value = "";
  resizePrompt();

    addMessage(
    "user",
    message || "Вложения: " + attachments.map(file => file.name).join(", "),
    true,
    null,
    attachments
  );

  const typing = createThinking();

  if (attachments.length) {
    selectedAttachments.splice(0, attachments.length);
    renderAttachments();
  }
  const controller = new AbortController();
  currentController = controller

  try {
    const attachmentData = [];
    const largeAttachmentRefs = [];
    for (const file of attachments) {
      if (file.size > 8 * 1024 * 1024) {
        const saved = await sirenaLargeFileSave(file);
        largeAttachmentRefs.push(saved);await renderSirenaLargeFiles();
      } else {
        attachmentData.push({name:file.name,size:file.size,mime_type:file.type||sirenaMimeForName(file.name),data:await fileToBase64(file)});
      }
    }
    if (largeAttachmentRefs.length) {
      requestMessage += "\n\n[БОЛЬШИЕ ЛОКАЛЬНЫЕ ФАЙЛЫ SIRENA — они сохранены в IndexedDB текущего браузера и не отправлены AI-провайдеру как base64. Используй инструмент file_transfer: list/info; для текстовых файлов read_text с offset/limit; для бинарных файлов read_chunk. Файлы общие для всех агентов этой Multi-AI-сессии.]\n" +
        largeAttachmentRefs.map(f => "- id: "+f.id+" | имя: "+f.name+" | размер: "+f.size+" байт | MIME: "+f.mime_type).join("\n");
    }

    if (multiAiMode || largeAttachmentRefs.length) {
      await tryMultiAiLive({
        message: requestMessage,
        thinking_level: $("thinkingLevel").value,
        provider: getSelectedProvider(),
        history,
        attachments: attachmentData,
        multi_ai_mode: true,
        multi_ai_optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
        multi_ai_subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true
      }, controller.signal, typing);
      return;
    }

    if (!attachments.length && !multiAiMode) {
      const streamResult = await tryStream(
        requestMessage,
        $("thinkingLevel").value,
        history,
        controller.signal,
        typing
      );

      if (streamResult.handled) return;
}
    const response = await fetch(API_BASE + "/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
            body: JSON.stringify({
        message: requestMessage,
        thinking_level: $("thinkingLevel").value,
        provider: getSelectedProvider(),
        history: history,
        attachments: attachmentData,
        multi_ai_optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
        multi_ai_subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true
      }),
      
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

if (!response.ok) {
  throw new Error(
    data.error || data.message || "Server error: " + response.status
  );
}

    typing.remove();
        

    if (data.success && data.reply) {
      addMessage("assistant", data.reply, true, data.provider ? {
        provider: data.provider,
        model: data.model,
        coordinator: data.coordinator,
        fallback_from: data.fallback_from,
        thinking: $("thinkingLevel").value,
        mode: multiAiMode ? "multi-ai" : "single",
        agents: data.agents,
        rounds: data.rounds || [],
        optimizer: data.optimizer,
        subagents_count: data.subagents_count || 0,
        tool_calls: data.tool_calls || []
      } : null);
    } else {
      addMessage(
        "assistant",
        data.error || "Gemini вернул пустой ответ."
      );
    }

  } catch (error) {
      if (error.name === "AbortError" && discardCurrentResponse) {
      discardCurrentResponse = false;
      return;
             }
    typing.remove();

    console.error("SIRENA API:", error);

    if (error.name === "AbortError" && stoppedByUser) {
      addMessage("assistant", "Генерация остановлена.", false);
    } else if (error.name === "AbortError") {
      addMessage(
        "assistant",
        "Превышено время ожидания ответа. Попробуй ещё раз."
      );
    } else {
      addMessage(
        "assistant",
        "Ошибка: " + (error.message || "неизвестная ошибка")      );
    }

  } finally {
    // A previous request can finish after newChat() has already started a newer one.
    // Only the request that still owns currentController may reset shared UI state.
    if (currentController === controller) {
      currentController = null;
      busy = false;
      setSendButtonMode(false);
      prompt.focus();
    }
  }
}
