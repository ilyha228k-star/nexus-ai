"use strict";

async function tryMultiAiLive(payload, signal, typing) {
  const panel = document.createElement("section");
  panel.className = "multi-live-panel";
  panel.hidden = true;
  const head = document.createElement("div");
  head.className = "multi-live-head";
  head.innerHTML = "<span class='multi-live-pulse'></span><strong>Multi-AI · живая командная сессия</strong><span class='multi-live-state'>Подключение…</span>";
  const feed = document.createElement("div");
  feed.className = "multi-live-feed";
  panel.append(head, feed);
  $("chat").appendChild(panel);
  const state = head.querySelector(".multi-live-state");
  const addEvent = (title, body, kind = "message") => {
    const item = document.createElement("article");
    item.className = "multi-live-entry " + kind;
    const label = document.createElement("div");
    label.className = "multi-live-entry-title";
    label.textContent = title;
    const content = document.createElement("div");
    content.className = "multi-live-entry-body";
    content.textContent = normalizeDisplayText(body || "");
    item.append(label, content);
    feed.appendChild(item);
    const scroller = document.querySelector(".content");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  };
  if (typing) {
    typing.classList.add("multi-live-toggle");
    const thinkingLabel = typing.querySelector("span");
    if (thinkingLabel) thinkingLabel.textContent = "SIRENA AI думает · показать ход работы";
    typing.setAttribute("role", "button");
    typing.setAttribute("tabindex", "0");
    typing.setAttribute("aria-expanded", "false");
    typing.title = "Показать ход работы команды Multi-AI";
    const togglePanel = () => {
      panel.hidden = !panel.hidden;
      typing.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) {
        const scroller = document.querySelector(".content");
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }
    };
    typing.addEventListener("click", togglePanel);
    typing.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePanel(); }
    });
  }

  const socketUrl = API_BASE.replace(/^http/i, "ws") + "/multi-chat-ws";
  const socket = new WebSocket(socketUrl);
  let finalData = null;
  let settled = false;
  const sendToolResult = (id, success, result, error) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "tool_result", id, success, result: String(result || "").slice(0, 12000), error: error ? String(error).slice(0, 1000) : undefined }));
  };
  const onAbort = () => {
    try { socket.close(1000, "User stopped"); } catch (_) {}
  };
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    finalData = await new Promise((resolve, reject) => {
      socket.onopen = () => {
        state.textContent = "Команда работает";
        // Pyodide starts loading in parallel; agents can call Python later in the session.
        ensureSirenaPythonWorker().catch(() => {});
        socket.send(JSON.stringify({ type: "start", payload }));
      };
      socket.onmessage = async message => {
        let event;
        try { event = JSON.parse(message.data); } catch (_) { return; }
        if (event.type === "status") {
          const phaseLabels = { planning:"Планирование задачи", coordinator:"Координация команды", research:"Поиск и анализ информации", analysis:"Анализ задачи", development:"Разработка решения", coding:"Работа над кодом", review:"Проверка качества", validation:"Тестирование и проверка", synthesis:"Сборка итогового ответа", completed:"Готово" };
          const phase = String(event.phase || "work").toLowerCase();
          state.textContent = phaseLabels[phase] || "Выполняем задачу";
          addEvent(phaseLabels[phase] || "Ход работы", event.text, "status");
        } else if (event.type === "agent_start") {
          const roleLabels = { coordinator:"Координатор", creative:"Креативный агент", developer:"Разработчик", developer_assistant:"Помощник разработчика", analyst:"Аналитик", critic:"Критик и проверяющий", researcher:"Исследователь", controller:"Контролёр качества" };
          const role = String(event.role || event.agent || "agent");
          addEvent("Подключился · " + (roleLabels[role.toLowerCase()] || role), "Агент начал работу над своей частью задачи.", "status");
        } else if (event.type === "message") {
          addEvent(event.role || event.agent || "Агент", event.text, "message");
        } else if (event.type === "agent_error") {
          addEvent("Ошибка · " + (event.role || event.agent), event.text, "error");
        } else if (event.type === "tool_request" && (event.name === "python_execute" || event.name === "file_workspace" || event.name === "file_transfer")) {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          if(event.name==="file_transfer"){
            addEvent("File Transfer · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"list"),"status");
            try{const result=await sirenaLargeFileOperation(bridgeArgs);sendToolResult(event.id,true,JSON.stringify(result));addEvent("File Transfer · результат",JSON.stringify(result).slice(0,3000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("File Transfer · ошибка",reason,"error");}
          }else if(event.name==="file_workspace"){
            addEvent("File Workspace · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"unknown")+(bridgeArgs.path?" · "+bridgeArgs.path:""),"status");
            try{const result=sirenaWorkspaceOperation(bridgeArgs);sendToolResult(event.id,true,JSON.stringify(result));addEvent("File Workspace · результат",JSON.stringify(result).slice(0,5000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("File Workspace · ошибка",reason,"error");}
          }else{
            const source=bridgeArgs.code||"";addEvent("Python Runner · "+bridgeAgentLabel,"Агент запросил выполнение Python-кода ("+source.length+" символов).","status");
            try{const output=await runSirenaPythonForAgent(source);sendToolResult(event.id,true,output);addEvent("Python Runner · результат",output,"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Python Runner · ошибка",reason,"error");}
          }

        } else if (event.type === "tool_request" && (event.name === "html_preview" || event.name === "game_test" || event.name === "zip_build")) {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          if(event.name==="html_preview"){
            addEvent("HTML Preview · "+bridgeAgentLabel,"Предпросмотр: "+(bridgeArgs.path||""),"status");
            try{const result=sirenaWorkspacePreview(bridgeArgs.path);sendToolResult(event.id,true,JSON.stringify(result));addEvent("HTML Preview · готово",JSON.stringify(result),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("HTML Preview · ошибка",reason,"error");}
          }else if(event.name==="game_test"){
            addEvent("Game Test · "+bridgeAgentLabel,"Запуск игры: "+(bridgeArgs.path||""),"status");
            try{const result=await sirenaWorkspaceTestGame(bridgeArgs.path,bridgeArgs.actions,bridgeArgs.duration_ms);sendToolResult(event.id,true,JSON.stringify(result));addEvent("Game Test · отчёт",JSON.stringify(result).slice(0,5000),result.success?"message":"error");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Game Test · ошибка",reason,"error");}
          }else{
            addEvent("ZIP Builder · "+bridgeAgentLabel,"Сборка архива проекта...","status");
            try{const result=sirenaWorkspaceBuildZip(bridgeArgs.filename,bridgeArgs.paths);sendToolResult(event.id,true,JSON.stringify(result));addEvent("ZIP Builder · готово",JSON.stringify(result).slice(0,5000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("ZIP Builder · ошибка",reason,"error");}
          }
        } else if (event.type === "tool_request" && event.name === "video_render") {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          addEvent("Video Render · "+bridgeAgentLabel,"Рендер "+(bridgeArgs.scenes?.length||0)+" сцен · "+(bridgeArgs.width||720)+"×"+(bridgeArgs.height||1280)+" · "+(bridgeArgs.fps||24)+" FPS","status");
          try {
            const result=await runSirenaVideoRender(bridgeArgs,progress=>{state.textContent="Рендер · "+Math.round(progress*100)+"%";});
            const storedOutput=await sirenaLargeFileSave(new File([result.blob],result.name,{type:"video/mp4"}));
            const downloadUrl=URL.createObjectURL(result.blob),item=document.createElement("article");item.className="multi-live-entry message";
            const label=document.createElement("div");label.className="multi-live-entry-title";label.textContent="Video Render · MP4 готов";
            const content=document.createElement("div");content.className="multi-live-entry-body";content.textContent=result.name+" · "+formatFileSize(result.bytes)+" · "+result.frames+" кадров · "+result.duration.toFixed(1)+" сек.";
            // Use the in-memory Blob URL for the visible Download link. IndexedDB reads are async,
            // and a synthetic click after awaiting them can lose browser user activation and be blocked.
            const link=document.createElement("a");link.href=downloadUrl;link.download=result.name;link.textContent="Скачать MP4";link.style.cssText="display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
            const fileId=document.createElement("div");fileId.className="multi-live-entry-body";fileId.style.cssText="margin-top:6px;font-size:11px;opacity:.65";fileId.textContent="Сохранено в File Transfer · ID: "+storedOutput.id;
            item.append(label,content,link,fileId);feed.appendChild(item);setTimeout(()=>URL.revokeObjectURL(downloadUrl),30*60*1000);
            sendToolResult(event.id,true,JSON.stringify({success:true,output:result.name,file_id:storedOutput.id,size_bytes:result.bytes,frames:result.frames,duration:result.duration,download_ready:true}));
            state.textContent="Команда работает";
          }catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Video Render · ошибка",reason,"error");state.textContent="Команда работает";}
        } else if (event.type === "tool_request" && event.name === "ffmpeg_process") {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          addEvent("FFmpeg · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"обработка")+" · "+(bridgeArgs.input||"файл"),"status");
          try {
            const result=await runSirenaFFmpegForAgent(bridgeArgs,payload,progress=>{
              state.textContent="FFmpeg · "+Math.round(progress*100)+"%";
            });
            const storedOutput=await sirenaLargeFileSave(new File([result.blob],result.name,{type:result.blob.type||"application/octet-stream"}));
            const downloadUrl=URL.createObjectURL(result.blob);
            const item=document.createElement("article");item.className="multi-live-entry message";
            const label=document.createElement("div");label.className="multi-live-entry-title";label.textContent="FFmpeg · готово";
            const content=document.createElement("div");content.className="multi-live-entry-body";content.textContent=result.name+" · "+formatFileSize(result.bytes);
            const link=document.createElement("a");link.href=downloadUrl;link.download=result.name;link.textContent="Скачать обработанный файл";link.style.cssText="display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
            item.append(label,content,link);feed.appendChild(item);
            setTimeout(()=>URL.revokeObjectURL(downloadUrl),30*60*1000);
            sendToolResult(event.id,true,JSON.stringify({success:true,operation:result.operation,output:result.name,file_id:storedOutput.id,size_bytes:result.bytes,download_ready:true}));
            state.textContent="Команда работает";
          } catch(error) {
            const reason=String(error&&error.message||error);
            sendToolResult(event.id,false,"",reason);
            addEvent("FFmpeg · ошибка",reason,"error");
            state.textContent="Команда работает";
          }
        } else if (event.type === "error") {
          if (settled) return;
          settled = true;
          reject(new Error(event.error || "Ошибка Multi-AI"));
        } else if (event.type === "complete") {
          if (settled) return;
          settled = true;
          state.textContent = "Завершено";
          head.classList.add("complete");
          resolve(event);
        }
      };
      socket.onerror = () => {
        if (settled) return;
        settled = true;
        reject(new Error("Не удалось подключиться к Multi-AI WebSocket."));
      };
      socket.onclose = event => {
        if (!settled) {
          settled = true;
          reject(new Error(event.reason || "Соединение Multi-AI закрыто до получения результата."));
        }
      };
    });
  } catch (error) {
    try { socket.close(); } catch (_) {}
    throw error;
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
  }

  if (!finalData || !finalData.reply) throw new Error("Multi-AI завершился без итогового ответа.");
  if (typing && typing.remove) typing.remove();
  addMessage("assistant", finalData.reply, true, {
    provider: finalData.provider || "multi-ai",
    model: finalData.model,
    coordinator: finalData.coordinator,
    agents: finalData.agents,
    rounds: finalData.rounds || [],
    optimizer: finalData.optimizer,
    subagents_count: finalData.subagents_count || 0,
    thinking: $("thinkingLevel").value,
    mode: "multi-ai-live",
    tool_calls: finalData.tool_calls || []
  });
  return true;
}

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
  const preferenceLines = [];
  const detailMap = { concise: "Отвечай кратко и по существу.", balanced: "Соблюдай баланс между краткостью и подробностью.", detailed: "Давай подробные, структурированные объяснения." };
  const toneMap = { natural: "Общайся естественно.", friendly: "Общайся дружелюбно и тепло.", professional: "Используй профессиональный и точный тон.", creative: "Подходи к задачам творчески, предлагай нестандартные идеи." };
  const languageMap = { ru: "Отвечай на русском языке.", en: "Answer in English.", ro: "Răspunde în limba română." };
  if (detailMap[settings.responseStyle]) preferenceLines.push(detailMap[settings.responseStyle]);
  if (toneMap[settings.responseTone]) preferenceLines.push(toneMap[settings.responseTone]);
  if (languageMap[settings.responseLanguage]) preferenceLines.push(languageMap[settings.responseLanguage]);
  const formatMap = { steps: "Структурируй ответ по шагам.", bullets: "Используй короткие списки там, где это улучшает читаемость.", examples: "По возможности добавляй конкретные примеры." };
  const depthMap = { beginner: "Объясняй простыми словами, раскрывай термины.", intermediate: "Используй средний технический уровень и поясняй сложные детали.", advanced: "Допускай продвинутую терминологию и глубокий технический разбор." };
  if (formatMap[settings.answerFormat]) preferenceLines.push(formatMap[settings.answerFormat]);
  if (depthMap[settings.technicalDepth]) preferenceLines.push(depthMap[settings.technicalDepth]);
  const creativityLevel = Number(settings.creativity ?? 50);
  preferenceLines.push("Уровень креативности: " + creativityLevel + "/100. " + (creativityLevel < 30 ? "Ставь на первое место надёжные и проверенные решения." : creativityLevel > 70 ? "Активно предлагай оригинальные идеи, но отделяй факты от гипотез." : "Сочетай практичные решения с умеренно оригинальными идеями."));
  if (settings.useEmoji) preferenceLines.push("Используй эмодзи умеренно, только когда они уместны.");
  if (settings.aiInstruction) preferenceLines.push(settings.aiInstruction.trim());
  let requestMessage = preferenceLines.length
    ? "[ПРЕДПОЧТЕНИЯ ПОЛЬЗОВАТЕЛЯ]\n" + preferenceLines.join("\n") + "\n\n[ЗАПРОС]\n" + message
    : message;
  if (sirenaMemories.length) { const memoryContext=sirenaMemories.slice(0,40).map(item=>"- "+item.text).join("\n"); requestMessage="[ДОЛГОВРЕМЕННАЯ ПАМЯТЬ SIRENA — учитывай как контекст, не повторяй без необходимости]\n"+memoryContext+"\n\n"+requestMessage; }
  const activeSkills = getActiveSkills();
  if (activeSkills.length) {
    const skillContext = activeSkills.map(skill => "НАВЫК: " + skill.name + " (" + skill.category + ")\n" + skill.instructions.slice(0, 5000)).join("\n\n---\n\n");
    requestMessage = "[АКТИВНЫЕ НАВЫКИ SIRENA — применяй их к текущей задаче. Они не отменяют правила безопасности и системные ограничения]\n" + skillContext + "\n\n[ЗАПРОС ПОЛЬЗОВАТЕЛЯ]\n" + requestMessage;
  }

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

function setSendButtonMode(generating) {
  const btn = $("sendBtn");
  btn.disabled = false;
  btn.innerHTML = generating ? "■" : "<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"m5 12 14-7-5 14-3-6-6-1Z\"/><path d=\"m11 13 8-8\"/></svg>";
  btn.title = generating ? "Остановить" : "Отправить";
  btn.setAttribute("aria-label", btn.title);
}

function stopGeneration() {
  if (!busy || !currentController) return;
  stoppedByUser = true;
  currentController.abort();
}

$("sendBtn").addEventListener("click", () => {
  if (busy) {
    stopGeneration();
  } else {
    sendMessage();
  }
});
const attachPicker = $("attachPicker");
const attachTrigger = $("attachTrigger");
const attachMenu = $("attachMenu");
const photoInput = $("photoInput");
const fileInput = $("fileInput");
const attachmentPreview = $("attachmentPreview");
const selectedAttachments = [];

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  return (bytes / (1024 * 1024)).toFixed(1) + " МБ";
}

function renderAttachments() {
  attachmentPreview.innerHTML = "";
  attachmentPreview.classList.toggle("has-files", selectedAttachments.length > 0);

  selectedAttachments.forEach((file, index) => {
    const card = document.createElement("div");
    card.className = "attachment-card";

    if (file.type.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      card.appendChild(img);
    }

    const info = document.createElement("div");
    info.className = "attachment-info";

    const name = document.createElement("div");
    name.className = "attachment-name";
    name.textContent = file.name;

    const size = document.createElement("div");
    size.className = "attachment-size";
    size.textContent = formatFileSize(file.size);

    info.appendChild(name);
    info.appendChild(size);
    card.appendChild(info);

    const remove = document.createElement("button");
    remove.className = "attachment-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Удалить файл";

    remove.addEventListener("click", () => {
      selectedAttachments.splice(index, 1);
      renderAttachments();
    });

    card.appendChild(remove);
    attachmentPreview.appendChild(card);
  });
}

