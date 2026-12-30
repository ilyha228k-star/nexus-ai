"use strict";
/* Catalog describes actual built-in capabilities and external MCP state.
   A visible card is not a fabricated installation or an availability probe. */
function renderPlugins(){
 if(typeof initSirenaWorkspaceUI==="function") initSirenaWorkspaceUI();
 if(typeof initSirenaLargeFiles==="function") initSirenaLargeFiles();
 const grid=$("pluginsGrid");if(!grid)return;
 const connections=typeof mcpConnections!=="undefined"&&Array.isArray(mcpConnections)?mcpConnections:[];
 const active=connections.filter(server=>typeof mcpRuntimeFor==="function"&&mcpRuntimeFor(server));
 const signedIn=typeof mcpCurrentUid==="function"&&!!mcpCurrentUid();
 const hasWorkspace=!!$("workspaceFilePath")&&typeof initSirenaWorkspaceUI==="function";
 const catalog=[
  {kind:"builtin",icon:"∑",name:"SIRENA Core Tools",desc:"Калькулятор, JSON и энциклопедические инструменты. Вызываются через сервер в поддерживаемом чате.",status:"Встроено · через модель",state:"agent"},
  {kind:"builtin",icon:"Py",name:"Python Runner",desc:"Выполнение Python в браузерном Worker для AI-команды. Возможность зависит от браузера и загрузки Pyodide.",status:"Встроено · по вызову агента",state:"agent"},
  {kind:"builtin",icon:"◫",name:"HTML Preview",desc:"Предпросмотр HTML-проектов из Мастерской. Доступен через её кнопку HTML Preview.",status:hasWorkspace?"Мастерская · доступно":"Недоступно в этой сборке",state:hasWorkspace?"local":"unavailable",view:hasWorkspace?"toolsView":null,action:"Открыть мастерскую"},
  {kind:"builtin",icon:"▣",name:"ZIP Builder",desc:"Сборка файлов Мастерской в ZIP для скачивания. Можно запускать из Мастерской.",status:hasWorkspace?"Мастерская · доступно":"Недоступно в этой сборке",state:hasWorkspace?"local":"unavailable",view:hasWorkspace?"toolsView":null,action:"Открыть мастерскую"},
  {kind:"builtin",icon:"⌂",name:"GitHub Reader",desc:"Чтение публичных репозиториев через сервер: дерево, исходники и коммиты. Приватные репозитории и запись в GitHub не подключены.",status:"Встроено · только чтение",state:"agent"},
  {kind:"builtin",icon:"⌕",name:"Package Research",desc:"Поиск и сведения о публичных npm-пакетах, проверки известных уязвимостей через OSV. Сетевые запросы выполняются сервером.",status:"Встроено · по вызову агента",state:"agent"},
  {kind:"external",icon:"⌘",name:"MCP Connectors",desc:"Ручное подключение доверенных публичных HTTPS MCP-сервисов. OAuth, локальные stdio-серверы и автоматические вызовы AI-командой пока не поддерживаются. Тариф задаёт внешний сервис.",status:!signedIn?"Требуется вход":active.length?"Активных сессий: "+active.length:connections.length?"Сохранено, нужно переподключить":"Готово к ручному подключению",state:!signedIn?"unavailable":active.length?"external-active":"external-inactive",view:"mcpHubView",action:"Открыть подключения"},
  {kind:"builtin",icon:"◎",name:"Browser & Research",desc:"Поиск, чтение публичных страниц и рендер JavaScript-сайтов через сервер. Доступность конкретного запроса зависит от сервера, модели и лимитов.",status:"Встроено · зависит от сервера",state:"agent"},
  {kind:"builtin",icon:"▤",name:"File Workspace",desc:"Файлы, редактор, предпросмотр и экспорт. Большие бинарные файлы остаются локально в браузере.",status:hasWorkspace?"Мастерская · доступно":"Недоступно в этой сборке",state:hasWorkspace?"local":"unavailable",view:hasWorkspace?"toolsView":null,action:"Открыть мастерскую"},
  {kind:"builtin",icon:"▶",name:"Video Studio & Render Engine",desc:"Создание и обработка видео через браузерный движок FFmpeg.wasm. Отдельный видеорежим учитывает лимиты браузера и моделей.",status:$("animationsView")?"Animations · доступно":"Недоступно в этой сборке",state:$("animationsView")?"local":"unavailable",view:$("animationsView")?"animationsView":null,action:"Открыть Animations"},
  {kind:"builtin",icon:"◇",name:"3D & Game Workspace",desc:"Подготовка Three.js, Godot 4.x и Blender-проектов, структуры файлов и ZIP. Для нативного запуска Godot и Blender требуется установленное приложение.",status:"Встроено · подготовка файлов",state:"agent",view:hasWorkspace?"toolsView":null,action:"Открыть мастерскую"}
 ];
 const panel=grid.closest(".panel");
 const intro=panel?.querySelector(".settings-help");
 if(intro)intro.textContent="Возможности SIRENA без отдельной платы за плагин. Встроенные инструменты могут зависеть от лимитов модели или браузера. Внешние услуги не оплачиваются автоматически SIRENA, но могут иметь собственный тариф.";
 grid.replaceChildren();
 for(const plugin of catalog){
  const card=document.createElement("article");card.className="plugin-card";card.dataset.pluginKind=plugin.kind;card.dataset.pluginState=plugin.state;
  const head=document.createElement("div");head.className="plugin-card-head";
  const icon=document.createElement("div");icon.className="plugin-card-icon";icon.textContent=plugin.icon;icon.setAttribute("aria-hidden","true");
  const info=document.createElement("div");info.style.minWidth="0";
  const title=document.createElement("h3");title.textContent=plugin.name;
  const status=document.createElement("span");status.className="plugin-status "+(["local","external-active"].includes(plugin.state)?"ready":plugin.state==="unavailable"?"soon":"");status.textContent=plugin.status;
  info.append(title,status);head.append(icon,info);
  const desc=document.createElement("p");desc.textContent=plugin.desc;card.append(head,desc);
  if(plugin.view){
   const actions=document.createElement("div");actions.className="skill-card-actions";
   const button=document.createElement("button");button.type="button";button.className="option";button.textContent=plugin.action;
   button.addEventListener("click",()=>showView(plugin.view));actions.appendChild(button);card.appendChild(actions);
  }
  grid.appendChild(card);
 }
 applyPluginFilters();
 const list=$("connectedPluginsList");if(!list)return;list.replaceChildren();
 if(!connections.length){const empty=document.createElement("p");empty.className="settings-help";empty.textContent=signedIn?"Пока нет сохранённых MCP-сервисов. Нажми «Подключить плагин», чтобы добавить доверенный сервис.":"Войди в аккаунт, чтобы подключать внешние MCP-сервисы.";list.appendChild(empty);return;}
 for(const server of connections){
  const runtime=typeof mcpRuntimeFor==="function"?mcpRuntimeFor(server):null;
  const row=document.createElement("div");row.className="connected-plugin";const info=document.createElement("div");
  const title=document.createElement("strong");title.textContent=server.name||"MCP-сервис";
  const meta=document.createElement("small");meta.textContent=(runtime?"Активная сессия · "+(server.tools?.length||0)+" инструментов":"Сохранён · необходимо переподключить")+" · "+server.url;
  info.append(title,meta);
  const button=document.createElement("button");button.type="button";button.className="option";button.textContent="Управлять";
  button.addEventListener("click",()=>{showView("mcpHubView");$("mcpServerSelect").value=server.id;mcpUpdateSelected();});
  row.append(info,button);list.appendChild(row);
 }
}
$("openMcpFromPlugins")?.addEventListener("click",()=>showView("mcpHubView"));

