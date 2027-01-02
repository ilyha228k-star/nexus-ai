/* Optional staged approval gate. Normal Content Flow requests render the complete video directly. */
function getSirenaAnimationsGate(payload, chatIdOverride) {
  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  const readText = value => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(part => typeof part === "string" ? part : String(part?.text || "")).join(" ");
    return String(value?.text || "");
  };
  const allText = messages.map(message => readText(message?.content)).join("\n") + "\n" + String(payload?.message || payload?.prompt || "");
  const chatId = String(chatIdOverride || (typeof currentChatId !== "undefined" && currentChatId) || "active");
  const key = "sirenaAnimationsGate:" + chatId;
  let storedStage = null;
  try { storedStage = localStorage.getItem(key); } catch (_) {}
  if (window.__sirenaAnimationsStages && window.__sirenaAnimationsStages[key]) storedStage = window.__sirenaAnimationsStages[key];

  // A style/animatic approval sequence is opt-in only. Merely using Content Flow must
  // never force a one-second preview or ask the user to approve a visual style.
  if (!allText.includes("[SIRENA ANIMATIONS — APPROVAL REQUIRED]") && !storedStage) return null;

  let stage = storedStage || "style_preview";
  const userMessages = messages.filter(message => message?.role === "user");
  const latestUser = readText(payload?.message || payload?.prompt || (userMessages.length ? userMessages[userMessages.length - 1]?.content : "")).trim();
  const negative = /^(?:нет|no|not yet)(?:\s|[,!.]|$)/i.test(latestUser) || /не\s*(?:утверждаю|одобряю|подтверждаю|согласен|согласна|approve)/i.test(latestUser);
  const affirmative = /^(?:yes|yep|approve|approved)\b/i.test(latestUser) || /^(?:да|ок|окей|подтверждаю|согласен|согласна|принимаю)(?:\s|[,!.]|$)/i.test(latestUser) || /(?:утверждаю|одобряю|подтверждаю|согласен|согласна|принимаю|approved|approve|можно дальше|давай дальше|продолжай|поехали)/i.test(latestUser);
  const correction = /(?:поправ|измени|исправ|добав|убери|замени|поменяй|поменять|переработай|не нравится|хочу иначе)/i.test(latestUser);
  if (!negative && !correction && affirmative && stage === "awaiting_style_approval") stage = "animatic";
  return { key, stage };
}

function setSirenaAnimationsStage(gate, nextStage) {
  if (!gate || !gate.key) return;
  if (!window.__sirenaAnimationsStages) window.__sirenaAnimationsStages = {};
  window.__sirenaAnimationsStages[gate.key] = nextStage;
  try { localStorage.setItem(gate.key, nextStage); } catch (_) {}
}

function clearSirenaAnimationsStage(gate) {
  if (!gate || !gate.key) return;
  if (window.__sirenaAnimationsStages) delete window.__sirenaAnimationsStages[gate.key];
  try { localStorage.removeItem(gate.key); } catch (_) {}
}

function validateSirenaAnimationsRenderGate(gate, args) {
  if (!gate) return null;
  const limits = gate.stage === "style_preview" || gate.stage === "awaiting_style_approval"
    ? { duration: 1, width: 480, height: 854, fps: 12, label: "style-frame preview" }
    : gate.stage === "animatic"
      ? { duration: 3, width: 540, height: 960, fps: 12, label: "animatic" }
      : { duration: 8, width: 720, height: 1280, fps: 24, label: "final render" };
  const scenes = Array.isArray(args.scenes) ? args.scenes : [];
  const duration = scenes.reduce((sum, scene) => sum + Math.max(0, Number(scene?.duration) || 0), 0);
  const width = Number(args.width || 720), height = Number(args.height || 1280), fps = Number(args.fps || 24);
  if (duration > limits.duration || width > limits.width || height > limits.height || fps > limits.fps) {
    return "Этап Animations: сейчас разрешён только " + limits.label + " — максимум " + limits.duration + " сек., " + limits.width + "×" + limits.height + " и " + limits.fps + " FPS. Покажи результат и дождись явного подтверждения пользователя перед следующим этапом.";
  }
  return null;
}

