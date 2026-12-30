"use strict";

let mcpSelectedToolContext = "";
function mcpSetStatus(message, error = false) {
 const node=$("mcpStatus");
 if(node){node.textContent=mcpSafeText(message,3000);node.style.color=error?"#ff8290":"var(--muted)";}
}
function mcpSelected(){
 return mcpConnections.find(item=>item.id===$("mcpServerSelect")?.value)||null;
}
function mcpEnsureHubControls(){
 const reconnect=$("mcpReconnectBtn");
 if(reconnect&&!$("mcpDisconnectBtn")){
  const button=document.createElement("button");button.id="mcpDisconnectBtn";button.type="button";button.className="option";
  button.textContent="Отключить сессию";button.addEventListener("click",()=>{
   const server=mcpSelected();if(!server||mcpBusyAction)return;
   mcpRuntime.delete(server.id);server.tools=[];mcpRenderConnections();renderPlugins();
   $("mcpServerToken").value="";mcpSetStatus("Локальная сессия отключена, токен удалён из памяти. Сам сервис не удалён.");
  });reconnect.after(button);
 }
 const panel=$("mcpConnectBtn")?.closest(".panel");
 if(panel&&!$("mcpAuthNotice")){
  const notice=document.createElement("p");notice.id="mcpAuthNotice";notice.className="settings-help";notice.setAttribute("role","status");
  notice.style.margin="8px 0";
  panel.querySelector("h3")?.after(notice);
 }
 if(panel){
  const caution=panel.querySelector("p.settings-help:not(#mcpAuthNotice)");
  if(caution)caution.textContent="Поддерживается удалённый MCP по Streamable HTTP и публичному HTTPS-домену. Локальный stdio и OAuth пока не подключены; доступен ручной запуск инструментов. Адрес сохраняется локально: не вставляй секреты в URL, используй поле токена. Условия и цена внешнего сервиса зависят от его владельца — выбирай бесплатный тариф, если не хочешь расходов.";
 }
 const callHelp=$("mcpCallBtn")?.closest(".panel")?.querySelector(".settings-help");
 if(callHelp)callHelp.textContent="Инструменты обновляются после успешного подключения. Запуск только вручную и после подтверждения; MCP не даёт AI-команде автоматический доступ к сервису.";
}
function mcpRenderConnections(preferredId){
 const select=$("mcpServerSelect");
 if(!select)return;
 mcpEnsureHubControls();
 const previous=preferredId||select.value;
 select.replaceChildren();
 const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent=mcpConnections.length?"Выбери сохранённый сервис":"Пока нет подключений";
 select.appendChild(placeholder);
 for(const server of mcpConnections){
  const option=document.createElement("option");option.value=server.id;
  option.textContent=(server.name||server.url)+(mcpRuntimeFor(server)?" · подключён":" · сохранён");
  select.appendChild(option);
 }
 if(mcpConnections.some(x=>x.id===previous))select.value=previous;
 else if(mcpConnections.length===1)select.value=mcpConnections[0].id;
 mcpUpdateSelected();
 const active=mcpConnections.filter(server=>!!mcpRuntimeFor(server));
 if($("mcpConnectionCount"))$("mcpConnectionCount").textContent=mcpConnections.length;
 if($("mcpToolCount"))$("mcpToolCount").textContent=active.reduce((n,s)=>n+(Array.isArray(s.tools)?s.tools.length:0),0);
 if($("mcpActiveCount"))$("mcpActiveCount").textContent=active.length;
}
function mcpRenderTools(server){
 const select=$("mcpToolSelect");if(!select)return;
 const previous=select.value;
 const live=!!mcpRuntimeFor(server);
 const tools=live&&Array.isArray(server?.tools)?server.tools:[];
 select.replaceChildren();
 if(!tools.length){
  const option=document.createElement("option");option.value="";
  option.textContent=!server?"Сначала подключи сервер":!live?"Переподключи сервер":"Сервер не предоставил поддерживаемые инструменты";
  select.appendChild(option);
 }else{
  for(const tool of tools){
   const option=document.createElement("option");option.value=tool.name;option.textContent=tool.name;select.appendChild(option);
  }
  if(tools.some(tool=>tool.name===previous))select.value=previous;
 }
 const context=live&&server?server.id+"\n"+select.value:"";
 if(context!==mcpSelectedToolContext){mcpSelectedToolContext=context;$("mcpToolArgs").value="{}";}
 mcpUpdateToolDescription();
 mcpSyncControls();
}
function mcpSyncControls(){
 const server=mcpSelected(),live=!!mcpRuntimeFor(server),busy=!!mcpBusyAction;
 const signedIn=!!mcpCurrentUid();
 const hasTools=live&&Array.isArray(server?.tools)&&server.tools.length>0;
 const notice=$("mcpAuthNotice");
 if(notice)notice.textContent=signedIn?"Вход выполнен. Подключай только доверенные сервисы; токен хранится только в памяти этой сессии.":"Чтобы подключить внешние инструменты, войди в аккаунт SIRENA. Сначала проверь, что выбранный сервис бесплатный.";
 if($("mcpReconnectBtn"))$("mcpReconnectBtn").disabled=!server||busy;
 if($("mcpRemoveBtn"))$("mcpRemoveBtn").disabled=!server||busy;
 if($("mcpDisconnectBtn"))$("mcpDisconnectBtn").disabled=!live||busy;
 if($("mcpToolSelect"))$("mcpToolSelect").disabled=!hasTools||busy;
 if($("mcpToolArgs"))$("mcpToolArgs").disabled=!hasTools||busy;
 if($("mcpCallBtn"))$("mcpCallBtn").disabled=!hasTools||busy;
 if($("mcpConnectBtn"))$("mcpConnectBtn").disabled=busy;
 if($("mcpServerSelect"))$("mcpServerSelect").disabled=busy;
 for(const id of ["mcpServerName","mcpServerUrl","mcpServerToken","mcpClearFormBtn"])if($(id))$(id).disabled=busy;
 if($("mcpConnectBtn"))$("mcpConnectBtn").textContent=mcpBusyAction?.kind==="connect"?"Подключаем…":"Проверить и подключить";
 if($("mcpCallBtn"))$("mcpCallBtn").textContent=mcpBusyAction?.kind==="call"?"Выполняется…":"Выполнить инструмент";
}
function mcpUpdateSelected(){
 const server=mcpSelected(),details=$("mcpServerDetails");
 if(!server){if(details)details.textContent="Нет выбранного подключения.";mcpRenderTools(null);return;}
 const active=!!mcpRuntimeFor(server);
 if(details)details.textContent=server.name+" · "+server.url+" · "+(active?"сессия активна, "+server.tools.length+" инструментов":"сохранено, требуется переподключение")+(server.requiresToken===true?" · требуется токен":"");
 mcpRenderTools(server);
}
function mcpUpdateToolDescription(){
 const server=mcpSelected();
 const tool=mcpRuntimeFor(server)&&server?.tools?.find(item=>item.name===$("mcpToolSelect").value);
 const node=$("mcpToolDescription");
 if(!node)return;
 if(!tool){node.textContent="Описание появится после подключения и выбора инструмента.";return;}
 const schema=tool.inputSchema||{};
 const required=Array.isArray(schema.required)&&schema.required.length?"\nОбязательные поля: "+schema.required.join(", "):"";
 const serialized=JSON.stringify(schema,null,2)||"{}";
 node.textContent=(tool.description||"Описание не предоставлено.")+required+"\n\nСхема аргументов (от внешнего сервиса):\n"+(serialized.length>18000?serialized.slice(0,18000)+"\n[схема сокращена]":serialized);
}