function applyPluginFilters(){
 const query=($("pluginsSearch")?.value||"").trim().toLocaleLowerCase();
 const filter=document.querySelector("[data-plugin-filter].selected")?.dataset.pluginFilter||"all";
 let visible=0;
 document.querySelectorAll("#pluginsGrid .plugin-card").forEach(card=>{
  const text=card.textContent.toLocaleLowerCase();
  card.hidden=!(filter==="all"||card.dataset.pluginKind===filter)||!query.split(/\s+/).every(term=>text.includes(term));
  if(!card.hidden)visible++;
 });
 const grid=$("pluginsGrid");if(!grid)return;
 let empty=$("pluginsEmpty");
 if(!empty){empty=document.createElement("p");empty.id="pluginsEmpty";empty.className="settings-help";empty.textContent="Ничего не найдено по выбранным фильтрам.";grid.after(empty);}
 empty.hidden=visible>0;
}
$("pluginsSearch")?.addEventListener("input",applyPluginFilters);
document.querySelectorAll("[data-plugin-filter]").forEach(button=>{
 button.setAttribute("aria-pressed",String(button.classList.contains("selected")));
 button.addEventListener("click",()=>{
  document.querySelectorAll("[data-plugin-filter]").forEach(item=>{
   item.classList.toggle("selected",item===button);item.setAttribute("aria-pressed",String(item===button));
  });applyPluginFilters();
 });
});
