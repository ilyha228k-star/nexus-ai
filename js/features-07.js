"use strict";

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

/* Keep the ORIGIN dataset across page reloads in this browser. */
const ORIGIN_DATASET_STORAGE_KEY="sirena_origin_dataset_v1";
const originDatasetField=originEl("originDataset");
try{
  const savedDataset=localStorage.getItem(ORIGIN_DATASET_STORAGE_KEY);
  if(originDatasetField&&!originDatasetField.value&&savedDataset)originDatasetField.value=savedDataset.slice(0,120000);
}catch(_){}
originDatasetField?.addEventListener("input",()=>{
  try{localStorage.setItem(ORIGIN_DATASET_STORAGE_KEY,originDatasetField.value.slice(0,120000));}
  catch(_){originEl("originTeacherStatus").textContent="Не удалось сохранить датасет локально. Скачай резервную копию текста.";}
});

/* ORIGIN separate page navigation + local model chat */
function originSetTab(viewId){
  const names={originView:"Создать свою ИИ",originModelsView:"Мои модели",originAnalyticsView:"Аналитика",originChatView:"Чат с моей ИИ"};
  document.querySelectorAll("[data-origin-page]").forEach(btn=>btn.classList.toggle("active",btn.dataset.originPage===viewId));
  $("pageName").textContent=names[viewId]||"SIRENA ORIGIN";
}
document.querySelectorAll("[data-origin-page]").forEach(btn=>btn.addEventListener("click",()=>showView(btn.dataset.originPage)));
document.querySelector("[data-origin-exit]")?.addEventListener("click",()=>showView("chatView"));
function originDrawAccuracyChart(){
  const canvas=originEl("originAccuracyChart");if(!canvas)return;
  const c=canvas.getContext("2d"),w=canvas.width,h=canvas.height;c.clearRect(0,0,w,h);
  c.strokeStyle="rgba(140,140,150,.22)";for(let i=1;i<=4;i++){const y=i*h/5;c.beginPath();c.moveTo(42,y);c.lineTo(w-12,y);c.stroke();}
  if(!originHistory.length){c.fillStyle="#999";c.font="17px sans-serif";c.fillText("График появится после обучения",52,h/2);return;}
  const vals=originHistory.map(x=>x.accuracy*100);c.strokeStyle="#a78bfa";c.lineWidth=3;c.beginPath();
  vals.forEach((v,i)=>{const x=42+(w-58)*(vals.length===1?1:i/(vals.length-1)),y=18+(h-42)*(1-v/100);if(i===0)c.moveTo(x,y);else c.lineTo(x,y);});c.stroke();
  c.fillStyle="#999";c.font="11px sans-serif";c.fillText("100%",8,14);c.fillText("0%",8,h-8);
}
function originUpdateInsight(){
  const el=originEl("originInsight");if(!el)return;
  if(!originHistory.length){el.textContent="После обучения здесь появится разбор результатов.";return;}
  const first=originHistory[0],last=originHistory[originHistory.length-1],delta=first.loss-last.loss;
  const verdict=delta>0.01?"Ошибка снизилась — модель усваивает закономерности из датасета.":delta< -0.01?"Ошибка выросла. Попробуй снизить скорость обучения или улучшить датасет.":"Ошибка почти не изменилась. Попробуй другой текст или параметры обучения.";
  el.textContent="Разбор результатов\n• Эпох выполнено: "+originHistory.length+"\n• Изменение Loss: "+(delta>=0?"−":"+")+Math.abs(delta).toFixed(4)+"\n• Текущая точность: "+(last.accuracy*100).toFixed(1)+"%\n• Вывод: "+verdict+"\nВажно: это метрики компактного символьного Transformer, а не оценка большой языковой модели.";
}
function originFindDatasetAnswer(question){
  const raw=originEl("originDataset")?.value||"";
  if(!raw.trim())return null;
  const normalize=value=>value.toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const stop=new Set(["что","это","как","почему","зачем","когда","где","кто","чем","для","или","при","про","мне","можно","такое","такой","такая","будет","есть","ли","а","и","в","на","по","из","у","с","за","от","до","не","мой","моя","мое","расскажи","объясни","скажи"]);
  const terms=value=>normalize(value).split(/\s+/).filter(x=>x.length>1&&!stop.has(x));
  const q=terms(question);if(!q.length)return null;
  const records=[];
  const lines=raw.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const match=lines[i].match(/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:\s*(.+)$/i);
    if(!match)continue;
    let answer="";
    for(let j=i+1;j<lines.length;j++){
      const a=lines[j].match(/^\s*(?:Ответ|Ответ ассистента|A)\s*:\s*(.*)$/i);
      if(a){answer=a[1].trim();for(let k=j+1;k<lines.length&&!/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:/i.test(lines[k]);k++){if(lines[k].trim())answer+="\n"+lines[k].trim();}break;}
      if(/^\s*(?:Вопрос|Вопрос пользователя|Q)\s*:/i.test(lines[j]))break;
    }
    if(answer)records.push({question:match[1].trim(),answer});
  }
  let best=null,bestScore=0;
  const qset=new Set(q);
  for(const record of records){
    const candidate=terms(record.question);if(!candidate.length)continue;
    const overlap=candidate.filter(t=>qset.has(t)).length;
    const precision=overlap/candidate.length,recall=overlap/q.length;
    const exact=normalize(record.question)===normalize(question);
    const score=exact?1:(2*precision*recall/Math.max(.0001,precision+recall));
    if(score>bestScore){bestScore=score;best=record;}
  }
  return best&&bestScore>=.42?{...best,score:bestScore}:null;
}
originEl("originChatSend")?.addEventListener("click",()=>{
  const field=originEl("originChatInput"),feed=originEl("originChatFeed"),message=field.value.trim();
  if(!message)return;
  const empty=feed.querySelector(".origin-chat-empty");if(empty)empty.remove();
  const user=document.createElement("div");user.className="origin-chat-msg user";user.textContent=message;feed.appendChild(user);
  try{
    const match=originFindDatasetAnswer(message);
    const bot=document.createElement("div");bot.className="origin-chat-msg";
    if(match){
      bot.textContent=match.answer+"\n\nИсточник: обучающий датасет SIRENA ORIGIN.";
    }else if(originModel&&window.SirenaOriginEngine){
      const count=Math.max(20,Math.min(300,Number(originEl("originTokens").value)||120));
      const temperature=Math.max(.2,Math.min(2,Number(originEl("originTemperature").value)||.8));
      const generated=window.SirenaOriginEngine.generate(originModel,message,count,temperature);
      const continuation=Array.from(generated).slice(Array.from(message).length).join("").trim();
      bot.textContent=continuation
        ?"В датасете не найден подходящий ответ. Ниже — экспериментальное продолжение маленькой языковой модели, оно может быть бессмысленным:\n"+continuation
        :"Я пока не нашла подходящий ответ. Добавь в Teacher Mode пары вопрос-ответ по этой теме.";
    }else{
      bot.textContent="В датасете пока не найден подходящий ответ. Создай блоки с парами «Вопрос / Ответ» в Teacher Mode. После этого я смогу искать ответы в корпусе; для генерации текста отдельно создай и обучи модель.";
    }
    feed.appendChild(bot);field.value="";
  }catch(error){
    const bot=document.createElement("div");bot.className="origin-chat-msg";
    bot.textContent="Ошибка генерации: "+(error&&error.message?error.message:"неизвестная ошибка");feed.appendChild(bot);
  }
  feed.scrollTop=feed.scrollHeight;
});
originEl("originChatInput")?.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();originEl("originChatSend").click();}});
const originDrawChartBase=originDrawChart;
originDrawChart=function(){originDrawChartBase();originDrawAccuracyChart();originUpdateInsight();};


