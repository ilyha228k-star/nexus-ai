"use strict";

async function tryMultiAiLive(payload, signal, typing) {
  const { panel, head, feed, state, addEvent, addArtifact } = createMultiAiLivePanel(typing);
  if (window.__sirenaAnimationsSession) {
    addEvent("Задача Animations", payload.message || "Создание видео", "message");
  }

  const socketUrl = API_BASE.replace(/^http/i, "ws") + "/multi-chat-ws";
  const socket = new WebSocket(socketUrl);
  let finalData = null;
  let settled = false;
  const sendToolResult = (id, success, result, error) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "tool_result", id, success, result: String(result || "").slice(0, 12000), error: error ? String(error).slice(0, 1000) : undefined }));
  };
  let onAbort;
  try {
    finalData = await new Promise((resolve, reject) => {
      onAbort = () => {
        settled = true;
        reject(new DOMException("Stopped", "AbortError"));
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener("abort", onAbort, { once: true });
      socket.onopen = () => {
        if (settled) return;
        state.textContent = "Команда работает";
        // Pyodide starts loading in parallel; agents can call Python later in the session.
        ensureSirenaPythonWorker().catch(() => {});
        socket.send(JSON.stringify({ type: "start", payload }));
      };
      socket.onmessage = async message => {
        if (settled) return;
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
        } else if (event.type === "tool_request") {
          const handled = await handleMultiAiToolRequest(event, { payload, feed, state, addEvent, addArtifact, sendToolResult });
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
    state.textContent = signal?.aborted ? "Остановлено" : "Ошибка";
    try { socket.close(); } catch (_) {}
    throw error;
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
  }

  signal?.throwIfAborted();
  if (!finalData || !finalData.reply) throw new Error("Multi-AI завершился без итогового ответа.");
  if (typing && typing.remove) typing.remove();
  if (window.__sirenaAnimationsSession) {
    addEvent("Итог команды SIRENA", finalData.reply, "message");
  } else {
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
  }
  return true;
}
