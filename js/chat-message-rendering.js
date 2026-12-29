"use strict";

function renderSirenaMarkdown(container, source) {
  const text = String(source ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let list = null, code = null;
  const flushList = () => { if (list) { container.appendChild(list); list = null; } };
  const inline = (parent, value) => {
    const pattern = /(\`[^\`]+\`|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|(?<!_)_[^_\n]+_(?!_)|~~[^~]+~~)/g;
    let last = 0, match;
    while ((match = pattern.exec(value))) {
      if (match.index > last) parent.appendChild(document.createTextNode(value.slice(last, match.index)));
      const raw = match[0], node = raw[0] === "\`" ? document.createElement("code") :
        raw.startsWith("~~") ? document.createElement("del") :
        raw.startsWith("**") || raw.startsWith("__") ? document.createElement("strong") : document.createElement("em");
      node.textContent = raw.slice(raw.startsWith("~~") ? 2 : raw[0] === "\`" ? 1 : 1, raw.startsWith("~~") ? -2 : raw[0] === "\`" ? -1 : -1);
      parent.appendChild(node); last = pattern.lastIndex;
    }
    if (last < value.length) parent.appendChild(document.createTextNode(value.slice(last)));
  };
  lines.forEach(line => {
    if (line.startsWith("```")) {
      flushList();
      if (code) { container.appendChild(code); code = null; }
      else { code = document.createElement("pre"); const block = document.createElement("code"); code.appendChild(block); code._code = block; }
      return;
    }
    if (code) { code._code.appendChild(document.createTextNode(line + "\n")); return; }
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    const item = line.match(/^\s*([-*+] |\d+[.)] )(.+)$/);
    if (item) {
      if (!list) list = document.createElement(/^\s*\d/.test(line) ? "ol" : "ul");
      const li = document.createElement("li"); inline(li, item[2]); list.appendChild(li); return;
    }
    flushList();
    if (!line.trim()) return;
    if (/^\s*>/.test(line)) { const q=document.createElement("blockquote"); inline(q,line.replace(/^\s*>\s?/,"")); container.appendChild(q); return; }
    const p = document.createElement(heading ? "h" + heading[1].length : "p");
    inline(p, heading ? heading[2] : line); container.appendChild(p);
  });
  flushList();
  if (code) container.appendChild(code);
}
function addMessage(role, text, save = true, meta = null, attachments = [], messageIndex = null) {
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

  // Автоматическая сборка файлов, предпросмотр и ZIP — без отдельного режима.
  if (role === "assistant") {
    const artifacts = sirenaExtractArtifacts(text);
    if (artifacts.length) {
      const card = document.createElement("section");
      card.className = "html-preview-card";
      const header = document.createElement("div");
      header.className = "html-preview-header";
      const title = document.createElement("div");
      title.className = "html-preview-title";
      title.textContent = "📦 Проект · " + artifacts.length + " файл(ов)";
      const zip = document.createElement("a");
      zip.className = "html-preview-button";
      zip.textContent = "Скачать ZIP";
      zip.href = URL.createObjectURL(sirenaZipBlob(artifacts));
      zip.download = "sirena-project.zip";
      zip.style.textDecoration = "none";
      header.append(title,zip); card.appendChild(header);

      const list = document.createElement("div");
      list.style.cssText = "padding:10px 12px;display:flex;flex-wrap:wrap;gap:7px";
      artifacts.forEach(file => {
        const link=document.createElement("a");
        link.className="html-preview-button";link.textContent="↓ "+file.name;
        link.href=URL.createObjectURL(new Blob([file.encoding==="base64"?sirenaBase64ToBytes(file.source):file.source],{type:file.mime_type||"text/plain;charset=utf-8"}));
        link.download=file.name;link.style.textDecoration="none";list.appendChild(link);
      });
      card.appendChild(list);

      const html=artifacts.find(file=>file.ext==="html");
      if(html){
        let preview=html.source;
        const css=artifacts.filter(file=>file.ext==="css").map(file=>file.source).join("\n");
        const js=artifacts.filter(file=>file.ext==="js").map(file=>file.source).join("\n");
        if(css){const style="<style>"+css.replace(/<\/style/gi,"<"+String.fromCharCode(92)+"/style")+"</style>";preview=/<\/head>/i.test(preview)?preview.replace(/<\/head>/i,style+"</head>"):style+preview;}
                if(js){const script="<script>"+js.replace(/<\/script/gi,"<"+String.fromCharCode(92)+"/script")+String.fromCharCode(60)+"/script>";preview=/<\/body>/i.test(preview)?preview.replace(/<\/body>/i,script+"</body>"):preview+script;}
        const frame=document.createElement("iframe");
        frame.className="html-preview-frame";frame.setAttribute("sandbox","allow-scripts");
        frame.setAttribute("title","Предпросмотр "+html.name);
        frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:">'+preview;
        card.appendChild(frame);
      }
      bubble.appendChild(card);
    }
  }

  if (attachments.length) {
    const filesBox = document.createElement("div");
    filesBox.style.marginTop = "10px";
    filesBox.style.display = "flex";
    filesBox.style.flexDirection = "column";
    filesBox.style.gap = "8px";

    attachments.forEach(file => {
      if (file.type.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(file);
        img.alt = file.name;
        img.style.maxWidth = "220px";
        img.style.maxHeight = "220px";
        img.style.width = "100%";
        img.style.objectFit = "contain";
        img.style.borderRadius = "12px";
        filesBox.appendChild(img);
      }        else if (
        file.type === "text/html" ||
        file.name.toLowerCase().endsWith(".html") ||
        file.name.toLowerCase().endsWith(".htm")
      ) {
        const card = document.createElement("div");
        card.className = "html-preview-card";

        const header = document.createElement("div");
        header.className = "html-preview-header";

        const title = document.createElement("div");
        title.className = "html-preview-title";
        title.textContent = "🌐 " + file.name;

        const download = document.createElement("a");
        download.className = "html-preview-button";
        download.textContent = "Скачать";
        download.href = URL.createObjectURL(file);
        download.download = file.name;
        download.style.textDecoration = "none";

        const frame = document.createElement("iframe");
        frame.className = "html-preview-frame";
        frame.setAttribute("sandbox", "");

        file.text().then(html => {
          frame.srcdoc = html;
        });

        header.append(title, download);
        card.append(header, frame);
        filesBox.appendChild(card);
      } else {
        const fileLabel = document.createElement("div");
        fileLabel.textContent = "📄 " + file.name;
        filesBox.appendChild(fileLabel);
  }
    });

    bubble.appendChild(filesBox);
  }

  if (role === "assistant" && meta && meta.provider) {
    const tag = document.createElement("div");
    tag.className = "provider-tag";
    tag.textContent = providerTagText(meta);
    bubble.appendChild(tag);
  }

  if (role === "assistant" && meta) {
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
  if (role === "user" && String(text).trim() && !attachments.length) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const storedIndex = Number.isInteger(messageIndex) ? messageIndex : (() => {
      const activeChat = chats.find(item => item.id === currentChatId);
      return activeChat ? activeChat.messages.length : -1;
    })();
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "message-copy";
    editButton.textContent = "Изменить";
    editButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, true));
    const retryButton = document.createElement("button");
    retryButton.type = "button";
    retryButton.className = "message-copy";
    retryButton.textContent = "Повторить";
    retryButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, false));
    actions.append(editButton, retryButton);
    bubble.appendChild(actions);
  }

  if (role === "assistant" && String(text).trim()) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "message-copy";
    copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
    copyButton.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(String(text));
        } else {
          const field = document.createElement("textarea");
          field.value = String(text);
          document.body.appendChild(field);
          field.select();
          document.execCommand("copy");
          field.remove();
        }
        copyButton.innerHTML = '<span aria-hidden="true">✓</span> Скопировано';
        copyButton.classList.add("copied");
        setTimeout(() => {
          copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
          copyButton.classList.remove("copied");
        }, 1500);
      } catch (error) { copyButton.textContent = "Не удалось скопировать"; }
    });
    actions.appendChild(copyButton);
    bubble.appendChild(actions);
  }
  message.append(avatar, bubble);
  $("chat").appendChild(message);

  if (save) {
    if (!currentChatId) {
      currentChatId = Date.now().toString();
      chats.push({
        id: currentChatId,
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
      }

      chat.updatedAt = Date.now();
      saveChats();
      renderHistory();
    }
  }

  const content = document.querySelector(".content");
  content.scrollTop = content.scrollHeight;
}
