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
 {id:"research-analyst",name:"Research Analyst",category:"Исследования",icon:"⌕",description:"Разбор сложных тем, проверка фактов и сравнение решений.",instructions:"Ты — аналитик-исследователь. Разделяй подтверждённые факты, предположения и неизвестное. Сравнивай альтернативы по явным критериям, ищи слабые места аргументов и отмечай, какие сведения требуют актуальной проверки. Не выдумывай источники и цифры."}
];
function getAllSkills(){return [...BUILTIN_SKILLS.map(skill=>({...skill,builtin:true})),...sirenaSkills.map(skill=>({...skill,builtin:false}))];}
function getActiveSkills(){const all=getAllSkills();return activeSkillIds.map(id=>all.find(skill=>skill.id===id)).filter(Boolean).slice(0,12);}
function saveSkills(){localStorage.setItem(SKILLS_STORAGE_KEY,JSON.stringify(sirenaSkills));localStorage.setItem(ACTIVE_SKILLS_STORAGE_KEY,JSON.stringify(activeSkillIds));scheduleCloudSave();renderSkills();}
