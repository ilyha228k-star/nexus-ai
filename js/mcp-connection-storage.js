"use strict";
/* Validated MCP connection metadata, scoped per account. Credentials and
   session identifiers exist only in memory and are never serialized. */
const MCP_STORAGE_KEY = "sirena_mcp_connections_v1";
const MCP_MAX_CONNECTIONS = 40;
const mcpRuntime = new Map();
let mcpConnections = [];

function mcpScopeKey() {
 return typeof sirenaStorageKey === "function" ? sirenaStorageKey(MCP_STORAGE_KEY) : MCP_STORAGE_KEY;
}
function mcpCurrentUid() {
 return typeof sirenaAuth !== "undefined" ? sirenaAuth?.currentUser?.uid || null : null;
}
function mcpValidatePublicUrl(raw) {
 let url;
 const value = String(raw ?? "").trim();
 if (!value || value.length > 500) throw new Error("Вставь публичный HTTPS URL MCP-сервера (до 500 символов).");
 try { url = new URL(value); } catch (_) { throw new Error("Укажи корректный MCP URL."); }
 if(url.protocol !== "https:") throw new Error("Для удалённого MCP требуется HTTPS.");
 if(url.username || url.password) throw new Error("Логин и пароль в URL запрещены. Используй поле Bearer token.");
 if(url.search || url.hash || /[?#]/.test(value)) throw new Error("Параметры и фрагменты URL запрещены, чтобы адрес не содержал токены или секреты.");
 // URL parsing canonicalizes alternate IPv4 encodings; a trailing dot must
 // be stripped before checking internal DNS suffixes.
 const host=url.hostname.toLowerCase().replace(/\.+$/g,"").replace(/^\[|\]$/g,"");
 if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) throw new Error("IP-адреса запрещены. Используй публичное доменное имя.");
 const labels=host.split(".");
 const reserved=/^(localhost|local|internal|localdomain|lan|home|corp|intranet|test|invalid|example|onion|alt|arpa)$/;
 if (host.length>253 || labels.length<2 || reserved.test(labels.at(-1)) ||
    !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    !/^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(labels.at(-1))) {
  throw new Error("Локальные и внутренние адреса запрещены. Используй публичное доменное имя.");
 }
 if(url.port && url.port !== "443") throw new Error("Разрешён только стандартный HTTPS-порт 443.");
 url.hostname=host;
 return url.href;
}
function mcpSafeText(value,max=1200,secrets=[]) {
 let result=typeof value === "string"?value:String(value??"");
 for(const secret of secrets){if(typeof secret==="string"&&secret) result=result.split(secret).join("[скрыто]");}
 return result.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,"").slice(0,max);
}
function mcpSanitizeJson(value,secrets=[],depth=0) {
 if(depth>10) return null;
 if(typeof value==="string")return mcpSafeText(value,10000,secrets);
 if(value===null||typeof value==="boolean"||Number.isFinite(value))return value;
 if(Array.isArray(value))return value.slice(0,200).map(item=>mcpSanitizeJson(item,secrets,depth+1));
 if(value&&typeof value==="object"){
  const out=Object.create(null);
  for(const [key,item] of Object.entries(value).slice(0,150)) {
   const name=mcpSafeText(key,180,secrets);
   if(name&&name!== "__proto__"&&name!=="constructor"&&name!=="prototype")out[name]=mcpSanitizeJson(item,secrets,depth+1);
  }
  return out;
 }
 return null;
}
function mcpSanitizeTools(raw,secrets=[]) {
 if(!Array.isArray(raw))return [];
 const seen=new Set(),tools=[];
 for(const item of raw.slice(0,250)) {
  if(!item||typeof item.name!=="string")continue;
  const name=mcpSafeText(item.name,120,secrets);
  // Same identifier grammar as the actual proxy, not a false runnable card.
  if(!/^[\w.-]{1,120}$/.test(name)||seen.has(name))continue;
  seen.add(name);
  const schema=mcpSanitizeJson(item.inputSchema,secrets);
  tools.push({name,description:mcpSafeText(item.description,1200,secrets),inputSchema:schema&&typeof schema==="object"&&!Array.isArray(schema)?schema:{type:"object",properties:{}}});
 }
 return tools;
}
function mcpNormalizeSaved(raw){
 if(!Array.isArray(raw))return [];
 const urls=new Set(),ids=new Set(),out=[];
 for(const item of raw){
  if(!item||typeof item.id!=="string"||!item.id||item.id.length>150)continue;
  let url;try{url=mcpValidatePublicUrl(item.url);}catch(_){continue;}
  if(ids.has(item.id)||urls.has(url))continue;
  ids.add(item.id);urls.add(url);
  // No server-provided tool schemas, response text or credentials are read
  // from old persistent storage. A reconnect refreshes actual tools.
  out.push({id:item.id,name:mcpSafeText(item.name,60)||new URL(url).hostname,url,tools:[],
   lastToolCount:Math.max(0,Math.min(250,Number(item.lastToolCount??item.tools?.length)||0)),
   requiresToken:typeof item.requiresToken==="boolean"?item.requiresToken:null,
   protocolVersion:mcpSafeText(item.protocolVersion,40)||"2025-03-26"});
  if(out.length===MCP_MAX_CONNECTIONS)break;
 }
 return out;
}
function mcpLoadConnections(){
 try{mcpConnections=mcpNormalizeSaved(JSON.parse(localStorage.getItem(mcpScopeKey())||"[]"));}
 catch(_){mcpConnections=[];}
 mcpRenderConnections();
 if(typeof renderPlugins==="function")renderPlugins();
}
function mcpSaveConnections(expectedScope=mcpScopeKey()) {
 if(expectedScope!==mcpScopeKey())return false;
 try{
  localStorage.setItem(expectedScope,JSON.stringify(mcpConnections.map(server=>({
   id:server.id,name:server.name,url:server.url,lastToolCount:server.tools?.length||server.lastToolCount||0,
   requiresToken:server.requiresToken===true?true:server.requiresToken===false?false:null,
   protocolVersion:server.protocolVersion
  }))));
  if(typeof renderPlugins==="function")renderPlugins();
  return true;
 }catch(_){return false;}
}
function mcpRuntimeFor(serverOrId){
 const id=typeof serverOrId==="string"?serverOrId:serverOrId?.id;
 const runtime=mcpRuntime.get(id);
 const uid=mcpCurrentUid();
 if(runtime&&(!uid||runtime.owner!==uid||runtime.scope!==mcpScopeKey())){
  mcpRuntime.delete(id);return null;
 }
 return runtime||null;
}