/* =========================
   SKILLS & PLUGINS
========================= */
let editingSkillId = null;
function setExtensionsTab(tab){
  const selected=tab==="plugins"?"plugins":"skills";
  document.querySelectorAll("[data-extension-tab]").forEach(button=>{const active=button.dataset.extensionTab===selected;button.classList.toggle("active",active);button.setAttribute("aria-selected",String(active));});
  $("skillsPane").classList.toggle("active",selected==="skills");
  $("pluginsPane").classList.toggle("active",selected==="plugins");
}
document.querySelectorAll("[data-extension-tab]").forEach(button=>button.addEventListener("click",()=>setExtensionsTab(button.dataset.extensionTab)));
function renderSkills(){
 const grid=$("skillsGrid");if(!grid)return;
 const validSkillIds=new Set(getAllSkills().map(skill=>skill.id));
 activeSkillIds=activeSkillIds.filter((id,index)=>validSkillIds.has(id)&&activeSkillIds.indexOf(id)===index).slice(0,3);
 const query=($("skillsSearch")?.value||"").trim().toLocaleLowerCase();
 const all=getAllSkills().filter(skill=>(skill.name+" "+skill.category+" "+skill.description).toLocaleLowerCase().includes(query));
 grid.replaceChildren();const count=$("activeSkillsCount");if(count)count.textContent=activeSkillIds.length+" активных навыков";
 if(!all.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Ничего не найдено. Попробуй другой запрос.";grid.appendChild(empty);return;}
 all.forEach(skill=>{
  const active=activeSkillIds.includes(skill.id),card=document.createElement("article");card.className="skill-card"+(active?" active":"");
  const head=document.createElement("div");head.className="skill-card-head";const icon=document.createElement("div");icon.className="skill-card-icon";icon.textContent=skill.icon||"✦";
  const info=document.createElement("div");info.style.minWidth="0";const title=document.createElement("h3");title.textContent=skill.name;const category=document.createElement("div");category.className="skill-card-meta";category.textContent=skill.category+(skill.builtin?" · встроенный":" · мой навык");info.append(title,category);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=skill.description||"Пользовательский навык SIRENA.";
  const actions=document.createElement("div");actions.className="skill-card-actions";const toggle=document.createElement("button");toggle.type="button";toggle.className=active?"option selected":"primary-btn";toggle.textContent=active?"Отключить":"Использовать";
  toggle.addEventListener("click",()=>{if(activeSkillIds.includes(skill.id))activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);else if(activeSkillIds.length>=3){alert("Можно активировать максимум три навыка одновременно.");return;}else activeSkillIds.push(skill.id);saveSkills();});actions.appendChild(toggle);
  if(!skill.builtin){const edit=document.createElement("button");edit.type="button";edit.className="option";edit.textContent="Изменить";edit.addEventListener("click",()=>openSkillEditor(skill));const remove=document.createElement("button");remove.type="button";remove.className="option";remove.textContent="Удалить";remove.addEventListener("click",()=>{if(!confirm("Удалить навык «"+skill.name+"»?"))return;sirenaSkills=sirenaSkills.filter(item=>item.id!==skill.id);activeSkillIds=activeSkillIds.filter(id=>id!==skill.id);if(editingSkillId===skill.id)resetSkillForm();saveSkills();});actions.append(edit,remove);}
  card.append(head,desc,actions);grid.appendChild(card);
 });
}
function openSkillEditor(skill){editingSkillId=skill?skill.id:null;$("skillForm").hidden=false;$("skillFormTitle").textContent=skill?"Изменить навык":"Новый навык";$("skillName").value=skill?.name||"";$("skillCategory").value=skill?.category||"Разработка";$("skillDescription").value=skill?.description||"";$("skillInstructions").value=skill?.instructions||"";$("skillFormStatus").textContent="";$("saveSkillBtn").textContent=skill?"Сохранить изменения":"Сохранить навык";$("skillName").focus();}
function resetSkillForm(){editingSkillId=null;if(!$("skillForm"))return;$("skillForm").hidden=true;$("skillName").value="";$("skillDescription").value="";$("skillInstructions").value="";$("skillFormStatus").textContent="";$("saveSkillBtn").textContent="Сохранить навык";}
function saveSkillFromForm(){
 const name=$("skillName").value.trim(),category=$("skillCategory").value,description=$("skillDescription").value.trim(),instructions=$("skillInstructions").value.trim();
 if(!name||!instructions){$("skillFormStatus").textContent="Укажи название и инструкции.";return;}
 if(instructions.length<30){$("skillFormStatus").textContent="Добавь чуть больше инструкций (минимум 30 символов).";return;}
 if(sirenaSkills.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase()&&item.id!==editingSkillId)||BUILTIN_SKILLS.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){$("skillFormStatus").textContent="Навык с таким названием уже существует.";return;}
 const id=editingSkillId||("custom-"+(crypto.randomUUID?crypto.randomUUID():String(Date.now()))),next={id,name,category,description:description.slice(0,180),instructions:instructions.slice(0,8000),updatedAt:Date.now()};
 const index=sirenaSkills.findIndex(item=>item.id===id);if(index>=0)sirenaSkills[index]=next;else sirenaSkills.unshift(next);saveSkills();resetSkillForm();
}
$("createSkillBtn")?.addEventListener("click",()=>openSkillEditor(null));$("cancelSkillBtn")?.addEventListener("click",resetSkillForm);$("saveSkillBtn")?.addEventListener("click",saveSkillFromForm);$("skillsSearch")?.addEventListener("input",renderSkills);
function renderPlugins(){
  initSirenaWorkspaceUI();
  initSirenaLargeFiles();
 const grid=$("pluginsGrid");if(!grid)return;
 const catalog=[
  {icon:"∑",name:"SIRENA Core Tools",desc:"Калькулятор, JSON и энциклопедические инструменты. Модели вызывают их автоматически, когда это нужно.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"Py",name:"Python Runner",desc:"Запуск и проверка Python-кода в изолированном браузерном Worker. Агенты Multi-AI вызывают его автоматически, без отдельной кнопки.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"◫",name:"HTML Preview",desc:"Рендер HTML-проектов с CSS и JavaScript в изолированном предпросмотре. Агенты открывают его автоматически после сборки.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"▣",name:"ZIP Builder",desc:"Сборка проекта из файлов Workspace в ZIP-архив с подготовкой скачивания. Агенты запускают автоматически.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"⌂",name:"GitHub Reader",desc:"Чтение публичных репозиториев: дерево файлов, исходники, сведения и история коммитов. Доступно агентам автоматически; приватные репозитории и запись пока не подключены.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"⌘",name:"MCP Connectors",desc:"Подключение внешних сервисов и вызов их инструментов через MCP Hub.",status:"Доступен",ready:true,action:"mcp"},
  {icon:"◎",name:"Browser & Research",desc:"Веб-поиск, чтение страниц и рендер JavaScript-сайтов через Browser Run. Доступно агентам автоматически.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"▤",name:"File Workspace",desc:"Постоянное хранилище файлов проекта. Агенты создают, читают и изменяют файлы, затем могут открыть HTML Preview и собрать ZIP.",status:"Автоматически агентам",ready:true,action:"agent"},
  {icon:"▶",name:"Video Studio & Render Engine",desc:"Создание MP4 из анимированных Canvas-сцен: рендер кадров и кодирование H.264 через FFmpeg.wasm прямо в браузере. Также обрабатывает загруженные видео и аудио.",status:"MP4 Render · автоматически агентам",ready:true,action:"agent"},
  {icon:"◇",name:"3D & Game Workspace",desc:"Three.js с HTML Preview; генерация нативных Godot 4.x проектов и Blender Python-сцен. Агенты автоматически создают файлы, проверяют структуру и собирают ZIP. Запуск Godot/Blender требует установленного приложения.",status:"Автоматически агентам",ready:true,action:"agent"}
 ];
 grid.replaceChildren();
 catalog.forEach(plugin=>{
  const card=document.createElement("article");card.className="plugin-card";const head=document.createElement("div");head.className="plugin-card-head";const icon=document.createElement("div");icon.className="plugin-card-icon";icon.textContent=plugin.icon;
  const info=document.createElement("div");info.style.minWidth="0";const title=document.createElement("h3");title.textContent=plugin.name;const status=document.createElement("span");status.className="plugin-status "+(plugin.ready?"ready":"soon");status.textContent=plugin.status;info.append(title,status);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=plugin.desc;card.append(head,desc);if(plugin.action==="mcp"){const actions=document.createElement("div");actions.className="skill-card-actions";const button=document.createElement("button");button.type="button";button.className="primary-btn";button.textContent="Открыть подключения";button.addEventListener("click",()=>showView("mcpHubView"));actions.appendChild(button);card.appendChild(actions);}grid.appendChild(card);
 });
 const list=$("connectedPluginsList");if(!list)return;list.replaceChildren();
 if(!Array.isArray(mcpConnections)||!mcpConnections.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Пока нет подключённых MCP-сервисов. Нажми «Подключить плагин», чтобы добавить первый.";list.appendChild(empty);return;}
 mcpConnections.forEach(server=>{const row=document.createElement("div");row.className="connected-plugin";const info=document.createElement("div");const title=document.createElement("strong");title.textContent=server.name||"MCP-сервис";const meta=document.createElement("small");meta.textContent=(server.tools?.length||0)+" инструментов · "+server.url;info.append(title,meta);const button=document.createElement("button");button.type="button";button.className="option";button.textContent="Управлять";button.addEventListener("click",()=>{showView("mcpHubView");$("mcpServerSelect").value=server.id;mcpUpdateSelected();});row.append(info,button);list.appendChild(row);});
}
$("openMcpFromPlugins")?.addEventListener("click",()=>showView("mcpHubView"));
/* =========================
   REMOTE MCP HUB
========================= */
const MCP_STORAGE_KEY = "sirena_mcp_connections_v1";
const mcpRuntime = new Map();
let mcpConnections = [];
function mcpLoadConnections() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MCP_STORAGE_KEY) || "[]");
    mcpConnections = Array.isArray(parsed) ? parsed.filter(x => x && typeof x.id === "string" && typeof x.url === "string") : [];
  } catch (_) { mcpConnections = []; }
  mcpRenderConnections();
}
function mcpSaveConnections() {
  try {
    localStorage.setItem(MCP_STORAGE_KEY, JSON.stringify(mcpConnections.map(({id,name,url,tools,serverInfo,protocolVersion}) => ({id,name,url,tools,serverInfo,protocolVersion}))));
  } catch (_) { mcpSetStatus("Не удалось сохранить список подключений в браузере.", true); }
  renderPlugins();
}
function mcpSetStatus(message, error = false) {
  const node = $("mcpStatus");
  if (node) { node.textContent = message; node.style.color = error ? "#ff8290" : "var(--muted)"; }
}
function mcpSelected() {
  return mcpConnections.find(item => item.id === $("mcpServerSelect")?.value) || null;
}
function mcpRenderConnections() {
  const select = $("mcpServerSelect");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  if (!mcpConnections.length) {
    const option = document.createElement("option"); option.value = ""; option.textContent = "Пока нет подключений"; select.appendChild(option);
  } else {
    mcpConnections.forEach(server => {
      const option = document.createElement("option"); option.value = server.id; option.textContent = server.name || server.url; select.appendChild(option);
    });
    if (mcpConnections.some(x => x.id === previous)) select.value = previous;
  }
  mcpUpdateSelected();
}
function mcpRenderTools(server) {
  const select = $("mcpToolSelect");
  select.replaceChildren();
  const tools = Array.isArray(server?.tools) ? server.tools : [];
  if (!tools.length) {
    const option = document.createElement("option"); option.value = ""; option.textContent = "Сервер не предоставил инструменты"; select.appendChild(option);
  } else {
    tools.forEach(tool => {
      const option = document.createElement("option"); option.value = tool.name; option.textContent = tool.name; select.appendChild(option);
    });
  }
  select.disabled = !tools.length;
  $("mcpToolArgs").disabled = !tools.length;
  $("mcpCallBtn").disabled = !tools.length || !mcpRuntime.has(server?.id);
  mcpUpdateToolDescription();
}
function mcpUpdateSelected() {
  const server = mcpSelected();
  $("mcpReconnectBtn").disabled = !server;
  $("mcpRemoveBtn").disabled = !server;
  if (!server) {
    $("mcpServerDetails").textContent = "Нет активного подключения.";
    mcpRenderTools(null);
    return;
  }
  const active = mcpRuntime.has(server.id);
  $("mcpServerDetails").textContent = (server.serverInfo?.name || server.name || "MCP-сервер") + " · " + server.url + " · " + (active ? "сессия активна" : "сохранено, требуется переподключение");
  mcpRenderTools(server);
}
function mcpUpdateToolDescription() {
  const server = mcpSelected();
  const tool = server?.tools?.find(item => item.name === $("mcpToolSelect").value);
  $("mcpToolDescription").textContent = tool ? (tool.description || "Описание не предоставлено.") + "\n\nСхема аргументов:\n" + JSON.stringify(tool.inputSchema || {}, null, 2) : "Описание инструмента появится здесь.";
  if (tool && $("mcpToolArgs").value.trim() === "{}") {
    const schema = tool.inputSchema || {};
    const props = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
    const defaults = {};
    Object.entries(props).forEach(([key, value]) => {
      if (value && value.type === "string") defaults[key] = "";
      else if (value && value.type === "boolean") defaults[key] = false;
      else if (value && value.type === "array") defaults[key] = [];
      else if (value && value.type === "object") defaults[key] = {};
    });
    $("mcpToolArgs").value = JSON.stringify(defaults, null, 2);
  }
}
async function mcpPost(payload) {
  if (!sirenaAuth?.currentUser) throw new Error("Для использования MCP Hub сначала войди в аккаунт SIRENA.");
  const idToken = await sirenaAuth.currentUser.getIdToken();
  const response = await fetch(API_BASE + "/mcp/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + idToken },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || "MCP запрос завершился ошибкой.");
  return data;
}
async function mcpConnect(url, name, token, existingId) {
  const button = $("mcpConnectBtn");
  button.disabled = true;
  button.textContent = "Подключаем...";
  mcpSetStatus("Проверяю HTTPS, запускаю MCP initialize и запрашиваю tools/list…");
  try {
    const data = await mcpPost({ action: "connect", url, token });
    const id = existingId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    const server = {
      id, name: name || data.serverInfo?.name || new URL(url).hostname,
      url, tools: data.tools || [], serverInfo: data.serverInfo || {},
      protocolVersion: data.protocolVersion || "2025-03-26"
    };
    mcpConnections = mcpConnections.filter(item => item.id !== id);
    mcpConnections.push(server);
    mcpRuntime.set(id, { sessionId: data.sessionId || null, protocolVersion: server.protocolVersion, token: token || "" });
    mcpSaveConnections();
    mcpRenderConnections();
    $("mcpServerSelect").value = id;
    $("mcpServerName").value = server.name;
    $("mcpServerUrl").value = url;
    $("mcpServerToken").value = "";
    mcpUpdateSelected();
    mcpSetStatus("Подключено: " + server.name + ". Найдено инструментов: " + server.tools.length + ". Токен не сохранён.");
    $("mcpResult").textContent = data.instructions || "Сервер готов. Выбери инструмент, изучи аргументы и подтверди его запуск.";
  } catch (error) {
    mcpSetStatus("Не удалось подключить: " + error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Проверить и подключить";
  }
}
$("mcpConnectBtn")?.addEventListener("click", () => {
  const url = $("mcpServerUrl").value.trim();
  const name = $("mcpServerName").value.trim();
  const token = $("mcpServerToken").value.trim();
  if (!url) { mcpSetStatus("Вставь MCP URL.", true); return; }
  mcpConnect(url, name, token, mcpSelected()?.url === url ? mcpSelected().id : null);
});
$("mcpClearFormBtn")?.addEventListener("click", () => {
  $("mcpServerName").value = ""; $("mcpServerUrl").value = ""; $("mcpServerToken").value = "";
});
$("mcpServerSelect")?.addEventListener("change", mcpUpdateSelected);
$("mcpToolSelect")?.addEventListener("change", () => {
  $("mcpToolArgs").value = "{}";
  mcpUpdateToolDescription();
});
$("mcpReconnectBtn")?.addEventListener("click", () => {
  const server = mcpSelected(); if (!server) return;
  $("mcpServerName").value = server.name;
  $("mcpServerUrl").value = server.url;
  $("mcpServerToken").focus();
  mcpSetStatus("Введи Bearer token, если он нужен, затем нажми «Проверить и подключить». Пустое поле означает подключение без токена.");
});
$("mcpRemoveBtn")?.addEventListener("click", () => {
  const server = mcpSelected(); if (!server) return;
  if (!confirm("Удалить подключение «" + server.name + "» из SIRENA?")) return;
  mcpRuntime.delete(server.id);
  mcpConnections = mcpConnections.filter(item => item.id !== server.id);
  mcpSaveConnections(); mcpRenderConnections();
  mcpSetStatus("Подключение удалено из этого браузера.");
});
$("mcpCallBtn")?.addEventListener("click", async () => {
  const server = mcpSelected();
  const runtime = server && mcpRuntime.get(server.id);
  const tool = server?.tools?.find(item => item.name === $("mcpToolSelect").value);
  if (!server || !tool || !runtime) { mcpSetStatus("Переподключи MCP-сервер перед вызовом инструмента.", true); return; }
  let args;
  try {
    args = JSON.parse($("mcpToolArgs").value || "{}");
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Аргументы должны быть JSON-объектом.");
  } catch (error) { mcpSetStatus("Ошибка JSON: " + error.message, true); return; }
  const confirmation = "Разрешить MCP-серверу «" + server.name + "» выполнить инструмент «" + tool.name + "»?\n\n" + (tool.description || "Описание отсутствует.") + "\n\nАргументы:\n" + JSON.stringify(args, null, 2).slice(0, 1800);
  if (!confirm(confirmation)) return;
  const button = $("mcpCallBtn");
  button.disabled = true; button.textContent = "Выполняется…";
  $("mcpResult").textContent = "Ожидаю ответ MCP-сервера…";
  try {
    const data = await mcpPost({
      action: "call", url: server.url, token: runtime.token,
      sessionId: runtime.sessionId, protocolVersion: runtime.protocolVersion,
      toolName: tool.name, arguments: args
    });
    const output = JSON.stringify(data.result, null, 2);
    $("mcpResult").textContent = output.length > 30000 ? output.slice(0, 30000) + "\n[результат сокращён]" : output;
    mcpSetStatus("Инструмент «" + tool.name + "» выполнен. Проверь результат перед дальнейшими действиями.");
  } catch (error) {
    $("mcpResult").textContent = error.message;
    mcpSetStatus("Ошибка вызова MCP-инструмента: " + error.message, true);
  } finally {
    button.disabled = !mcpRuntime.has(server.id);
    button.textContent = "Выполнить инструмент";
  }
});
mcpLoadConnections();
renderPlugins();

/* =========================
   BACKGROUND
========================= */

const canvas = $("fx");
const ctx = canvas.getContext("2d");

let particles = [];

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;

  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  particles = Array.from({ length: 45 }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    size: Math.random() * 2 + 1,
    speed: Math.random() * 0.35 + 0.1
  }));
}

