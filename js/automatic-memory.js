/* SIRENA automatic memory — conservative, user-statement based extraction. */
(function () {
  "use strict";
  const sensitive = /password|парол|код\s*из\s*смс|паспорт|номер\s*карты|банковск|адрес\s*проживан|диагноз|болезн|лекарств|медицин|сексуал|религи|политическ/i;
  const patterns = [
    /(?:запомни|запиши на будущее|важно:|учитывай всегда:?)\s*([^.!?\n]{8,500})/i,
    /(?:я предпочитаю|мне нравится|мне не нравится|я не люблю|я люблю|не называй меня|обращайся ко мне|мой стиль общения|мне удобнее)\s+([^.!?\n]{8,450})/i,
    /(?:мой проект|мой сайт|мой канал|я разрабатываю|я работаю над|в моём проекте|в моем проекте)\s+([^.!?\n]{8,450})/i,
    /(?:всегда используй|никогда не используй|не используй|не делай|в дальнейшем|в будущем|моя цель|для меня важно|я хочу|мне важно|сейчас я работаю над)\s+([^.!?\n]{8,450})/i
  ];
  window.captureSirenaAutomaticMemory = function (raw) {
    if (typeof settings !== "undefined" && settings.memoryAutoEnabled === false) return;
    if (typeof sirenaMemories === "undefined" || typeof saveMemories !== "function") return;
    const source = String(raw || "").replace(/\s+/g, " ").trim();
    if (source.length < 12 || source.length > 1800 || sensitive.test(source)) return;
    let candidate = "";
    for (const pattern of patterns) {
      const match = source.match(pattern);
      if (match) { candidate = match[0].trim(); break; }
    }
    if (!candidate) return;
    candidate = candidate.replace(/^(?:запомни|запиши на будущее|важно:|учитывай всегда:?)/i, "").trim();
    if (candidate.length < 8 || sensitive.test(candidate)) return;
    const normalized = candidate.toLocaleLowerCase().replace(/[^а-яёa-z0-9]+/gi, " ").trim();
    const duplicate = sirenaMemories.find(item => {
      const existing = String(item.text || "").toLocaleLowerCase().replace(/[^а-яёa-z0-9]+/gi, " ").trim();
      return existing === normalized || existing.includes(normalized) || normalized.includes(existing);
    });
    if (duplicate) {
      duplicate.updatedAt = Date.now();
      saveMemories();
      return;
    }
    sirenaMemories.unshift({
      id: (crypto.randomUUID ? crypto.randomUUID() : "memory-" + Date.now()),
      text: candidate.slice(0, 700),
      source: "automatic",
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    sirenaMemories = sirenaMemories.slice(0, 60);
    saveMemories();
  };
})();