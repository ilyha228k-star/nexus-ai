"use strict";

// Server metadata is evidence of returned text, not independent proof of
// task correctness. A role/attempt is not a distinct model.
function sirenaTeamRecords(value) {
  return Array.isArray(value) ? value.filter(item => item && typeof item === "object" && !Array.isArray(item)) : [];
}
function sirenaTeamIdentity(value) {
  return typeof value === "string" && value.trim() && value.length <= 160 && /^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/.test(value.trim()) ? value.trim() : "";
}
function sirenaTeamResultState(agent) {
  if (typeof agent.error === "string" && agent.error.trim()) return "error";
  if (agent.incomplete === true) return "partial";
  if (typeof agent.text !== "string" || !agent.text.trim()) return "missing";
  return sirenaTeamIdentity(agent.provider) && sirenaTeamIdentity(agent.model) ? "text" : "unknown";
}
function sirenaTeamAttribution(agent) {
  const provider=sirenaTeamIdentity(agent.provider),model=sirenaTeamIdentity(agent.model);
  return (provider ? "маршрут "+provider : "маршрут не указан")+" · "+(model ? "модель "+model : "модель не указана");
}
const SIRENA_TEAM_RESULT_LABELS={text:"Текст получен",partial:"Частичный ответ",error:"Ошибка",missing:"Нет результата",unknown:"Текст получен · модель или маршрут не указаны"};
function sirenaTeamProvenance(meta) {
  const agents=sirenaTeamRecords(meta.agents),rounds=sirenaTeamRecords(meta.rounds);
  const states=agents.map(sirenaTeamResultState);
  const modelIds=new Set(agents.filter((_,i)=>states[i]==="text").map(a=>sirenaTeamIdentity(a.model)));
  const counts={text:0,partial:0,error:0,missing:0,unknown:0};
  states.forEach(state=>counts[state]++);
  const activeRounds=rounds.filter(r=>r.status!=="skipped");
  const aligned=activeRounds.length===agents.length&&rounds.every(r=>["completed","failed","skipped"].includes(r.status));
  let i=0;
  const stages=rounds.map(round=>{
    const name=typeof round.name==="string"&&round.name.trim()?round.name:"Этап";
    if(round.status==="skipped")return name+" — пропущен";
    const state=aligned?states[i++]:null;
    if(state==="partial")return name+" — частичный";
    if(state==="error")return name+" — ошибка";
    if(state==="missing")return name+" — нет результата";
    if(round.status==="failed")return name+" — не завершён";
    if(round.status==="completed")return name+" — текст отмечен в журнале";
    return name+" — статус не указан";
  });
  return {agents,states,counts,modelIds:[...modelIds],stages};
}
function sirenaTeamSummary(provenance) {
  if(!provenance.agents.length)return "Данные об этапах отсутствуют";
  const labels=[];
  if(provenance.modelIds.length)labels.push("Моделей с полным ответом: "+provenance.modelIds.length+" (по ID)");
  else labels.push("Нет подтверждённых ID моделей с полным ответом");
  if(provenance.counts.partial)labels.push("частичных: "+provenance.counts.partial);
  if(provenance.counts.error)labels.push("ошибок: "+provenance.counts.error);
  if(provenance.counts.missing)labels.push("без результата: "+provenance.counts.missing);
  if(provenance.counts.unknown)labels.push("без точных данных: "+provenance.counts.unknown);
  return labels.join(" · ");
}


