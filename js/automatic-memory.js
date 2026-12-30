/* Explicit, durable user statements only; no model inference or hidden secret storage. */
(function () {
  "use strict";
  const sensitive = /password|парол|код\s*из\s*смс|одноразов\w*\s*код|паспорт|номер\s*карты|банковск|адрес\s*проживан|диагноз|болезн|лекарств|медицин|сексуал|религи|политическ|(?:api[-_ ]?key|access[-_ ]?token|secret[-_ ]?key|private[-_ ]?key|токен\s*[:=]|ключ\s*[:=])|seed\s*phrase|recovery\s*phrase|cvv|cvc|\bsk-[A-Za-z0-9_-]{12,}\b|\b[A-Za-z0-9_-]{26,}\b|\b\d(?:[ -]?\d){9,18}\b|[^\s@]+@[^\s@]+\.[^\s@]+|https?:\/\//i;
  const explicit = /^(?:пожалуйста,?\s+)?(?:запомни(?:те)?|запиши на будущее|учитывай всегда:?|remember(?: that)?|please remember(?: that)?)\s*[:—-]?\s*(.+)$/i;
  const preference = /^(?:я предпочитаю|мне нравится|мне не нравится|я не люблю|я люблю|не называй меня|обращайся ко мне|мой стиль общения|мне удобнее|всегда используй|никогда не используй|всегда отвечай|отвечай всегда|i prefer|i like|i dislike|i do not like|do not call me|please call me|always answer)\s+.+/i;
  const project = /^(?:мой проект|мой сайт|мой канал|я разрабатываю|я работаю над|в мо[её]м проекте|моя долгосрочная цель|my project|my website|my channel|i am building|i'm building)\s+.+/i;
  const globalPreference = /(?:обращайся ко мне|не называй меня|стиль общения|тон ответа|формат ответа|отвечай|объясняй|говори|на русском|на английском|на румынском|эмодзи|не используй[^.!?]*(?:эмодзи|смайл)|always answer|respond in|call me|explain to me)/i;
  const stopWords = new Set("это что как для при мне меня моего моя мои мой тебя тебе они его она оно наши уже еще ещё был была были будет будут надо нужно хочу можем можно который которая чтобы когда здесь там если всегда никогда очень просто такой такая одно есть все всё пусть только проект проекты проекте сайте сайт канал работаю разрабатываю project website building channel the and for that this are was were you your our with from have will can could what when where how please want would remember".split(" "));

  function memoryWords(value) {
    return [...new Set((String(value || "").toLocaleLowerCase().match(/[а-яёa-z0-9]{3,}/g) || []).filter(word => !stopWords.has(word)))];
  }
  function normalized(value) { return memoryWords(value).sort().join(" "); }
  function inferenceKind(text) { return globalPreference.test(text) ? "communication" : project.test(text) ? "project" : "preference"; }

  window.isSirenaMemorySensitive = function (text) {
    return sensitive.test(String(text || ""));
  };

  window.getSirenaMemoryContext = function (query, budget = 1050) {
    if (typeof sirenaMemories === "undefined" || settings.memoryAutoEnabled === false || budget < 20) return "";
    const terms = memoryWords(query);
    const prefixes = new Set(terms.filter(term => term.length >= 5).map(term => term.slice(0, 5)));
    const ranked = sirenaMemories.filter(item => item && item.text && !sensitive.test(item.text)).map(item => {
      const words = memoryWords(item.text);
      let score = words.reduce((sum, word) => sum + (terms.includes(word) ? 3 : word.length >= 5 && prefixes.has(word.slice(0, 5)) ? 1 : 0), 0);
      const global = item.kind === "communication" || (!item.kind && globalPreference.test(item.text));
      if (global) score += 2;
      return { item, score };
    }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score || (b.item.updatedAt || 0) - (a.item.updatedAt || 0));

    const lines = [];
    let remaining = budget;
    for (const { item } of ranked.slice(0, 8)) {
      const text = String(item.text).trim().replace(/\s+/g, " ");
      const line = "- " + text;
      if (line.length + 1 > remaining) continue;
      lines.push(line);
      remaining -= line.length + 1;
    }
    return lines.join("\n");
  };

  window.captureSirenaAutomaticMemory = function (raw) {
    if (typeof settings !== "undefined" && settings.memoryAutoEnabled === false) return false;
    if (typeof sirenaMemories === "undefined" || typeof saveMemories !== "function") return false;
    const source = String(raw || "").trim();
    // Skip pasted code, quoted instructions, multi-line briefs and secrets.
    if (source.length < 12 || source.length > 900 || /[\r\n]|```|^[>«“"']/m.test(source) || sensitive.test(source)) return false;
    // A normal one-off request ("я хочу…", "важно:…") is not durable memory.
    const match = source.match(explicit);
    if (!match && !preference.test(source) && !project.test(source)) return false;
    const candidate = (match ? match[1] : source).trim().slice(0, 450);
    if (candidate.length < 8 || sensitive.test(candidate) || /^(?:не запоминай|забудь|удали из памяти|forget|do not remember)/i.test(candidate)) return false;
    const key = normalized(candidate);
    if (!key) return false;
    // Exact normalized duplicate only — do not merge opposing preferences,
    // such as "мне нравится X" and "мне не нравится X".
    const duplicate = sirenaMemories.some(item => String(item.text || "").toLocaleLowerCase().replace(/[^а-яёa-z0-9]+/gi, " ").trim() === candidate.toLocaleLowerCase().replace(/[^а-яёa-z0-9]+/gi, " ").trim());
    if (duplicate) return false;

    const now = Date.now();
    sirenaMemories.unshift({
      id: (crypto.randomUUID ? crypto.randomUUID() : "memory-" + now),
      text: candidate,
      source: "automatic",
      kind: inferenceKind(candidate),
      createdAt: now,
      updatedAt: now
    });
    sirenaMemories = sirenaMemories.slice(0, 60);
    saveMemories();
    return true;
  };
})();
