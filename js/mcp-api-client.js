"use strict";
/* Authenticated, bounded proxy client. Retries of external tool calls are never
   automatic: a failed request may already have reached the remote service. */
async function mcpPost(payload,{signal}={}) {
 const user=sirenaAuth?.currentUser;
 if(!user)throw new Error("Для использования MCP Hub сначала войди в аккаунт SIRENA.");
 const uid=user.uid, token=String(payload.token||"");
 const url=mcpValidatePublicUrl(payload.url);
 if(token.length>4096||/[\r\n\u0000-\u001F\u007F]/.test(token))throw new Error("Некорректный Bearer token.");
 const controller=new AbortController();
 const abort=()=>controller.abort(signal?.reason);
 if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});
 const timer=setTimeout(()=>controller.abort(),payload.action==="connect"?60000:25000);
 let idToken="";
 try{
  idToken=await user.getIdToken();
  if(controller.signal.aborted)throw new Error("Запрос отменён или истекло время ожидания.");
  if(sirenaAuth?.currentUser?.uid!==uid)throw new Error("Аккаунт изменился. Повтори запрос после входа.");
  const response=await fetch(API_BASE+"/mcp/proxy",{
   method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+idToken},
   body:JSON.stringify({...payload,url,token}),signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error"
  });
  const data=await response.json().catch(()=>null);
  if(controller.signal.aborted)throw new Error("Запрос отменён или истекло время ожидания.");
  if(sirenaAuth?.currentUser?.uid!==uid)throw new Error("Аккаунт изменился. Повтори запрос после входа.");
  if(!response.ok||!data||data.success!==true)throw new Error(mcpSafeText(data?.error||"MCP запрос завершился ошибкой ("+response.status+").",500,[token,idToken]));
  return data;
 }catch(error){
  if(controller.signal.aborted)throw new Error(signal?.aborted?"Запрос отменён.":"MCP не ответил вовремя. Не повторяй вызов автоматически: сервер мог выполнить действие.");
  throw new Error(mcpSafeText(error?.message||"Ошибка MCP.",500,[token,idToken]));
 }finally{
  clearTimeout(timer);signal?.removeEventListener("abort",abort);
 }
}