/* Multi-AI execution: video rendering and FFmpeg processing. */
async function handleMultiAiMediaTool(event, context) {
  const { payload, feed, state, addEvent, addArtifact, sendToolResult, isActive = () => true, signal, gateId } = context;
  if (event.type === "tool_request" && event.name === "video_render") {
    const bridgeAgentLabel = event.agent || "Агент", bridgeArgs = event.arguments || {};
    const animationGate = getSirenaAnimationsGate(payload, gateId);
    const gateError = validateSirenaAnimationsRenderGate(animationGate, bridgeArgs);
    if (gateError) {
      sendToolResult(event.id, false, "", gateError);
      addEvent("Animations · подтверждение этапа", gateError, "warning");
      return true;
    }
    addEvent("Video Render · " + bridgeAgentLabel, "Рендер " + (bridgeArgs.scenes?.length || 0) + " сцен · " + (bridgeArgs.width || 720) + "×" + (bridgeArgs.height || 1280) + " · " + (bridgeArgs.fps || 24) + " FPS", "status");
    try {
      const preferNative=!animationGate&&context.videoJob?.preferNative===true&&
        !sirenaNativeJobIsDraft(context.videoJob)&&sirenaNativeStandaloneArgsEligible(bridgeArgs);
      const result = await runSirenaVideoRender(bridgeArgs, progress => { if (isActive()) state.textContent = "Рендер · " + Math.round(progress * 100) + "%"; }, signal, {preferNative});
      if (!isActive()) return true;
      const storedOutput = await sirenaLargeFileSave(new File([result.blob], result.name, { type: "video/mp4" }), signal);
      if (!isActive()) return true;
      const publish = !context.videoJob || await context.videoJob.accept(event, result, storedOutput.id, signal);
      if (!isActive()) return true;
      const downloadUrl = URL.createObjectURL(result.blob);
      const artifactTitle = !animationGate ? "Готовое видео" : (["style_preview", "awaiting_style_approval"].includes(animationGate.stage) ? "Style frame preview" : animationGate.stage === "animatic" ? "Animatic preview" : "Финальный рендер");
      if (publish && addArtifact) {
        // Final Animations cards are retained in this tab's bounded run history.
        // Give the card its own URL; the process/feed link still expires after
        // 30 minutes. The Animations session explicitly revokes card URLs.
        const cardUrl=context.videoJob?URL.createObjectURL(result.blob):downloadUrl;
        addArtifact(artifactTitle, result.name + " · " + formatFileSize(result.bytes) + (context.videoJob?"":" · File ID: " + storedOutput.id), cardUrl, result.name, "video/mp4");
      }
      const item = document.createElement("article"); item.className = "multi-live-entry message";
      const label = document.createElement("div"); label.className = "multi-live-entry-title"; label.textContent = publish ? "Video Render · MP4 готов" : "Video Render · сегмент";
      const content = document.createElement("div"); content.className = "multi-live-entry-body"; content.textContent = result.name + " · " + formatFileSize(result.bytes) + " · " + result.frames + " кадров · " + result.duration.toFixed(1) + " сек.";
      const link = document.createElement("a"); link.href = downloadUrl; link.download = result.name; link.textContent = "Скачать MP4";
      link.style.cssText = "display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
      const fileId = document.createElement("div"); fileId.className = "multi-live-entry-body"; fileId.style.cssText = "margin-top:6px;font-size:11px;opacity:.65"; fileId.textContent = "Сохранено в File Transfer · ID: " + storedOutput.id;
      item.append(label, content, link, fileId); feed.appendChild(item);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 30 * 60 * 1000);
      sendToolResult(event.id, true, JSON.stringify({ success: true, output: result.name, file_id: storedOutput.id, size_bytes: result.bytes, frames: result.frames, duration: result.duration, download_ready: true }));
      if (animationGate) {
        if (animationGate.stage === "style_preview" || animationGate.stage === "awaiting_style_approval") {
          setSirenaAnimationsStage(animationGate, "awaiting_style_approval");
          addEvent("Animations · style frame готов", "Предпросмотр сохранён. Ждём подтверждения направления перед animatic.", "status");
        } else if (animationGate.stage === "animatic") {
          setSirenaAnimationsStage(animationGate, "final");
          addEvent("Animations · animatic проверен", "Предварительная сборка готова; команда переходит к финальному рендеру.", "status");
        } else {
          setSirenaAnimationsStage(animationGate, "postprocess");
          addEvent("Animations · финальный рендер готов", "Видео сохранено. Доступна финальная обработка звука и упаковка.", "status");
        }
      }
      state.textContent = "Команда работает";
    } catch (error) {
      if (!isActive()) return true;
      const reason = String(error && error.message || error);
      sendToolResult(event.id, false, "", reason);
      addEvent("Video Render · ошибка", reason, "error");
      state.textContent = "Команда работает";
    }
  } else if (event.type === "tool_request" && event.name === "ffmpeg_process") {
    const bridgeAgentLabel = event.agent || "Агент", bridgeArgs = event.arguments || {};
    const animationGate = getSirenaAnimationsGate(payload, gateId);
    if (animationGate && !["final", "postprocess", "complete"].includes(animationGate.stage)) {
      const reason = "Сначала утверди style frame и заверши animatic и финальный рендер. FFmpeg-постобработка разрешена только после финального рендера.";
      sendToolResult(event.id, false, "", reason);
      addEvent("Animations · ожидание подтверждения", reason, "warning");
      return true;
    }
    addEvent("FFmpeg · " + bridgeAgentLabel, "Операция: " + (bridgeArgs.operation || "обработка") + " · " + (bridgeArgs.input || "файл"), "status");
    try {
      const verifiedTarget=gateId==="animations-local"&&bridgeArgs.operation==="mux_audio"?context.videoJob?.audioMuxTarget:null;
      if(verifiedTarget&&verifiedTarget.videoId!==bridgeArgs.video_id)throw Error("Проверенная длительность относится к другому видео.");
      const runtime=verifiedTarget?{audioMuxTarget:verifiedTarget.duration}:{};
      const result = await runSirenaFFmpegForAgent(bridgeArgs, payload, progress => { if (isActive()) state.textContent = "FFmpeg · " + Math.round(progress * 100) + "%"; }, signal,runtime);
      if (!isActive()) return true;
      const storedOutput = await sirenaLargeFileSave(new File([result.blob], result.name, { type: result.blob.type || "application/octet-stream" }), signal);
      if (!isActive()) return true;
      const publish = !context.videoJob || await context.videoJob.accept(event, result, storedOutput.id, signal);
      if (!isActive()) return true;
      const downloadUrl = URL.createObjectURL(result.blob);
      if (publish && addArtifact && /^(video|audio)\//i.test(String(result.blob.type || ""))) {
        const cardUrl=context.videoJob?URL.createObjectURL(result.blob):downloadUrl;
        addArtifact(context.videoJob?"Готовое видео":"Результат обработки", result.name + " · " + formatFileSize(result.bytes) + (context.videoJob?"":" · File ID: " + storedOutput.id), cardUrl, result.name, result.blob.type);
      }
      const item = document.createElement("article"); item.className = "multi-live-entry message";
      const label = document.createElement("div"); label.className = "multi-live-entry-title"; label.textContent = "FFmpeg · готово";
      const content = document.createElement("div"); content.className = "multi-live-entry-body"; content.textContent = result.name + " · " + formatFileSize(result.bytes);
      const link = document.createElement("a"); link.href = downloadUrl; link.download = result.name; link.textContent = "Скачать обработанный файл";
      link.style.cssText = "display:inline-flex;margin-top:9px;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
      item.append(label, content, link); feed.appendChild(item);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 30 * 60 * 1000);
      sendToolResult(event.id, true, JSON.stringify({ success: true, operation: result.operation, output: result.name, file_id: storedOutput.id, size_bytes: result.bytes, download_ready: true }));
      if (animationGate) setSirenaAnimationsStage(animationGate, "complete");
      state.textContent = "Команда работает";
    } catch (error) {
      if (!isActive()) return true;
      const reason = String(error && error.message || error);
      sendToolResult(event.id, false, "", reason);
      addEvent("FFmpeg · ошибка", reason, "error");
      state.textContent = "Команда работает";
    }
  }
  return true;
}
