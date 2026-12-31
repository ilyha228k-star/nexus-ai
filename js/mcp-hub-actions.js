"use strict";

let mcpBusyAction=null;
function mcpBegin(kind){
 if(mcpBusyAction)return null;
 const op={kind,owner:mcpCurrentUid(),scope:mcpScopeKey(),controller:new AbortController()};
 if(!op.owner){mcpSetStatus("Для MCP Hub сначала войди в аккаунт SIRENA.",true);return null;}
 mcpBusyAction=op;mcpSyncControls();return op;
}
function mcpOperationCurrent(op){
 return mcpBusyAction===op&&op.owner===mcpCurrentUid()&&op.scope===mcpScopeKey()&&!op.controller.signal.aborted;
}
function mcpFinish(op){
 if(mcpBusyAction===op){mcpBusyAction=null;mcpSyncControls();}
}
function mcpResetRuntime(){
 if(mcpBusyAction)mcpBusyAction.controller.abort();
 mcpBusyAction=null;mcpRuntime.clear();mcpSelectedToolContext="";
 for(const server of mcpConnections)server.tools=[];
 for(const id of ["mcpServerName","mcpServerUrl","mcpServerToken"])if($(id))$(id).value="";
 if($("mcpToolArgs"))$("mcpToolArgs").value="{}";
 if($("mcpResult"))$("mcpResult").textContent="Здесь появится результат вызова.";
 if($("mcpStatus"))mcpSetStatus("Сессии отключены. Подключи нужный MCP-сервис после входа.");
 mcpSyncControls();
}
function mcpToken(value){
 const token=String(value||"").trim();
 if(token.length>4096||/[\r\n\u0000-\u001F\u007F]/.test(token))throw new Error("Некорректный Bearer token.");
 return token;
}
async function mcpConnect(rawUrl, name, rawToken, existingId) {
 if(mcpBusyAction)return;
 let url,token;
 try{url=mcpValidatePublicUrl(rawUrl);token=mcpToken(rawToken);}catch(e){mcpSetStatus(e.message,true);return;}
 const existing=mcpConnections.find(item=>item.id===existingId&&item.url===url)||mcpConnections.find(item=>item.url===url);
 if(!existing&&mcpConnections.length>=MCP_MAX_CONNECTIONS){mcpSetStatus("Достигнут лимит сохранённых подключений (40). Удали ненужный сервис.",true);return;}
 const op=mcpBegin("connect");if(!op)return;
 mcpSetStatus("Проверяю HTTPS, запускаю MCP initialize и запрашиваю tools/list…");
 try{
  const data=await mcpPost({action:"connect",url,token},{signal:op.controller.signal});
  if(!mcpOperationCurrent(op))return;
  if(!Array.isArray(data.tools))throw new Error("MCP не вернул список инструментов.");
  const tools=mcpSanitizeTools(data.tools,[token]);
  const id=existing?.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2));
  const server={
   id,name:mcpSafeText(name||data.serverInfo?.name,60,[token])||new URL(url).hostname,
   url,tools,lastToolCount:tools.length,requiresToken:!!token,protocolVersion:/^\d{4}-\d{2}-\d{2}$/.test(String(data.protocolVersion||""))?data.protocolVersion:"2025-03-26"
  };
  const ix=mcpConnections.findIndex(item=>item.id===id);
  if(ix>=0)mcpConnections[ix]=server;else mcpConnections.push(server);
  mcpRuntime.set(id,{owner:op.owner,scope:op.scope,sessionId:typeof data.sessionId==="string"&&/^[\x21-\x7E]{1,512}$/.test(data.sessionId)?data.sessionId:null,protocolVersion:server.protocolVersion,token});
  const saved=mcpSaveConnections(op.scope);
  mcpSelectedToolContext="";
  mcpRenderConnections(id);
  $("mcpServerName").value=server.name;$("mcpServerUrl").value=url;$("mcpServerToken").value="";
  $("mcpResult").textContent=(tools.length?"Сервер ответил. Выбери инструмент, проверь его схему и подтверди ручной запуск.":"Сервер ответил, но поддерживаемые инструменты не найдены.")+(data.instructions?"\nОписание сервера (внешний текст):\n"+mcpSafeText(data.instructions,3000,[token]):"");
  mcpSetStatus("Подключено: "+server.name+". Поддерживаемых инструментов: "+tools.length+"."+(data.tools.length!==tools.length?" Часть инструментов отфильтрована (неподдерживаемое имя или формат).":"")+" Токен только в памяти."+(saved?"":" Список не сохранён; доступен до перезагрузки."));
 }catch(error){
  if(mcpOperationCurrent(op))mcpSetStatus("Не удалось подключить: "+mcpSafeText(error.message,500,[token]),true);
 }finally{mcpFinish(op);}
}
$("mcpConnectBtn")?.addEventListener("click",()=>{
 const url=$("mcpServerUrl").value.trim(),name=$("mcpServerName").value.trim(),token=$("mcpServerToken").value;
 mcpConnect(url,name,token,mcpSelected()?.id);
});
$("mcpClearFormBtn")?.addEventListener("click",()=>{
 if(mcpBusyAction)return;
 $("mcpServerName").value="";$("mcpServerUrl").value="";$("mcpServerToken").value="";
 $("mcpServerUrl").focus();mcpSetStatus("Вставь публичный HTTPS URL доверенного MCP-сервиса.");
});
$("mcpServerSelect")?.addEventListener("change",()=>{
 mcpSelectedToolContext="";mcpUpdateSelected();
 $("mcpResult").textContent="Здесь появится результат вызова.";
});
$("mcpToolSelect")?.addEventListener("change",()=>{
 $("mcpToolArgs").value="{}";mcpSelectedToolContext=(mcpSelected()?.id||"")+"\n"+$("mcpToolSelect").value;
 mcpUpdateToolDescription();$("mcpResult").textContent="Готово к ручному вызову.";
});
$("mcpReconnectBtn")?.addEventListener("click",()=>{
 const server=mcpSelected();if(!server||mcpBusyAction)return;
 const runtime=mcpRuntimeFor(server);
 const currentInputUrl=$("mcpServerUrl").value.trim();
 const inputToken=$("mcpServerToken").value;
 $("mcpServerName").value=server.name;$("mcpServerUrl").value=server.url;
 // Only reuse a credential for exactly the same endpoint/account. Old saved
 // connections with unknown authentication need the user to confirm the token.
 if(runtime)return mcpConnect(server.url,server.name,runtime.token,server.id);
 if(server.requiresToken===false)return mcpConnect(server.url,server.name,"",server.id);
 if(inputToken&&currentInputUrl===server.url)return mcpConnect(server.url,server.name,inputToken,server.id);
 $("mcpServerToken").value="";$("mcpServerToken").focus();
 mcpSetStatus("Введи Bearer token этого сервиса, если он нужен, затем нажми «Проверить и подключить». Пустое поле означает подключение без токена.");
});
$("mcpRemoveBtn")?.addEventListener("click",()=>{
 const server=mcpSelected();if(!server||mcpBusyAction)return;
 if(!confirm("Удалить подключение «"+server.name+"» из SIRENA?"))return;
 mcpRuntime.delete(server.id);mcpConnections=mcpConnections.filter(item=>item.id!==server.id);
 const saved=mcpSaveConnections();mcpRenderConnections();renderPlugins();
 $("mcpServerToken").value="";$("mcpResult").textContent="Подключение удалено.";
 mcpSetStatus(saved?"Подключение удалено из этого браузера.":"Подключение удалено из текущей сессии, но локальное хранилище недоступно.",!saved);
});
function mcpValidateArguments(args,schema){
 if(!args||typeof args!=="object"||Array.isArray(args))throw new Error("Аргументы должны быть JSON-объектом.");
 if(JSON.stringify(args).length>50000)throw new Error("Аргументы слишком большие (лимит 50 000 символов).");
 const has=(key)=>Object.prototype.hasOwnProperty.call(args,key);
 if(Array.isArray(schema?.required)){
  const missing=schema.required.filter(key=>typeof key==="string"&&!has(key));
  if(missing.length)throw new Error("Не заполнены обязательные поля: "+missing.join(", "));
 }
 const props=schema?.properties;
 if(schema?.additionalProperties===false||props&&typeof props==="object"){
  const known=props&&typeof props==="object"?props:{};
  for(const [key,value] of Object.entries(args)){
   if(!Object.prototype.hasOwnProperty.call(known,key)){
    if(schema.additionalProperties===false)throw new Error("Неизвестное поле: "+key);
    continue;
   }
   const rule=known[key];if(!rule||typeof rule!=="object")continue;
   const types=Array.isArray(rule.type)?rule.type:typeof rule.type==="string"?[rule.type]:[];
   const kind=value===null?"null":Array.isArray(value)?"array":typeof value;
   if(types.length&&!types.includes(kind)&&!(types.includes("integer")&&Number.isInteger(value)))throw new Error("Неверный тип поля «"+key+"»: ожидается "+types.join(" или "));
   if(typeof value==="string"&&Number.isFinite(rule.minLength)&&value.length<rule.minLength)throw new Error("Поле «"+key+"» слишком короткое.");
   if(typeof value==="string"&&Number.isFinite(rule.maxLength)&&value.length>rule.maxLength)throw new Error("Поле «"+key+"» слишком длинное.");
   if(Array.isArray(rule.enum)&&rule.enum.every(v=>v===null||["string","number","boolean"].includes(typeof v))&&!rule.enum.includes(value))throw new Error("Недопустимое значение поля «"+key+"».");
  }
 }
}
$("mcpCallBtn")?.addEventListener("click",async()=>{
 if(mcpBusyAction)return;
 const server=mcpSelected(),runtime=mcpRuntimeFor(server);
 const tool=server?.tools?.find(item=>item.name===$("mcpToolSelect").value);
 if(!server||!tool||!runtime){mcpSetStatus("Переподключи MCP-сервер перед вызовом инструмента.",true);return;}
 let args;
 try{args=JSON.parse($("mcpToolArgs").value||"{}");mcpValidateArguments(args,tool.inputSchema);}
 catch(error){mcpSetStatus("Ошибка JSON/схемы: "+error.message,true);return;}
 const preview=JSON.stringify(args,null,2);
 const confirmation="Разрешить внешний вызов «"+server.name+"» → «"+tool.name+"»?\nАдрес: "+server.url+"\nПроверь весь JSON в редакторе. Сервис может изменить данные или списать средства по своему тарифу. SIRENA не может подтвердить бесплатность внешнего вызова.\n\nАргументы:\n"+preview.slice(0,1800)+(preview.length>1800?"\n[… предварительный просмотр сокращён]":"");
 if(!confirm(confirmation))return;
 const op=mcpBegin("call");if(!op)return;
 $("mcpResult").textContent="Ожидаю ответ MCP-сервера…";
 try{
  const data=await mcpPost({action:"call",url:server.url,token:runtime.token,sessionId:runtime.sessionId,protocolVersion:runtime.protocolVersion,toolName:tool.name,arguments:args},{signal:op.controller.signal});
  if(!mcpOperationCurrent(op))return;
  const output=JSON.stringify(mcpSanitizeJson(data.result,[runtime.token]),null,2)||"null";
  $("mcpResult").textContent=output.length>30000?output.slice(0,30000)+"\n[результат сокращён]":output;
  const failed=data.result?.isError===true;
  mcpSetStatus(failed?"MCP-инструмент сообщил об ошибке. Проверь результат.":"Инструмент «"+tool.name+"» ответил. Проверь результат перед дальнейшими действиями.",failed);
 }catch(error){
  if(!mcpOperationCurrent(op))return;
  const message=mcpSafeText(error.message,500,[runtime.token]);$("mcpResult").textContent=message;
  if(/MCP HTTP (401|403|404|410)\b|session.*(?:invalid|expired)/i.test(message)){
   mcpRuntime.delete(server.id);server.lastToolCount=server.tools.length;server.tools=[];mcpRenderConnections();renderPlugins();
  }
  mcpSetStatus("Ошибка вызова: "+message,true);
 }finally{mcpFinish(op);}
});