function renderSirenaResponseMetadata(avatar, bubble, role, meta) {
  // Optional metadata may be malformed in an old stored chat or incomplete
  // provider response. Do not let it throw and discard the readable message.
  if (meta && typeof meta === "object") {
    const records = sirenaTeamRecords;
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
  const isTeam=!!meta&&(meta.provider==="multi-ai"||["multi-ai","multi-ai-live"].includes(meta.mode)||Array.isArray(meta.agents)&&meta.agents.length>0&&meta.mode!=="single");
  const provenance=isTeam?sirenaTeamProvenance(meta):null;
  if (role === "assistant" && meta && (meta.provider || meta.incomplete === true)) {
    const tag = document.createElement("div");
    tag.className = "provider-tag";
    tag.textContent = isTeam ? "Multi-AI"+(sirenaTeamIdentity(meta.model)?" · итог: "+sirenaTeamIdentity(meta.model):" · модель итога не указана")+(meta.incomplete===true?" · ответ не завершён":"") :
      meta.provider ? providerTagText(meta) + (meta.incomplete === true ? " · ответ не завершён" : "") : "Ответ не завершён";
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
      "multi-ai": "Этапы обработки по задаче; число моделей зависит от фактических ответов."
    };
    const provider = String(isTeam ? "multi-ai" : (meta.provider || "openrouter"));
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
    addRow(isTeam?"Модель итога":"Модель", isTeam ? sirenaTeamIdentity(meta.model)||"Не указана" : meta.model || modelNames[provider] || provider);
    addRow("Роль", purposes[provider] || "Обработка запроса и подготовка ответа.");
    addRow("Режим", isTeam ? "Multi-AI — этапы по задаче" : "Одна модель");
    if (isTeam) {
      addRow("Координатор", meta.coordinator===null?"Итог координатора недоступен":sirenaTeamIdentity(meta.coordinator)||"Не указан");
      if(meta.rounds.some(r=>["Доработка","Итог координатора"].includes(r.name)&&r.status==="failed"))addRow("Итог координатора","Не завершён по журналу");
      addRow("Оптимизатор", meta.optimizer===true?"Использование указано сервером":meta.optimizer===false?"Не использован":"Не указан");
      addRow("Ответы моделей", sirenaTeamSummary(provenance));
      addRow("Этапы", provenance.stages.join(" → ")||"Журнал этапов отсутствует");
    }
    addRow("Уровень анализа", meta.thinking || "определяется настройкой модели");
    if (meta.fallback_from) {
      addRow("Переключение", isTeam ? "Сервер указал резерв после маршрута "+meta.fallback_from : "основной провайдер " + meta.fallback_from + " не ответил; использован резервный");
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
    if (isTeam && provenance.agents.length) {
      provenance.agents.forEach((agent,index) => {
        const row = document.createElement("div");
        row.className = "sirena-process-row";
        const toolNames = Array.isArray(agent.tool_calls) ? agent.tool_calls.map(call => call.name).filter(Boolean) : [];
        row.textContent = "• " + (agent.role || agent.id || "Этап") + ": " + SIRENA_TEAM_RESULT_LABELS[provenance.states[index]] + " · " + sirenaTeamAttribution(agent) + (toolNames.length ? " · инструменты: " + [...new Set(toolNames)].join(", ") : "");
        process.appendChild(row);
      });
    }
    const note = document.createElement("div");
    note.className = "sirena-process-note";
    note.textContent = isTeam ? "По метаданным сервера. ID моделей не доказывают независимость или качество проверки." : "Это краткое описание модели и этапов обработки, а не дословная запись её внутренних мыслей.";
    process.appendChild(note);
    avatar.addEventListener("click", () => {
      process.hidden = !process.hidden;
      avatar.setAttribute("aria-expanded", String(!process.hidden));
    });
    bubble.appendChild(process);
  }

  if (role === "assistant" && isTeam) {
    const teamBox = document.createElement("div");
    teamBox.style.marginTop = "12px";
    teamBox.style.display = "flex";
    teamBox.style.flexDirection = "column";
    teamBox.style.gap = "8px";

    const teamTitle = document.createElement("div");
    teamTitle.className = "sirena-team-provenance";
    teamTitle.textContent = "Multi-AI · " + sirenaTeamSummary(provenance);
    teamTitle.style.fontWeight = "600";
    teamBox.appendChild(teamTitle);

    provenance.agents.forEach((agent,index) => {
      const item = document.createElement("details");
      item.style.padding = "10px";
      item.style.border = "1px solid var(--border)";
      item.style.borderRadius = "10px";

      const summary = document.createElement("summary");
      summary.textContent = (agent.role || agent.id || "Этап")+" · "+SIRENA_TEAM_RESULT_LABELS[provenance.states[index]];
      summary.style.cursor = "pointer";
      summary.style.fontWeight = "600";

      const result = document.createElement("div");
      result.textContent = normalizeDisplayText(provenance.states[index]==="error"?agent.error:agent.text || agent.error || "Нет результата");
      result.style.whiteSpace = "pre-wrap";
      result.style.marginTop = "10px";
      result.style.fontSize = "13px";

      const attribution=document.createElement("small");
      attribution.className="sirena-process-note";
      attribution.textContent=sirenaTeamAttribution(agent);
      item.append(summary, attribution, result);
      teamBox.appendChild(item);
    });

    bubble.appendChild(teamBox);
  }
}
