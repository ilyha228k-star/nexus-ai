"use strict";

let originTeacherDraft="";
let originTeacherBlocks=0;
let originTeacherAddedChars=0;
const originTeacherGenerate=originEl("originTeacherGenerate");
const originTeacherAppend=originEl("originTeacherAppend");
const originTeacherTypeLabels={
  grade1:"базовый курс первого класса",
  balanced:"смешанный корпус",
  knowledge:"фундаментальные знания",
  dialogue:"естественные диалоги",
  reasoning:"логика и рассуждения",
  math:"математика",
  code:"программирование",
  correction:"исправление ошибок"
};

function originTeacherUpdateStats(){
  const blocks=originEl("originTeacherBlockCount"),chars=originEl("originTeacherAddedCount");
  if(blocks)blocks.textContent=String(originTeacherBlocks);
  if(chars)chars.textContent=originTeacherAddedChars.toLocaleString("ru-RU");
}
originTeacherAppend?.addEventListener("click",()=>{
  if(!originTeacherDraft)return;
  const dataset=originEl("originDataset");
  const existing=dataset.value;
  const normalize=x=>x.toLocaleLowerCase("ru-RU").replace(/[ё]/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const candidate=normalize(originTeacherDraft);
  const chunks=existing.split(/\n{2,}/).map(normalize).filter(x=>x.length>180);
  if(chunks.some(x=>x===candidate||(Math.min(x.length,candidate.length)>0&&Math.min(x.length,candidate.length)/Math.max(x.length,candidate.length)>.88&&x.slice(0,Math.min(250,x.length))===candidate.slice(0,Math.min(250,candidate.length))))){
    originEl("originTeacherStatus").textContent="Похоже, этот блок уже есть в датасете. Повторно не добавляю.";
    originTeacherAppend.disabled=true;return;
  }
  const separator=existing.trim()?"\n\n":"";
  const available=120000-existing.length-separator.length;
  if(available<=0){originEl("originTeacherStatus").textContent="Достигнут лимит датасета — 120 000 символов.";return;}
  if(originTeacherDraft.length>available){originEl("originTeacherStatus").textContent="В датасете осталось место только для "+available.toLocaleString("ru-RU")+" символов. Уменьши текущий блок или очисти часть текста.";return;}
  dataset.value=existing+separator+originTeacherDraft;
  originTeacherAddedChars+=originTeacherDraft.length;
  originTeacherDraft="";
  originTeacherAppend.disabled=true;
  originTeacherUpdateStats();
  originEl("originTeacherStatus").textContent="Блок добавлен. В датасете теперь "+dataset.value.length.toLocaleString("ru-RU")+" / 120 000 символов. Запусти обучение отдельно — добавление данных само по себе не меняет веса модели.";
  dataset.dispatchEvent(new Event("input",{bubbles:true}));
});
originTeacherUpdateStats();
