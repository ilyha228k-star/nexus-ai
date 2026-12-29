function renderPlugins(){
  initSirenaWorkspaceUI();
  initSirenaLargeFiles();
 const grid=$("pluginsGrid");if(!grid)return;
 const catalog=[
  {kind:"builtin",icon:"∑",name:"SIRENA Core Tools",desc:"Калькулятор, JSON и энциклопедические инструменты. Модели вызывают их автоматически, когда это нужно.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"Py",name:"Python Runner",desc:"Запуск и проверка Python-кода в изолированном браузерном Worker. Агенты Multi-AI вызывают его автоматически, без отдельной кнопки.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"◫",name:"HTML Preview",desc:"Рендер HTML-проектов с CSS и JavaScript в изолированном предпросмотре. Агенты открывают его автоматически после сборки.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"▣",name:"ZIP Builder",desc:"Сборка проекта из файлов Workspace в ZIP-архив с подготовкой скачивания. Агенты запускают автоматически.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"⌂",name:"GitHub Reader",desc:"Чтение публичных репозиториев: дерево файлов, исходники, сведения и история коммитов. Доступно агентам автоматически; приватные репозитории и запись пока не подключены.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"external",icon:"⌘",name:"MCP Connectors",desc:"Подключение внешних сервисов и вызов их инструментов через MCP Hub.",status:"Доступен",ready:true,action:"mcp"},
  {kind:"builtin",icon:"◎",name:"Browser & Research",desc:"Веб-поиск, чтение страниц и рендер JavaScript-сайтов через Browser Run. Доступно агентам автоматически.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"▤",name:"File Workspace",desc:"Постоянное хранилище файлов проекта. Агенты создают, читают и изменяют файлы, затем могут открыть HTML Preview и собрать ZIP.",status:"Автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"▶",name:"Video Studio & Render Engine",desc:"Создание MP4 из анимированных Canvas-сцен: рендер кадров и кодирование H.264 через FFmpeg.wasm прямо в браузере. Также обрабатывает загруженные видео и аудио.",status:"MP4 Render · автоматически агентам",ready:true,action:"agent"},
  {kind:"builtin",icon:"◇",name:"3D & Game Workspace",desc:"Three.js с HTML Preview; генерация нативных Godot 4.x проектов и Blender Python-сцен. Агенты автоматически создают файлы, проверяют структуру и собирают ZIP. Запуск Godot/Blender требует установленного приложения.",status:"Автоматически агентам",ready:true,action:"agent"}
 ];
 grid.replaceChildren();
 catalog.forEach(plugin=>{
  const card=document.createElement("article");card.className="plugin-card";card.dataset.pluginKind=plugin.kind||"builtin";const head=document.createElement("div");head.className="plugin-card-head";const icon=document.createElement("div");icon.className="plugin-card-icon";icon.textContent=plugin.icon;
  const info=document.createElement("div");info.style.minWidth="0";const title=document.createElement("h3");title.textContent=plugin.name;const status=document.createElement("span");status.className="plugin-status "+(plugin.ready?"ready":"soon");status.textContent=plugin.status;info.append(title,status);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=plugin.desc;card.append(head,desc);if(plugin.action==="mcp"){const actions=document.createElement("div");actions.className="skill-card-actions";const button=document.createElement("button");button.type="button";button.className="primary-btn";button.textContent="Открыть подключения";button.addEventListener("click",()=>showView("mcpHubView"));actions.appendChild(button);card.appendChild(actions);}grid.appendChild(card);
 });
 const list=$("connectedPluginsList");if(!list)return;list.replaceChildren();
 if(!Array.isArray(mcpConnections)||!mcpConnections.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent="Пока нет подключённых MCP-сервисов. Нажми «Подключить плагин», чтобы добавить первый.";list.appendChild(empty);return;}
 mcpConnections.forEach(server=>{const row=document.createElement("div");row.className="connected-plugin";const info=document.createElement("div");const title=document.createElement("strong");title.textContent=server.name||"MCP-сервис";const meta=document.createElement("small");meta.textContent=(server.tools?.length||0)+" инструментов · "+server.url;info.append(title,meta);const button=document.createElement("button");button.type="button";button.className="option";button.textContent="Управлять";button.addEventListener("click",()=>{showView("mcpHubView");$("mcpServerSelect").value=server.id;mcpUpdateSelected();});row.append(info,button);list.appendChild(row);});
}
$("openMcpFromPlugins")?.addEventListener("click",()=>showView("mcpHubView"));

function applyPluginFilters(){
 const query=($("pluginsSearch")?.value||"").trim().toLocaleLowerCase();
 const filter=document.querySelector("[data-plugin-filter].selected")?.dataset.pluginFilter||"all";
 document.querySelectorAll("#pluginsGrid .plugin-card").forEach(card=>{const text=card.textContent.toLocaleLowerCase();card.hidden=!(filter==="all"||card.dataset.pluginKind===filter)||!text.includes(query);});
}
$("pluginsSearch")?.addEventListener("input",applyPluginFilters);
document.querySelectorAll("[data-plugin-filter]").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll("[data-plugin-filter]").forEach(item=>item.classList.toggle("selected",item===button));applyPluginFilters();}));
