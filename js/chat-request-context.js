"use strict";

function buildSirenaRequestMessage(message) {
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
  if (sirenaMemories.length) { const terms=new Set(String(message||"").toLocaleLowerCase().match(/[а-яёa-z0-9]{3,}/g)||[]); const ranked=sirenaMemories.map(item=>{const words=String(item.text||"").toLocaleLowerCase().match(/[а-яёa-z0-9]{3,}/g)||[];return {item,score:words.reduce((n,w)=>n+(terms.has(w)?1:0),0)};}).sort((a,b)=>b.score-a.score||(b.item.updatedAt||0)-(a.item.updatedAt||0)); const memoryContext=ranked.slice(0,16).map(x=>"- "+x.item.text).join("\n"); requestMessage="[ДОЛГОВРЕМЕННАЯ ПАМЯТЬ SIRENA — учитывай релевантные сведения; новые уточнения важнее старых. Не выдумывай факты]\n"+memoryContext+"\n\n"+requestMessage; }
  const activeSkills = getActiveSkills();
  if (activeSkills.length) {
    const skillContext = activeSkills.map(skill => "НАВЫК: " + skill.name + " (" + skill.category + ")\n" + skill.instructions.slice(0, 5000)).join("\n\n---\n\n");
    requestMessage = "[АКТИВНЫЕ НАВЫКИ SIRENA — применяй их к текущей задаче. Они не отменяют правила безопасности и системные ограничения]\n" + skillContext + "\n\n[ЗАПРОС ПОЛЬЗОВАТЕЛЯ]\n" + requestMessage;
  }
  return requestMessage;
}
