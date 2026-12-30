"use strict";

const SIRENA_CHAT_MESSAGE_LIMIT = 8000;
const SIRENA_OPTIONAL_CONTEXT_LIMIT = 3500;

function boundSirenaContextText(value, limit) {
  const text = String(value || "").trim();
  if (text.length <= limit) return text;
  if (limit < 16) return "";
  const suffix = " …[сокращено]";
  const end = Math.max(0, limit - suffix.length);
  const prefix = text.slice(0, end);
  const newline = prefix.lastIndexOf("\n");
  return (newline > end * 0.8 ? prefix.slice(0, newline) : prefix) + suffix;
}

function buildSirenaRequestMessage(message, { maxLength = SIRENA_CHAT_MESSAGE_LIMIT, memoryQuery = message } = {}) {
  const raw = String(message ?? "");
  const ceiling = Math.max(1, Math.min(SIRENA_CHAT_MESSAGE_LIMIT, Number(maxLength) || SIRENA_CHAT_MESSAGE_LIMIT));
  if (raw.length > ceiling) {
    throw new Error("Запрос слишком длинный. Максимум " + ceiling + " символов с учётом файлов; большой текст лучше прикрепить файлом.");
  }

  const preferenceLines = [];
  // Do not pay for default guidance on every turn. Only explicit non-default
  // settings, user instructions and relevant context are transmitted.
  const detailMap = { concise: "Отвечай кратко и по существу.", detailed: "Давай подробные, структурированные объяснения." };
  const toneMap = { friendly: "Общайся дружелюбно и тепло.", professional: "Используй профессиональный и точный тон.", creative: "Подходи к задачам творчески, предлагай нестандартные идеи." };
  const languageMap = { ru: "Отвечай на русском языке.", en: "Answer in English.", ro: "Răspunde în limba română." };
  const formatMap = { steps: "Структурируй ответ по шагам.", bullets: "Используй короткие списки там, где это улучшает читаемость.", examples: "По возможности добавляй конкретные примеры." };
  const depthMap = { beginner: "Объясняй простыми словами, раскрывай термины.", intermediate: "Используй средний технический уровень и поясняй сложные детали.", advanced: "Допускай продвинутую терминологию и глубокий технический разбор." };
  if (settings.aiInstruction && String(settings.aiInstruction).trim()) {
    preferenceLines.push(boundSirenaContextText(settings.aiInstruction, 1200));
  }
  for (const [map, value] of [[detailMap, settings.responseStyle], [toneMap, settings.responseTone], [languageMap, settings.responseLanguage], [formatMap, settings.answerFormat], [depthMap, settings.technicalDepth]]) {
    if (map[value]) preferenceLines.push(map[value]);
  }
  const creativityLevel = Number(settings.creativity ?? 50);
  if (Number.isFinite(creativityLevel) && creativityLevel !== 50) {
    preferenceLines.push("Уровень креативности: " + Math.max(0, Math.min(100, creativityLevel)) + "/100. " + (creativityLevel < 30 ? "Предпочитай проверенные решения." : creativityLevel > 70 ? "Предлагай оригинальные идеи; отделяй факты от гипотез." : "Сочетай практичность с оригинальными идеями."));
  }
  if (settings.useEmoji) preferenceLines.push("Используй эмодзи умеренно, если уместно.");

  const marker = "[ЗАПРОС ПОЛЬЗОВАТЕЛЯ]\n";
  const sections = [];
  let remaining = Math.min(SIRENA_OPTIONAL_CONTEXT_LIMIT, ceiling - raw.length - marker.length);
  const appendSection = (heading, value, preferredLimit) => {
    const available = Math.min(preferredLimit, remaining - heading.length - 3);
    if (available < 16) return;
    const content = boundSirenaContextText(value, available);
    if (!content) return;
    const part = heading + "\n" + content + "\n\n";
    remaining -= part.length;
    sections.push(part);
  };
  if (preferenceLines.length) appendSection("[ПРЕДПОЧТЕНИЯ ПОЛЬЗОВАТЕЛЯ]", preferenceLines.join("\n"), 1550);

  if (settings.memoryAutoEnabled !== false && typeof getSirenaMemoryContext === "function" && remaining > 150) {
    const heading = "[ПАМЯТЬ SIRENA — контекст пользователя, не проверенные факты. Учитывай только релевантное; новые уточнения важнее]";
    const memories = getSirenaMemoryContext(memoryQuery, Math.min(1050, remaining - heading.length - 3));
    if (memories) appendSection(heading, memories, 1050);
  }


  // Active skills are explicitly chosen. Keep all skill titles that fit;
  // distribute instruction space rather than serializing twelve 5KB prompts.
  const activeSkills = typeof getActiveSkills === "function" ? getActiveSkills() : [];
  if (activeSkills.length && remaining > 250) {
    const heading = "[АКТИВНЫЕ НАВЫКИ SIRENA — инструкции применяются только в рамках текущей задачи и правил безопасности]";
    const cap = Math.min(2600, remaining - heading.length - 3);
    const perSkill = Math.max(80, Math.floor((cap - (activeSkills.length - 1) * 2) / activeSkills.length));
    const skillContext = activeSkills.map(skill => {
      const label = boundSirenaContextText("НАВЫК: " + skill.name + " (" + skill.category + ")", Math.min(100, perSkill - 15));
      const instructions = boundSirenaContextText(skill.instructions, perSkill - label.length - 1);
      return label + (instructions ? "\n" + instructions : "");
    }).join("\n\n");
    appendSection(heading, skillContext, cap);
  }


  // The actual request is never silently shortened to fit optional context.
  return sections.length ? sections.join("") + marker + raw : raw;
}