function drawBackground() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  const intensity = settings.intensity / 100;

  if (settings.effect !== "none" && intensity > 0) {
    const color = (colors[settings.color] || colors.red)[0];

    if (settings.effect === "particles") {
      particles.forEach(particle => {
        particle.y -= particle.speed;

        if (particle.y < 0) {
          particle.y = window.innerHeight;
          particle.x = Math.random() * window.innerWidth;
        }

        ctx.globalAlpha = intensity * 0.7;
        ctx.fillStyle = color;

        ctx.beginPath();
        ctx.arc(
          particle.x,
          particle.y,
          particle.size,
          0,
          Math.PI * 2
        );
        ctx.fill();
      });
    }

    if (settings.effect === "aurora") {
      const gradient = ctx.createRadialGradient(
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        0,
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        window.innerWidth * 0.7
      );

      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");

      ctx.globalAlpha = intensity * 0.12;
      ctx.fillStyle = gradient;
      ctx.fillRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
      );
    }
  }

  ctx.globalAlpha = 1;
  animationFrame = requestAnimationFrame(drawBackground);
}

window.addEventListener("resize", resizeCanvas);

/* =========================
   INITIALIZATION
========================= */

function init() {
  loadStorage();
  initFirebaseAuth();
  applyTheme();
  renderNotes();
  renderMemories();
  renderSkills();
  renderPlugins();

  resizeCanvas();
  drawBackground();

  const footer = document.querySelector(".footer");

  if (footer) {
    footer.textContent =
      "SIRENA AI • Искусственный интеллект. Может ошибаться — проверяй важную информацию.";
  }

  if (chats.length > 0) {
  const latestChat = chats.slice().sort(
    (a, b) => b.updatedAt - a.updatedAt
  )[0];

  openChat(latestChat.id);
} else {
  renderHistory();
  showView("chatView");
  }

  loadProviders();

  console.log("SIRENA AI initialized successfully.");
}

init();
