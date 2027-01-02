/* Multi-AI execution: Python, workspace, file transfer, previews and archives. */
async function handleMultiAiWorkspaceTool(event, context) {
  const { payload, feed, state, addEvent, sendToolResult } = context;
  if (event.type === "tool_request" && (event.name === "python_execute" || event.name === "file_workspace" || event.name === "file_transfer")) {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          if(event.name==="file_transfer"){
            addEvent("File Transfer · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"list"),"status");
            try{const result=await sirenaLargeFileOperation(bridgeArgs);sendToolResult(event.id,true,JSON.stringify(result));addEvent("File Transfer · результат",JSON.stringify(result).slice(0,3000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("File Transfer · ошибка",reason,"error");}
          }else if(event.name==="file_workspace"){
            addEvent("File Workspace · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"unknown")+(bridgeArgs.path?" · "+bridgeArgs.path:""),"status");
            try{const result=sirenaWorkspaceOperation(bridgeArgs);sendToolResult(event.id,true,JSON.stringify(result));addEvent("File Workspace · результат",JSON.stringify(result).slice(0,5000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("File Workspace · ошибка",reason,"error");}
          }else{
            const source=bridgeArgs.code||"";addEvent("Python Runner · "+bridgeAgentLabel,"Агент запросил выполнение Python-кода ("+source.length+" символов).","status");
            try{const output=await runSirenaPythonForAgent(source);sendToolResult(event.id,true,output);addEvent("Python Runner · результат",output,"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Python Runner · ошибка",reason,"error");}
          }

  } else if (event.type === "tool_request" && (event.name === "html_preview" || event.name === "game_test" || event.name === "zip_build")) {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          if(event.name==="html_preview"){
            addEvent("HTML Preview · "+bridgeAgentLabel,"Предпросмотр: "+(bridgeArgs.path||""),"status");
            try{const result=sirenaWorkspacePreview(bridgeArgs.path);sendToolResult(event.id,true,JSON.stringify(result));addEvent("HTML Preview · готово",JSON.stringify(result),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("HTML Preview · ошибка",reason,"error");}
          }else if(event.name==="game_test"){
            addEvent("Game Test · "+bridgeAgentLabel,"Запуск игры: "+(bridgeArgs.path||""),"status");
            try{const result=await sirenaWorkspaceTestGame(bridgeArgs.path,bridgeArgs.actions,bridgeArgs.duration_ms),encoded=JSON.stringify(result);sendToolResult(event.id,true,encoded);addEvent("Game Test · отчёт",result.note+"\n"+encoded.slice(0,4500)+(encoded.length>4500?"\n[Видимый отчёт сокращён; полный передан как результат инструмента.]":""),result.success?"message":"error");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Game Test · ошибка",reason,"error");}
          }else{
            addEvent("ZIP Builder · "+bridgeAgentLabel,"Сборка архива проекта...","status");
            try{const result=sirenaWorkspaceBuildZip(bridgeArgs.filename,bridgeArgs.paths);sendToolResult(event.id,true,JSON.stringify(result));addEvent("ZIP Builder · готово",JSON.stringify(result).slice(0,5000),"message");}
            catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("ZIP Builder · ошибка",reason,"error");}
          }
  }
  return true;
}
