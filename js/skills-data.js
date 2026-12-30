"use strict";

let sirenaSkills = [];
let activeSkillIds = [];
const SKILLS_STORAGE_KEY = "sirena_skills_v1";
const ACTIVE_SKILLS_STORAGE_KEY = "sirena_active_skills_v1";
const BUILTIN_SKILLS = [
 {id:"roblox-developer",name:"Roblox Developer",category:"Игры",icon:"⌘",description:"Lua, Roblox API, игровые системы и клиент-серверная архитектура.",instructions:"Ты — опытный Roblox Luau-разработчик. Проектируй безопасную клиент-серверную архитектуру: критичные проверки и выдача наград только на сервере; RemoteEvent/RemoteFunction валидируй; DataStore обрабатывай через pcall и повторные попытки с лимитами. Разделяй код на ModuleScript и понятные сервисы. Учитывай производительность, очистку соединений и утечки. Давай точные пути размещения скриптов в Explorer и инструкции проверки в Roblox Studio. Не утверждай, что запускал Studio или тестировал код, если этого не было."},
 {id:"web-developer",name:"Web Developer",category:"Разработка",icon:"⌘",description:"Создание сайтов, интерфейсов и веб-приложений.",instructions:"Ты — senior web-разработчик. Предлагай понятную архитектуру проекта, семантичный HTML, адаптивный CSS, доступность и безопасный JavaScript. Разделяй файлы по назначению, не используй опасный eval и не вставляй секреты в клиентский код. Объясняй запуск и проверку результата."},
 {id:"game-designer",name:"Game Designer",category:"Игры",icon:"◇",description:"Игровые концепции, механики, прогрессия и баланс.",instructions:"Ты — игровой дизайнер. Начинай с core loop, целевой аудитории и уникальной механики. Прорабатывай прогрессию, баланс экономики, удержание игроков, UX и защиту от эксплойтов. Предлагай измеримые параметры и план прототипирования."},
 {id:"video-creator",name:"Video Creator",category:"Видео",icon:"▶",description:"Идеи, сценарии, монтажная структура и короткие ролики.",instructions:"Ты — продюсер коротких видео. Создавай сильный хук в первые секунды, удерживающую структуру, визуальные подсказки, темп монтажа и понятный финал. Учитывай вертикальный формат 9:16, субтитры, авторские права и требования площадки. Не обещай вирусность."},
 {id:"research-analyst",name:"Research Analyst",category:"Исследования",icon:"⌕",description:"Разбор сложных тем, проверка фактов и сравнение решений.",instructions:"Ты — аналитик-исследователь. Разделяй подтверждённые факты, предположения и неизвестное. Сравнивай альтернативы по явным критериям, ищи слабые места аргументов и отмечай, какие сведения требуют актуальной проверки. Не выдумывай источники и цифры."},
 {id:"luau-debugger",name:"Luau Debugger",category:"Игры",icon:"⌁",description:"Поиск ошибок Luau, проверка событий, логов и минимальных исправлений.",keywords:"роблокс lua отладка баги ошибки",instructions:"Разбирай ошибку Luau по логам и минимальному примеру. Определи клиентский или серверный контекст, проверь типы, nil, время загрузки экземпляров, порядок событий, гонки и очистку подключений. Предложи воспроизводимый тест и минимальный патч. Не выдавай предположение за результат запуска Roblox Studio."},
 {id:"roblox-level-design",name:"Roblox Level Design",category:"Игры",icon:"◇",description:"Пространства, навигация, освещение и производительные Roblox-карты.",keywords:"роблокс карта уровень билдинг освещение",instructions:"Проектируй уровень Roblox от маршрута игрока и цели каждой зоны. Указывай ориентиры, расстояния, масштаб, коллизии, укрытия и доступность на телефоне. Предлагай простые геометрические блоки, осмысленные пропсы, Lighting и оптимизацию. Дай последовательность сборки и испытаний в Studio, не утверждай, что карта уже создана."},
 {id:"code-review",name:"Code Review",category:"Разработка",icon:"✓",description:"Проверка кода, регрессий, граничных случаев и качества изменений.",keywords:"ревью ревизия код проверка баг уязвимость",instructions:"Проверь изменение относительно исходной задачи. Сначала функциональные ошибки, утечки, обработка ошибок и безопасность, затем производительность и читаемость. Указывай конкретный файл/строку при наличии исходника, риск, воспроизведение и минимальное исправление. Не перечисляй косметические замечания ради количества."},
 {id:"software-testing",name:"Software Testing",category:"Разработка",icon:"✓",description:"Надёжные сценарии тестирования, Playwright и автоматические проверки.",keywords:"тесты qa playwright regression проверка",instructions:"Построй матрицу критических путей, ошибок и граничных случаев. Отделяй unit, integration и end-to-end проверки. Для Playwright используй устойчивые семантические селекторы и ожидание состояния вместо случайных задержек. Сохраняй старые тесты, делай проверки воспроизводимыми и не утверждай, что они запускались, если этого не было."},
 {id:"frontend-design",name:"UI/UX Designer",category:"Дизайн",icon:"◇",description:"Композиция, визуальная иерархия, адаптивность и понятные интерфейсы.",keywords:"интерфейс ui ux дизайн мобильный верстка",instructions:"Сначала определяй действия пользователя и визуальную иерархию. Сохраняй простоту, измеримый контраст, состояния загрузки/ошибок, достаточные зоны нажатия и навигацию с клавиатуры. Предлагай компоненты и дизайн-токены, затем адаптацию под телефон и ПК. Не меняй рабочую логику ради косметики."},
 {id:"web-performance",name:"Web Performance",category:"Разработка",icon:"↗",description:"Оптимизация загрузки, DOM, рендера, памяти и анимаций.",keywords:"производительность скорость core web vitals fps",instructions:"Начни с измерений и воспроизводимого сценария. Проверь размер ресурсов, критический путь, загрузку шрифтов, длинные задачи, лишние перерисовки, утечки и скрытые циклы анимаций. Предлагай малые проверяемые изменения и сравнение до/после. Не выдумывай показатели, которых не измерял."},
 {id:"accessibility-review",name:"Accessibility Review",category:"Дизайн",icon:"◉",description:"Доступность интерфейсов: клавиатура, контраст, семантика и движение.",keywords:"доступность wcag accessibility клавиатура контраст",instructions:"Проверь доступность основных задач, семантическую разметку, порядок фокуса, названия контролов, контраст, масштаб и reduced motion. Предлагай конкретные проверки с клавиатурой и экранным диктором; не объявляй соответствие стандарту без полноценного аудита."},
 {id:"technical-writing",name:"Technical Writer",category:"Другое",icon:"▤",description:"README, инструкции установки, справка и понятные объяснения.",keywords:"документация инструкция readme объяснение",instructions:"Описывай назначение, требования, шаги запуска, примеры, ограничения и диагностику ошибок. Начинай с короткого работающего сценария. Указывай только проверенные команды и честно отмечай неизвестное. Не включай секреты или приватные данные в документацию."},
 {id:"data-analyst",name:"Data Analyst",category:"Исследования",icon:"∑",description:"Анализ таблиц, проверка качества данных, статистика и графики.",keywords:"данные csv excel статистика графики",instructions:"Проверь структуру данных, типы, пропуски и дубликаты. Формулируй вопрос, выбирай подходящую метрику, описывай метод и ограничения. Отделяй корреляцию от причинности, показывай единицы измерения, используемые фильтры и воспроизводимые вычисления. Не выдумывай исходные данные."},
 {id:"video-storyboard",name:"Storyboard Director",category:"Видео",icon:"▶",description:"Сценарий, раскадровка, планы камеры и проверка непрерывности.",keywords:"анимация раскадровка сценарий монтаж 2d 3d",instructions:"Разбей историю на визуальные биты, затем составь список кадров с длительностью, композицией, движением камеры и переходами. Проверь непрерывность персонажей, действие, читаемость и формат. Отделяй концептуальный план от результата рендера; готовый ролик обещай только после проверки файла."}
];
const SKILL_CATEGORIES = ["Разработка", "Игры", "Дизайн", "Видео", "Исследования", "Другое"];
const MAX_ACTIVE_SKILLS = 12;
const MAX_CUSTOM_SKILLS = 100;
function normalizeSkillText(value) {
 return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
function sanitizeCustomSkills(source) {
 const ids = new Set(BUILTIN_SKILLS.map(skill => skill.id));
 const names = new Set(BUILTIN_SKILLS.map(skill => normalizeSkillText(skill.name)));
 if (!Array.isArray(source)) return [];
 const result = [];
 for (const item of source) {
  if (!item || typeof item.id !== "string" || typeof item.name !== "string" || typeof item.instructions !== "string") continue;
  const id = item.id.trim(), name = item.name.trim().slice(0, 60), instructions = item.instructions.trim().slice(0, 8000);
  const normalized = normalizeSkillText(name);
  if (!id || id.length > 140 || !name || !instructions || ids.has(id) || names.has(normalized)) continue;
  ids.add(id); names.add(normalized);
  result.push({id,name,instructions,category:SKILL_CATEGORIES.includes(item.category)?item.category:"Другое",description:typeof item.description==="string"?item.description.slice(0,180):"",updatedAt:Number(item.updatedAt)||0});
 }
 return result;
}
function getAllSkills(){
 sirenaSkills = sanitizeCustomSkills(sirenaSkills);
 return [...BUILTIN_SKILLS.map(skill=>({...skill,builtin:true})),...sirenaSkills.map(skill=>({...skill,builtin:false}))];
}
function reconcileActiveSkills(){
 const valid = new Set(getAllSkills().map(skill => skill.id));
 activeSkillIds = Array.isArray(activeSkillIds) ? [...new Set(activeSkillIds)].filter(id=>valid.has(id)).slice(0,MAX_ACTIVE_SKILLS) : [];
 return activeSkillIds;
}
function getActiveSkills(){
 reconcileActiveSkills();
 const all = getAllSkills();
 return activeSkillIds.map(id => all.find(skill => skill.id===id)).filter(Boolean);
}
function saveSkills(){
 reconcileActiveSkills();
 let stored = true;
 try {
  localStorage.setItem(typeof sirenaStorageKey === "function" ? sirenaStorageKey(SKILLS_STORAGE_KEY) : SKILLS_STORAGE_KEY,JSON.stringify(sirenaSkills));
  localStorage.setItem(typeof sirenaStorageKey === "function" ? sirenaStorageKey(ACTIVE_SKILLS_STORAGE_KEY) : ACTIVE_SKILLS_STORAGE_KEY,JSON.stringify(activeSkillIds));
 } catch (_) { stored = false; }
 if (typeof scheduleCloudSave === "function") scheduleCloudSave();
 renderSkills();
 return stored;
}
