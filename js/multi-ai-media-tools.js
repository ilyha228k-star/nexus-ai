/* Multi-AI execution: video rendering and FFmpeg processing. */
async function handleMultiAiMediaTool(event, context) {
  const { payload, feed, state, addEvent, sendToolResult } = context;
  if (event.type === "tool_request" && event.name === "video_render") {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          addEvent("Video Render · "+bridgeAgentLabel,"Рендер "+(bridgeArgs.scenes?.length||0)+" сцен · "+(bridgeArgs.width||720)+"×"+(bridgeArgs.height||1280)+" · "+(bridgeArgs.fps||24)+" FPS","status");
          try {
            const result=await runSirenaVideoRender(bridgeArgs,progress=>{state.textContent="Рендер · "+Math.round(progress*100)+"%";});
            const storedOutput=await sirenaLargeFileSave(new File([result.blob],result.name,{type:"video/mp4"}));
            const downloadUrl=URL.createObjectURL(result.blob),item=document.createElement("article");item.className="multi-live-entry message";
            const label=document.createElement("div");label.className="multi-live-entry-title";label.textContent="Video Render · MP4 готов";
            const content=document.createElement("div");content.className="multi-live-entry-body";content.textContent=result.name+" · "+formatFileSize(result.bytes)+" · "+result.frames+" кадров · "+result.duration.toFixed(1)+" сек.";
            // Use the in-memory Blob URL for the visible Download link. IndexedDB reads are async,
            // and a synthetic click after awaiting them can lose browser user activation and be blocked.
            const link=document.createElement("a");link.href=downloadUrl;link.download=result.name;link.textContent="Скачать MP4";link.style.cssText="display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
            const fileId=document.createElement("div");fileId.className="multi-live-entry-body";fileId.style.cssText="margin-top:6px;font-size:11px;opacity:.65";fileId.textContent="Сохранено в File Transfer · ID: "+storedOutput.id;
            item.append(label,content,link,fileId);feed.appendChild(item);setTimeout(()=>URL.revokeObjectURL(downloadUrl),30*60*1000);
            sendToolResult(event.id,true,JSON.stringify({success:true,output:result.name,file_id:storedOutput.id,size_bytes:result.bytes,frames:result.frames,duration:result.duration,download_ready:true}));
            state.textContent="Команда работает";
          }catch(error){const reason=String(error&&error.message||error);sendToolResult(event.id,false,"",reason);addEvent("Video Render · ошибка",reason,"error");state.textContent="Команда работает";}
  } else if (event.type === "tool_request" && event.name === "ffmpeg_process") {
          const bridgeAgentLabel=event.agent||"Агент",bridgeArgs=event.arguments||{};
          addEvent("FFmpeg · "+bridgeAgentLabel,"Операция: "+(bridgeArgs.operation||"обработка")+" · "+(bridgeArgs.input||"файл"),"status");
          try {
            const result=await runSirenaFFmpegForAgent(bridgeArgs,payload,progress=>{
              state.textContent="FFmpeg · "+Math.round(progress*100)+"%";
            });
            const storedOutput=await sirenaLargeFileSave(new File([result.blob],result.name,{type:result.blob.type||"application/octet-stream"}));
            const downloadUrl=URL.createObjectURL(result.blob);
            const item=document.createElement("article");item.className="multi-live-entry message";
            const label=document.createElement("div");label.className="multi-live-entry-title";label.textContent="FFmpeg · готово";
            const content=document.createElement("div");content.className="multi-live-entry-body";content.textContent=result.name+" · "+formatFileSize(result.bytes);
            const link=document.createElement("a");link.href=downloadUrl;link.download=result.name;link.textContent="Скачать обработанный файл";link.style.cssText="display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
            item.append(label,content,link);feed.appendChild(item);
            setTimeout(()=>URL.revokeObjectURL(downloadUrl),30*60*1000);
            sendToolResult(event.id,true,JSON.stringify({success:true,operation:result.operation,output:result.name,file_id:storedOutput.id,size_bytes:result.bytes,download_ready:true}));
            state.textContent="Команда работает";
          } catch(error) {
            const reason=String(error&&error.message||error);
            sendToolResult(event.id,false,"",reason);
            addEvent("FFmpeg · ошибка",reason,"error");
            state.textContent="Команда работает";
          }
  }
  return true;
}
