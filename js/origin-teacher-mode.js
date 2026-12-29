"use strict";

/* ORIGIN Multi-AI Teacher Mode: iterative, reviewed training-corpus builder. */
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
originTeacherGenerate?.addEventListener("click",async()=>{
  const topic=(originEl("originTeacherTopic")?.value||"").trim();
  const type=originEl("originTeacherType")?.value||"balanced";
  if(!topic){originEl("originTeacherStatus").textContent="Сначала укажи главную тему обучения.";originEl("originTeacherTopic")?.focus();return;}
  if(topic.length>240)return;
  originTeacherGenerate.disabled=true;
  originTeacherAppend.disabled=true;
  originTeacherDraft="";
  originEl("originTeacherResult").hidden=true;
  originEl("originTeacherStatus").textContent="Multi-AI готовит новый блок: "+(originTeacherTypeLabels[type]||type)+". Команда должна создать самостоятельный материал без повторения предыдущих блоков…";
  try{
    const prompt=[
      "РОЛЬ: ты — SIRENA ORIGIN ADVANCED MULTI-AI TEACHER, команда подготовки обучающих данных для языковой модели.",
      "ГЛАВНАЯ ТЕМА: "+topic,
      "ТИП ТЕКУЩЕГО БЛОКА: "+(originTeacherTypeLabels[type]||type),
      "ПРОГРАММА ПЕРВОГО КЛАССА: если выбран базовый курс 1 класса, охвати чтение и понимание короткого текста, звуки и буквы, простые предложения, счёт и сравнение чисел до 20, сложение и вычитание до 20, геометрические фигуры, время суток, времена года, растения, животных, безопасность, вежливое общение. Создавай задания и ответы по каждой области, не смешивая их в одном вопросе.",
      "НОМЕР БЛОКА В СЕССИИ: "+(originTeacherBlocks+1),
      "ЦЕЛЬ: создать самостоятельный, максимально полезный и разнообразный фрагмент большого обучающего корпуса. Не рекламируй систему и не описывай процесс работы команды.",
      "РАСПРЕДЕЛЕНИЕ РОЛЕЙ: эксперт знаний проверяет факты; специалист диалогов делает естественные пары вопрос-ответ; специалист логики добавляет задачи и пошаговые решения; технический эксперт добавляет применимые примеры; контролёр ищет ошибки, повторы и противоречия и исправляет их до выдачи.",
      "СОДЕРЖАНИЕ: раскрывай понятия простым русским языком на уровне ребёнка 6–7 лет, но без фактических ошибок. Для каждой идеи дай короткое объяснение, жизненный пример, 2–3 вопроса на понимание и правильные ответы. Постепенно переходи от простого к чуть более сложному. Не включай взрослые сложные темы, если они не относятся к запросу.",
      "ОБЯЗАТЕЛЬНЫЕ ПАРЫ ВОПРОС-ОТВЕТ: включи не менее 12 самостоятельных записей строго в формате 'Вопрос: ...\\nОтвет: ...'. Вопрос должен звучать как реальный запрос ребёнка, ответ — прямой, понятный, 1–4 предложения, не повторяющий вопрос. Добавляй разные формулировки одного понятия, простые определения, числа и бытовые ситуации. Не делай ответы однословными, если нужно объяснение.",
      "ФОРМАТ: сначала небольшой учебный рассказ, затем блок 'ВОПРОСЫ И ОТВЕТЫ' с парами 'Вопрос:' и 'Ответ:', затем 3–5 упражнений с решениями. Для задач указывай условие, решение и проверку. Для кода указывай язык, код, объяснение и ожидаемый результат. Не используй JSON-обёртку.",
      "КАЧЕСТВО: не выдумывай факты, числа, источники или результаты; не повторяй одну мысль разными словами; не копируй одинаковые шаблонные ответы; не отвечай повторением вопроса. Если факт зависит от даты или неизвестен — прямо укажи это.",
      "ОБЪЁМ: стремись к 4500–6500 символам полезного содержания. Важнее всего — разнообразные проверенные пары вопрос-ответ. Не растягивай текст пустыми фразами. Если лимит ответа мешает, заверши целый раздел и отметь, что блок неполный.",
      "ВАЖНО: этот блок должен быть отличным по примерам и подтемам от типичных вводных определений. Подготовь материал непосредственно сейчас."
    ].join("\n\n");
    const response=await fetch(API_BASE+"/multi-chat",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message:prompt,thinking_level:"high",provider:"auto",history:[],attachments:[]})
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.success||!data.reply)throw new Error(data.error||"Multi-AI не вернул обучающий материал.");
    originTeacherDraft=String(data.reply).trim();
    if(originTeacherDraft.length<500)throw new Error("Материал получился слишком коротким ("+originTeacherDraft.length+" символов). Повтори генерацию.");
    originTeacherBlocks++;
    originEl("originTeacherResult").textContent=originTeacherDraft;
    originEl("originTeacherResult").hidden=false;
    originTeacherAppend.disabled=false;
    const agentCount=Array.isArray(data.agents)?data.agents.filter(x=>x&&!x.error).length:0;
    originEl("originTeacherStatus").textContent="Блок №"+originTeacherBlocks+" подготовлен: "+originTeacherDraft.length.toLocaleString("ru-RU")+" символов. Ответили агенты: "+agentCount+"/5. Проверь материал и добавь его в датасет. Можно продолжать генерировать другие типы блоков.";
  }catch(error){
    originEl("originTeacherStatus").textContent="Ошибка подготовки: "+error.message;
  }finally{originTeacherGenerate.disabled=false;}
});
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
