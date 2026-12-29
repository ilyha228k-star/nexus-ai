"use strict";

function buildSirenaContentFlowPrompt(options) {
  const { idea, style, format, duration, voice, captions, references = [] } = options;
  return [
   "[SIRENA ANIMATIONS — CONTENT FLOW]",
   "Пользователь хочет создать готовое видео. Не ограничивайся общими советами: запусти внутренний производственный workflow и используй доступные инструменты команды.",
   "ИДЕЯ: "+idea,
   "ВИЗУАЛЬНЫЙ СТИЛЬ: "+(style||"подбери лучший стиль под идею"),
   "ФОРМАТ КАДРА: "+format,
   "ДЛИТЕЛЬНОСТЬ: "+duration,
   "ОЗВУЧКА: "+(voice?"нужна":"не нужна"),
   "СУБТИТРЫ: "+(captions?"нужны":"не нужны"),
   "РЕФЕРЕНСЫ: "+(references.length?references.join(", "):"не приложены"),
   "",
   "РОЛИ ВНУТРЕННЕЙ КОМАНДЫ: креативный директор, сценарист, режиссёр/оператор, 3D/моушн-разработчик, звукорежиссёр и QA.",
   "ПОРЯДОК РАБОТЫ: сначала короткий film brief, story beats, shot table и visual bible; затем 1–2 style frames/проверка направления и согласование; затем недорогой animatic; только после проверки — финальные сцены, рендер, звук и контроль качества.",
   "Для code-generated cinematic video используй модульные Three.js-сцены и отдельную логику камеры/режиссуры. Не строй весь проект до проверки style frame. Сохраняй детали окружения, свет, погоду и глубину сцены.",
   "Для 3D-рендера вызывай video_render со структурированными данными: objects (box, sphere, cylinder, cone, torus, plane, tree, rock, mountain), camera (fromPosition/toPosition/fromTarget/toTarget/fov), environment (skyColor, horizonColor, fogColor, groundColor, terrain, weather) и lights. Позиции — мировые координаты, rotation/fromRotation/toRotation — радианы. Для движения задавай fromPosition и toPosition; не передавай исполняемый JavaScript. layers оставь для простых 2D-элементов.",
   "Для 3D-рендера вызывай video_render со структурированными данными: objects (box, sphere, cylinder, cone, torus, plane, tree, rock, mountain), camera (fromPosition/toPosition/fromTarget/toTarget/fov), environment (skyColor, fogColor, groundColor, terrain, weather) и lights. Позиции — мировые координаты, rotation/fromRotation/toRotation — радианы. Для движения задавай fromPosition и toPosition; не передавай исполняемый JavaScript. layers оставь для простых 2D-элементов.",
   "Если доступен реальный генератор/рендер — используй его по правилам подтверждения стоимости и покажи готовый файл. Если инструменты рендера недоступны, честно скажи об этом и подготовь исполнимый план/код; никогда не утверждай, что видео уже отрендерено.",
   "Сделай максимум без лишних вопросов. Если критически не хватает одного параметра — задай только один короткий вопрос."
  ].join("\n");
}
