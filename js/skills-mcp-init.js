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
