"use strict";

function renderSirenaResponseMetadata(avatar, bubble, role, meta) {
  // Optional metadata may be malformed in an old stored chat or incomplete
  // provider response. Do not let it throw and discard the readable message.
  if (meta && typeof meta === "object") {
    const records = value => Array.isArray(value) ? value.filter(item => item && typeof item === "object" && !Array.isArray(item)) : [];
    meta = {
      ...meta,
      provider: typeof meta.provider === "string" ? meta.provider : undefined,
      rounds: records(meta.rounds),
      tool_calls: records(meta.tool_calls)
    };
    if (Array.isArray(meta.agents)) {
      meta.agents = records(meta.agents).map(item => ({ ...item, tool_calls: records(item.tool_calls) }));
    } else delete meta.agents;
  }
  if (role === "assistant" && meta && (meta.provider || meta.incomplete === true)) {
    const tag = document.createElement("div");
    tag.className = "provider-tag";
    tag.textContent = meta.provider ? providerTagText(meta) + (meta.incomplete === true ? " · ответ не завершён" : "") : "Ответ не завершён";
    bubble.appendChild(tag);
  }

  if (role === "assistant" && meta?.provider) {
    const process = document.createElement("div");
    process.className = "sirena-process";
    process.hidden = true;
    const modelNames = {
      gemini: "Gemini 3.8 Flash",
      groq: "GPT-OSS 120B · запуск через Groq",
      qwen: "Qwen 3.8 27B",
      openrouter: "Модель, выбранная OpenRouter",
      flint: "Flint 1.1",
      nemotron: "Nemotron 3 Ultra",
      muse: "Nemotron 3.5 Lightning",
      "kimi-k31":"Kimi K3.1 Pro · NVIDIA",
      "glm53-flash":"GLM 5.3 Flash · Free",
      "glm53-free":"GLM 5.3 · OpenRouter Free",
      "multi-ai": "Команда SIRENA Multi-AI"
    };
    const purposes = {
      gemini: "Универсальный помощник: анализ, объяснения, код и повседневные задачи.",
      groq: "Универсальная модель для анализа, объяснений и программирования.",
      qwen: "Универсальный помощник для анализа, объяснений и практических задач.",
      openrouter: "Маршрутизатор передал запрос доступной модели; точная модель указана в метаданных ответа.",
      flint: "Поиск альтернатив, нестандартных идей и дополнительных вариантов.",
      nemotron: "Глубокий анализ, архитектура, риски и проверка предположений.",
      muse: "Техническая реализация, код и улучшение решений.",
      "kimi-k31":"Экспериментальная текстовая модель; возможности проверяются.",
      "glm53-flash":"Экспериментальная текстовая модель; возможности проверяются.",
      "glm53-free":"Экспериментальный бесплатный текстовый маршрут OpenRouter.",
      "multi-ai": "Несколько специализированных агентов выполнили разные этапы задачи."
    };
    const provider = String(Array.isArray(meta.agents) ? "multi-ai" : (meta.provider || "openrouter"));
    const heading = document.createElement("div");
    heading.className = "sirena-process-title";
    heading.textContent = "Как SIRENA подготовила ответ";
    process.appendChild(heading);
    const addRow = (label, value) => {
      if (!value) return;
      const row = document.createElement("div");
      row.className = "sirena-process-row";
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      row.append(strong, document.createTextNode(String(value)));
      process.appendChild(row);
    };
    addRow("Модель", meta.model || modelNames[provider] || provider);
    addRow("Роль", purposes[provider] || "Обработка запроса и подготовка ответа.");
    addRow("Режим", meta.mode === "multi-ai" || Array.isArray(meta.agents) ? "Multi-AI — совместная работа агентов" : "Одна модель");
    if (Array.isArray(meta.agents)) {
      addRow("Координатор", meta.coordinator === "qwen" ? "Qwen" : (PROVIDER_LABELS[meta.coordinator] || meta.coordinator || "Qwen"));
      addRow("Оптимизатор", meta.optimizer === false ? "Выключен" : "Включён");
      addRow("Субагенты", String(meta.subagents_count || 0) + " вызвано");
      addRow("Этапы", (meta.rounds || []).map(item => item.name).join(" → "));
    }
    addRow("Уровень анализа", meta.thinking || "определяется настройкой модели");
    if (meta.fallback_from) {
      addRow("Переключение", "основной провайдер " + meta.fallback_from + " не ответил; использован резервный");
    }
    if (Array.isArray(meta.tool_calls) && meta.tool_calls.length) {
      addRow("Журнал инструментов", meta.tool_calls.length + " вызов(а/ов) зафиксировано сервером");
      meta.tool_calls.forEach(call => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const status = call.status === "success" ? "успешно" : "ошибка";
        const details = call.expression ? " · " + call.expression + (call.status === "success" ? " = " + call.result : "") : "";
        row.textContent = "• " + (call.name || "инструмент") + " · " + status + details + (Number.isFinite(call.duration_ms) ? " · " + call.duration_ms + " мс" : "") + (call.agent && call.agent !== "assistant" ? " · агент: " + call.agent : "");
        process.appendChild(row);
        if (call.tool_call_id) {
          const id = document.createElement("div");
          id.className = "sirena-process-note";
          id.textContent = "ID вызова: " + call.tool_call_id;
          process.appendChild(id);
        }
      });
    }
    if (Array.isArray(meta.agents)) {
      const completed = meta.agents.filter(agent => agent && agent.text).length;
      addRow("Агенты", completed + " из " + meta.agents.length + " вернули результат");
      meta.agents.forEach(agent => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const toolNames = Array.isArray(agent.tool_calls) ? agent.tool_calls.map(call => call.name).filter(Boolean) : [];
        row.textContent = "• " + (agent.role || agent.id || "Агент") + ": " + (agent.text ? "этап выполнен" : "результат недоступен") + (toolNames.length ? " · инструменты: " + [...new Set(toolNames)].join(", ") : "");
        process.appendChild(row);
      });
    }
    const note = document.createElement("div");
    note.className = "sirena-process-note";
    note.textContent = "Это краткое описание модели и этапов обработки, а не дословная запись её внутренних мыслей.";
    process.appendChild(note);
    avatar.addEventListener("click", () => {
      process.hidden = !process.hidden;
      avatar.setAttribute("aria-expanded", String(!process.hidden));
    });
    bubble.appendChild(process);
  }

  if (role === "assistant" && meta && Array.isArray(meta.agents)) {
    const teamBox = document.createElement("div");
    teamBox.style.marginTop = "12px";
    teamBox.style.display = "flex";
    teamBox.style.flexDirection = "column";
    teamBox.style.gap = "8px";

    const teamTitle = document.createElement("div");
    teamTitle.textContent = "Команда Multi-AI · " + meta.agents.length + " агентов";
    teamTitle.style.fontWeight = "600";
    teamBox.appendChild(teamTitle);

    meta.agents.forEach(agent => {
      const item = document.createElement("details");
      item.style.padding = "10px";
      item.style.border = "1px solid var(--border)";
      item.style.borderRadius = "10px";

      const summary = document.createElement("summary");
      summary.textContent = agent.role || agent.id || "Агент";
      summary.style.cursor = "pointer";
      summary.style.fontWeight = "600";

      const result = document.createElement("div");
      result.textContent = normalizeDisplayText(agent.text || agent.error || "Нет результата");
      result.style.whiteSpace = "pre-wrap";
      result.style.marginTop = "10px";
      result.style.fontSize = "13px";

      item.append(summary, result);
      teamBox.appendChild(item);
    });

    bubble.appendChild(teamBox);
  }
}
