"use strict";

async function tryMultiAiLive(payload, signal, typing, animationsOutput, videoJob) {
  signal?.throwIfAborted();
  if (sirenaPrivateModeActive()) throw new Error("В личном режиме команда с клиентскими инструментами отключена. Используй обычный чат или Animations.");
  const ui = createMultiAiLivePanel(typing, animationsOutput);
  const { panel, head, feed, state, setProgress, finish, addEvent, addArtifact } = ui;
  if (videoJob) videoJob.ui = ui;
  if (animationsOutput) {
    addEvent("Задача Animations", "Создание видео", "message");
  }

  const socketUrl = API_BASE.replace(/^http/i, "ws") + "/multi-chat-ws";
  let socket;
  let finalData = null;
  let settled = false;
  const isActive = () => !settled && !signal?.aborted && panel.isConnected;
  const sendToolResult = (id, success, result, error) => {
    if (!isActive() || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "tool_result", id, success, result: String(result || "").slice(0, 12000), error: error ? String(error).slice(0, 1000) : undefined }));
  };
  let onAbort;
  let connectionTimer;
  try {
    socket = new WebSocket(socketUrl);
    finalData = await new Promise((resolve, reject) => {
      onAbort = () => {
        settled = true;
        reject(new DOMException("Stopped", "AbortError"));
      };
      if (signal?.aborted) return onAbort();
      connectionTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("Не удалось подключиться к команде за 15 секунд. Попробуй ещё раз."));
      }, 15000);
      signal?.addEventListener("abort", onAbort, { once: true });
      socket.onopen = () => {
        if (settled) return;
        clearTimeout(connectionTimer);
        setProgress("Сессия подключена");
        // Load Pyodide lazily only when requested by an agent.
        socket.send(JSON.stringify({ type: "start", payload }));
      };
      socket.onmessage = async message => {
        if (!isActive()) return;
        let event;
        try { event = JSON.parse(message.data); } catch (_) { return; }
        if (event.type === "status") {
          const phaseLabels = { planning:"Планирование задачи", coordinator:"Координация команды", research:"Поиск и анализ информации", analysis:"Анализ задачи", development:"Разработка решения", coding:"Работа над кодом", review:"Проверка качества", validation:"Тестирование и проверка", synthesis:"Сборка итогового ответа", completed:"Итог получен" };
          const phase = String(event.phase || "work").toLowerCase();
          setProgress(phaseLabels[phase] || "Выполняем задачу", event.step, event.total);
          addEvent(phaseLabels[phase] || "Ход работы", event.text, "status");
        } else if (event.type === "agent_start") {
          const roleLabels = { coordinator:"Координатор", creative:"Креативный агент", developer:"Разработчик", developer_assistant:"Помощник разработчика", analyst:"Аналитик", critic:"Критик и проверяющий", researcher:"Исследователь", controller:"Контролёр качества" };
          const role = String(event.role || event.agent || "agent");
          addEvent("Запрошен этап · " + (roleLabels[role.toLowerCase()] || role), "Модель и результат будут указаны при ответе.", "status");
        } else if (event.type === "message") {
          addEvent((event.role || event.agent || "Этап")+" · "+sirenaTeamAttribution(event), event.text, "message");
        } else if (event.type === "agent_error") {
          addEvent("Ошибка · " + (event.role || event.agent), event.text, "error");
        } else if (event.type === "tool_request") {
          if (videoJob && ["video_render", "ffmpeg_process"].includes(event.name)) videoJob.onRequest(event);
          const context = {
            payload, feed, state, sendToolResult, isActive, signal, videoJob,
            gateId: animationsOutput ? "animations" : currentChatId,
            addEvent: (...args) => isActive() && addEvent(...args),
            addArtifact: (...args) => isActive() && addArtifact(...args)
          };
          let handled;
          try {
            handled = await handleMultiAiToolRequest(event, context);
          } catch (error) {
            if (isActive()) sendToolResult(event.id, false, "", "Ошибка выполнения инструмента");
            return;
          }
          if (!isActive()) return;
          if (videoJob?.final || videoJob?.draftReady) {
            videoJob.onReady(() => {
              if (!isActive()) return;
              settled = true;
              resolve({ reply: (videoJob.final || videoJob.draftReady).name });
            });
          }
          if (!handled) {
            const reason = "Инструмент не поддерживается этой версией SIRENA: " + String(event.name || "unknown");
            sendToolResult(event.id, false, "", reason);
            addEvent("Инструмент недоступен", reason, "error");
          }
        } else if (event.type === "error") {
          if (settled) return;
          settled = true;
          reject(new Error(event.error || "Ошибка Multi-AI"));
        } else if (event.type === "complete") {
          if (settled) return;
          settled = true;
          const hasResult = typeof event.reply === "string" && Boolean(event.reply.trim()) && (!videoJob || Boolean(videoJob.final));
          const coordinatorMissing=event.coordinator===null||Array.isArray(event.rounds)&&event.rounds.some(r=>r&&["Доработка","Итог координатора"].includes(r.name)&&r.status==="failed");
          const incomplete=event.incomplete===true||coordinatorMissing;
          finish(hasResult ? (event.incomplete===true?"Ответ не завершён":coordinatorMissing?"Итог координатора не получен":"Ответ получен") : (videoJob?"Нет итогового MP4":"Нет итогового ответа"), hasResult&&!incomplete);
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
    finish(signal?.reason?.name === "TimeoutError" ? "Время ожидания истекло" : signal?.aborted ? "Остановлено" : "Ошибка", false);
    throw error;
  } finally {
    settled = true;
    clearTimeout(connectionTimer);
    try { socket?.close(); } catch (_) {}
    if (signal) signal.removeEventListener("abort", onAbort);
  }

  signal?.throwIfAborted();
  if (!finalData || typeof finalData.reply !== "string" || !finalData.reply.trim()) {
    finish("Нет итогового ответа", false);
    throw new Error("Multi-AI завершился без итогового ответа.");
  }
  if (typing && typing.remove) typing.remove();
  if (animationsOutput) {
    addEvent("Итог команды SIRENA", finalData.reply, "message");
    panel.hidden = !videoJob?.final;
  } else {
    addMessage("assistant", finalData.reply, true, {
    provider: finalData.provider || "multi-ai",
    model: finalData.model,
    coordinator: finalData.coordinator,
    fallback_from: finalData.fallback_from,
    ...(finalData.incomplete===true?{incomplete:true}:{}),
    agents: finalData.agents,
    rounds: finalData.rounds || [],
    optimizer: finalData.optimizer,
    subagents_count: finalData.subagents_count,
    thinking: payload.thinking_level,
    mode: "multi-ai-live",
    tool_calls: finalData.tool_calls || []
    });
  }
  return true;
}
