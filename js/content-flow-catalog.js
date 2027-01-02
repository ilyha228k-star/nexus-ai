"use strict";

// The fifth field is the original stable artwork number (not catalog position).
const SIRENA_CONTENT_FLOW_STYLES = [
 ["Roblox Story Shorts","story","STORY","Оригинальные блочные герои, сюжетные повороты, юмор и истории симпатии.",1],
 ["POV Story Shorts","story","POV","История глазами героя в 2D или 3D, включая короткие сюжеты с выбором.",2],
 ["2D Cartoon Animation","2d","2D CARTOON","Цельные рисованные персонажи, живое действие и выразительные контуры.",3],
 ["Toon Stories","story","ANIMATION","Простые комедийные мульт-истории с узнаваемыми героями и реакциями.",10],
 ["Motivational Stick Figures","story","MINIMAL","Линейные человечки, визуальные метафоры, контраст решений и сильная мысль.",11],
 ["3D Explainer","3d","EXPLAINER","Объёмное объяснение работы предметов, внутренние механизмы и разрезы.",13],
 ["3D Render Animation","3d","3D RENDER","Эстетичная 3D-визуализация: материалы, свет, плавные циклы и предметные ракурсы.",15],
 ["Geo Explainer","3d","GEOGRAPHY","Карты, границы, маршруты и понятные переходы от общего к частному.",18],
 ["Ricks Clips Style","3d","2D / 3D","Короткие факты: оригинальные плоские персонажи в объёмном окружении.",19],
 ["Kinetic Typography","motion","TYPE","Читаемый текст, ритмичные смысловые акценты и движение типографики.",32],
 ["SaaS / Keynote Motion","commercial","MOTION DESIGN","Презентации интерфейса, графика продукта и раскрытие оригинальных логотипов.",33],
 ["App Promos","commercial","APP PROMO","Промо приложений с читаемыми экранами, действием и результатом.",35],
];

// Merged selections resolve to their surviving card. Removed styles safely become Auto
// in a chooser; historical explicit job/style names remain valid in the old renderer.
const SIRENA_STYLE_ALIASES=Object.freeze({
 "Roblox Crush Animation":"Roblox Story Shorts",
 "First-person Story":"POV Story Shorts",
 "Ultra-realistic 3D Explainer":"3D Explainer",
 "3D Cutaway":"3D Explainer",
 "Product Ads":"3D Render Animation",
 "Viral Explainer V2":"Ricks Clips Style",
 "2D Meets 3D":"Ricks Clips Style",
 "Logo Reveals":"SaaS / Keynote Motion"
});
function sirenaContentCanonicalStyle(name){
 if(typeof name!=="string")return null;
 const canonical=Object.hasOwn(SIRENA_STYLE_ALIASES,name)?SIRENA_STYLE_ALIASES[name]:name;
 return SIRENA_CONTENT_FLOW_STYLES.some(row=>row[0]===canonical)?canonical:null;
}

// Narrow, reproducible example inputs. These are not prerecorded videos:
// the user can edit after explicit insertion and choose whether to run.
// Most paths were verified with mocked model JSON and actual local frames.
const SIRENA_CONTENT_FLOW_EXAMPLES=Object.freeze(Object.fromEntries([
 ["Roblox Story Shorts","Two players pass a book in a park.","frames","Передача книги: локальные 3D-кадры, тестовый план."],
 ["POV Story Shorts","3D POV: нажимаю выключатель, включается лампа в офисе.","frames","Нажатие кнопки и свет: локальные 3D-кадры, тестовый план."],
 ["2D Cartoon Animation","Пеликан смотрит на прыгающий мяч и радуется на улице.","frames","Мяч и реакция: локальные 2D-кадры, тестовый план."],
 ["Toon Stories","На голову человека падает шляпа.","frames","Шляпа и реакция: локальные 3D-кадры, тестовый план."],
 ["Motivational Stick Figures","A stick figure takes two small steps and celebrates.","component","Проверен компонент персонажа; генерация целого ролика экспериментальная."],
 ["3D Explainer","Покажи как работает ручной поршневой водяной насос в разрезе.","frames","Условный разрез насоса: локальные 3D-кадры, тестовый план."],
 ["3D Render Animation","Пять цветных шариков катятся по замкнутой круглой дорожке в зацикленной залипательной анимации.","frames","Локальные 3D-кадры, проверен стык цикла; тестовый план."],
 ["Geo Explainer","Маршрут: Кишинёв → Париж","local","Локальные геоданные без AI. Расстояние по прямой, не дорожный маршрут."],
 ["Ricks Clips Style","Человек машет рукой на улице.","frames","Плоский герой в 3D-сцене: локальные кадры, тестовый план."],
 ["Kinetic Typography",'Show exactly "Make room." then "Think further." in a bold typography animation.',"export","Проверен локальный MP4, тестовый план модели."],
 ["SaaS / Keynote Motion","Screen “Choose a plan”, tap “Basic”, screen “Review”, tap “Confirm”, result “Done”.","frames","Два нажатия и три состояния: локальные 2D-кадры, тестовый план."],
 ["App Promos","Экран «Задачи», нажми «Далее», экран «Проверка», нажми «Ок», результат «Готово».","export","Проверен локальный MP4 с двумя нажатиями, тестовый план модели."]
].map(([style,prompt,proof,note])=>[style,Object.freeze({prompt,proof,note,duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:proof==="local"})])));
// Keep the component-only fallback honest on builds that lack the newer
// exact two-character progress family. The same UI can expose the tested
// example once its actual intent function is present.
const SIRENA_STICK_PROGRESS_EXAMPLE=Object.freeze({
 prompt:"Два схематичных человечка строят башню: один медлит, второй складывает два кубика.",
 proof:"frames",note:"Сравнение двух действий и опора кубиков: локальные 2D-кадры, тестовый план.",
 duration:"5 секунд",format:"9:16",quality:"auto",voice:false,captions:false
});
function sirenaContentFlowExample(style){
 if(style==="Motivational Stick Figures"&&typeof sirenaStickProgressIntent==="function"&&sirenaStickProgressIntent({style,idea:SIRENA_STICK_PROGRESS_EXAMPLE.prompt,duration:SIRENA_STICK_PROGRESS_EXAMPLE.duration},5))
  return SIRENA_STICK_PROGRESS_EXAMPLE;
 return Object.hasOwn(SIRENA_CONTENT_FLOW_EXAMPLES,style)?SIRENA_CONTENT_FLOW_EXAMPLES[style]:null;
}
