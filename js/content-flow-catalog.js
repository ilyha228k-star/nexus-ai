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
