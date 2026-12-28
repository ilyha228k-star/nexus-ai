(function(){
 const root=document.getElementById("animationsView");
 if(!root || root.dataset.ready==="1") return;
 root.dataset.ready="1";
 const $id=id=>document.getElementById(id);
 const prompt=$id("cfPrompt"),grid=$id("cfStyleGrid"),filters=$id("cfFilters"),search=$id("cfSearch");
 const refsInput=$id("cfReferences"),refsPreview=$id("cfRefPreview"),refCount=$id("cfRefCount");
 const createBtn=$id("cfCreate"),status=$id("cfStatus"),selectedWrap=$id("cfSelected"),selectedText=$id("cfSelectedText");
 const styles=[
 ["Roblox Story Shorts","story","STORY","Блочные 3D-персонажи, динамичные сцены и сюжетный поворот."],
 ["POV Story Shorts","story","POV","История от первого лица с эффектом присутствия."],
 ["Roblox Crush Animation","story","STORY","Эмоциональные короткие истории в игровом 3D-стиле."],
 ["First-person Story","story","POV","Камера глазами героя и быстрый сторителлинг."],
 ["Cartoon Town","story","CARTOON","Мультяшный город, персонажи и узнаваемая атмосфера."],
 ["Toon Stories","story","ANIMATION","Стилизованные мульт-истории с выразительной пластикой."],
 ["Motivational Stick Figures","story","MINIMAL","Минималистичные персонажи и сильная мысль."],
 ["Aesthetic Mannequin","story","ART STYLE","Эстетичные манекены и чистая композиция."],
 ["3D Explainer","3d","EXPLAINER","Сложные идеи через понятные объёмные сцены."],
 ["Ultra-realistic 3D Explainer","3d","REALISTIC","Фотореалистичная научная и образовательная визуализация."],
 ["3D Render Animation","3d","3D RENDER","Детализированные материалы, свет и плавная камера."],
 ["3D Cutaway","3d","CUTAWAY","Разрезы объектов и демонстрация внутренних механизмов."],
 ["Race Lab","3d","AUTOMOTIVE","Скорость, автомобили, лабораторные и гоночные сцены."],
 ["Geo Explainer","3d","GEOGRAPHY","Карты, страны, маршруты и плавные приближения."],
 ["Viral Explainer V2","3d","EXPLAINER","Факты, визуальные метафоры и динамичный монтаж."],
 ["3D World","3d","WORLD BUILDING","Полноценные объёмные миры и атмосферные локации."],
 ["Short Film","cinema","CINEMATIC","Короткометражное кино с драматургией и светом."],
 ["Cinematic Blocks","cinema","CINEMATIC","Кинематографичный блочный мир и выразительная камера."],
 ["2D Meets 3D","cinema","MIXED MEDIA","Сочетание плоской графики и объёмных сцен."],
 ["Blender Cinematic","cinema","BLENDER","Сложная 3D-сцена с ощущением Blender-рендера."],
 ["Homeboy Animation","cinema","CHARACTER","Персонажная анимация с характерными движениями."],
 ["Miniatures","cinema","MINIATURE","Маленькие миры с макро-деталями и tilt-shift эффектом."],
 ["Surreal","cinema","SURREAL","Невозможные пространства, формы и переходы."],
 ["Found Footage","cinema","DOCU STYLE","Эстетика найденной записи и документальная камера."],
 ["Product Ads","commercial","PRODUCT","Предметная реклама, студийный свет и выразительный рендер."],
 ["Viral Effects","motion","VFX","Эффекты и визуальные трюки для коротких роликов."],
 ["Transformations","motion","MORPH","Плавные превращения объектов, сцен и материалов."],
 ["Kinetic Typography","motion","TYPE","Типографика, ритм и движение текста."],
 ["SaaS / Keynote Motion","commercial","MOTION DESIGN","Чистая графика, интерфейсы и презентационные сцены."],
 ["Logo Reveals","commercial","BRANDING","Эффектное появление логотипа и фирменной графики."],
 ["App Promos","commercial","APP PROMO","Промо мобильных приложений и UI-анимация."]
 ];
 const data=styles.map(x=>({name:x[0],category:x[1],tag:x[2],desc:x[3]}));
 let selected=null,activeFilter="all",refs=[],objectUrls=[];
 const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 function render(){
  const q=search.value.trim().toLocaleLowerCase();
  const visible=data.map((item,index)=>({item,index})).filter(x=>(activeFilter==="all"||x.item.category===activeFilter)&&(!q||(x.item.name+" "+x.item.tag+" "+x.item.desc).toLocaleLowerCase().includes(q)));
  const tones={story:"story", "3d":"three",cinema:"cinema",motion:"motion",commercial:"commercial"};
  grid.innerHTML=visible.map(({item,index})=>'<button class="cf-style-card anim-style-card '+(selected===item.name?'selected':'')+'" type="button" data-style-index="'+index+'" aria-pressed="'+(selected===item.name)+'"><span class="anim-style-art '+(tones[item.category]||"story")+'"><i>'+escapeHtml(item.tag)+'</i><b>✳</b><em>'+String(index+1).padStart(2,"0")+'</em></span><span class="cf-card-info anim-style-copy"><strong>'+escapeHtml(item.name)+'</strong><small>'+escapeHtml(item.desc)+'</small></span></button>').join("");
  $id("cfEmpty").hidden=visible.length!==0;
  selectedWrap.hidden=!selected;
  selectedText.textContent=selected?"Стиль: "+selected:"";
  const label=$id("cfStyleButtonLabel");if(label)label.textContent=selected||"выбрать";
  const count=$id("cfCatalogCount");if(count)count.textContent=visible.length+" стилей";
 }
 function chooseStyle(index){
  const item=data[index];if(!item)return;
  selected=item.name;render();overlay.hidden=true;
  status.textContent="Выбран стиль «"+item.name+"». Теперь опиши идею и передай её команде.";
 }
 function setFilter(value){
  activeFilter=value;
  filters.querySelectorAll("[data-filter]").forEach(btn=>{const active=btn.dataset.filter===value;btn.classList.toggle("active",active);btn.setAttribute("aria-pressed",String(active));});
  render();
 }
 function releaseUrls(){objectUrls.forEach(url=>URL.revokeObjectURL(url));objectUrls=[];}
 function renderRefs(){
  releaseUrls();refsPreview.replaceChildren();
  refs.forEach((file,index)=>{
   const url=URL.createObjectURL(file);objectUrls.push(url);
   const item=document.createElement("div");item.className="cf-ref-item";
   const media=file.type.startsWith("video/")?document.createElement("video"):document.createElement("img");
   media.src=url;if(media.tagName==="VIDEO"){media.muted=true;media.playsInline=true;}
   const name=document.createElement("span");name.textContent=file.name;
   const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","Удалить "+file.name);
   remove.addEventListener("click",()=>{refs.splice(index,1);renderRefs();});
   item.append(media,name,remove);refsPreview.appendChild(item);
  });
  refCount.textContent=refs.length?refs.length+" / 6 файлов":"до 6 файлов";
 }
 function launchFlow(){
  const idea=prompt.value.trim();
  if(!idea){status.textContent="Сначала опиши идею видео.";prompt.focus();return;}
  if(typeof sendMessage!=="function"||typeof newChat!=="function"){status.textContent="Чат-движок сейчас недоступен. Попробуй обновить страницу.";return;}
  const format=$id("cfFormat").value,duration=$id("cfDuration").value;
  const voice=$id("cfVoice").checked,captions=$id("cfCaptions").checked;
  const brief=[
   "[SIRENA ANIMATIONS — CONTENT FLOW]",
   "Пользователь хочет создать готовое видео. Не ограничивайся общими советами: запусти внутренний производственный workflow и используй доступные инструменты команды.",
   "ИДЕЯ: "+idea,
   "ВИЗУАЛЬНЫЙ СТИЛЬ: "+(selected||"подбери лучший стиль под идею"),
   "ФОРМАТ КАДРА: "+format,
   "ДЛИТЕЛЬНОСТЬ: "+duration,
   "ОЗВУЧКА: "+(voice?"нужна":"не нужна"),
   "СУБТИТРЫ: "+(captions?"нужны":"не нужны"),
   "РЕФЕРЕНСЫ: "+(refs.length?refs.map(f=>f.name).join(", "):"не приложены"),
   "",
   "РОЛИ ВНУТРЕННЕЙ КОМАНДЫ: креативный директор, сценарист, режиссёр/оператор, 3D/моушн-разработчик, звукорежиссёр и QA.",
   "ПОРЯДОК РАБОТЫ: сначала короткий film brief, story beats, shot table и visual bible; затем 1–2 style frames/проверка направления и согласование; затем недорогой animatic; только после проверки — финальные сцены, рендер, звук и контроль качества.",
   "Для code-generated cinematic video используй модульные Three.js-сцены и отдельную логику камеры/режиссуры. Не строй весь проект до проверки style frame. Сохраняй детали окружения, свет, погоду и глубину сцены.",
   "Если доступен реальный генератор/рендер — используй его по правилам подтверждения стоимости и покажи готовый файл. Если инструменты рендера недоступны, честно скажи об этом и подготовь исполнимый план/код; никогда не утверждай, что видео уже отрендерено.",
   "Сделай максимум без лишних вопросов. Если критически не хватает одного параметра — задай только один короткий вопрос."
  ].join("\n");
  try{
   newChat();
   if(Array.isArray(selectedAttachments)&&refs.length)selectedAttachments.push(...refs);
   if(typeof renderAttachments==="function")renderAttachments();
   const mainPrompt=$id("prompt");
   mainPrompt.value=brief;
   if(typeof resizePrompt==="function")resizePrompt();
   if(typeof showView==="function")showView("chatView");
   if(typeof multiAiMode!=="undefined"){
    multiAiMode=true;
    document.body.classList.add("multi-ai-mode");
    $id("multiAiOption")?.classList.add("multi-active");
    $id("sidebarMultiAi")?.classList.add("active");
   }
   prompt.value="";
   status.textContent="Передаю идею внутренней команде SIRENA…";
   sendMessage();
   refs=[];renderRefs();
  }catch(error){
   console.error("SIRENA Animations handoff:",error);
   status.textContent="Не удалось передать задачу в чат. Обнови страницу и попробуй ещё раз.";
  }
 }
 const overlay=$id("cfStyleOverlay");
 $id("cfOpenStyles").addEventListener("click",()=>{overlay.hidden=false;search.focus();});
 $id("cfCloseStyles").addEventListener("click",()=>overlay.hidden=true);
 overlay.addEventListener("click",event=>{if(event.target.hasAttribute("data-close-styles"))overlay.hidden=true;});
 document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!overlay.hidden)overlay.hidden=true;});
 root.querySelectorAll("[data-anim-suggest]").forEach(btn=>btn.addEventListener("click",()=>{prompt.value=btn.dataset.animSuggest;prompt.focus();}));
 grid.addEventListener("click",event=>{const card=event.target.closest("[data-style-index]");if(card)chooseStyle(Number(card.dataset.styleIndex));});
 filters.addEventListener("click",event=>{const btn=event.target.closest("[data-filter]");if(btn)setFilter(btn.dataset.filter);});
 search.addEventListener("input",render);
 $id("cfClear").addEventListener("click",()=>{selected=null;render();status.textContent="Выбор стиля сброшен.";});
 $id("cfQuickStarts").addEventListener("click",event=>{
  const card=event.target.closest("[data-quick]");if(!card)return;
  const name=card.dataset.quick;const index=data.findIndex(item=>item.name===name);
  if(index>=0)chooseStyle(index);
  if(!prompt.value.trim())prompt.value=({ "3D Explainer":"Объясни, как работает [тема], через впечатляющие 3D-сцены и понятные визуальные метафоры.","Roblox Story Shorts":"В этом городе действует странное правило: [правило]. Покажи историю с неожиданным поворотом.","Short Film":"Короткая кинематографичная история о [герой] и [конфликт], с сильной атмосферой и финалом.","Product Ads":"Создай эффектный рекламный ролик для [продукт]: макросъёмка, выразительный свет и премиальный 3D-рендер."})[name]||"";
  prompt.focus();
  root.querySelector(".cf-create-card").scrollIntoView({behavior:"smooth",block:"center"});
 });
 refsInput.addEventListener("change",()=>{
  const incoming=Array.from(refsInput.files||[]);
  const room=Math.max(0,6-refs.length);
  refs.push(...incoming.slice(0,room));
  if(incoming.length>room)status.textContent="Можно добавить не больше 6 референсов.";
  renderRefs();refsInput.value="";
 });
 createBtn.addEventListener("click",launchFlow);
 prompt.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();launchFlow();}});
 render();renderRefs();
})();
