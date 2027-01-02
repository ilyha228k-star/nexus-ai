"use strict";

function sirenaChatRequestOptions() {
  return {
    provider: getSelectedProvider(),
    thinkingLevel: $("thinkingLevel").value,
    optimize: $("multiAiOptimize") ? $("multiAiOptimize").checked : true,
    subagents: $("multiAiSubagents") ? $("multiAiSubagents").checked : true,
    multiAiMode: Boolean(multiAiMode)
  };
}

// Keep preflight side-effect free so an invalid edit cannot delete history.
function validateSirenaChatDraft(message, attachments, requestOptions) {
  if (sirenaPrivateModeActive() && (!sirenaAuth?.currentUser?.uid || sirenaLocalWorkspaceUid !== sirenaAuth.currentUser.uid)) {
    return {error:"Личный режим SIRENA: войди в аккаунт владельца."};
  }
  const workspaceError=validateSirenaWorkspaceSnapshots(attachments,requestOptions);
  if(workspaceError)return {error:workspaceError};
  const plan = planSirenaChatAttachments(attachments);
  const localPlan = plan.filter(item => !item.inline);
  if (sirenaPrivateModeActive() && (requestOptions.multiAiMode || localPlan.length || plan.some(item => item.media))) {
    return {error:"В личном режиме команда с клиентскими инструментами отключена. Используй обычный текстовый чат или Animations."};
  }
  const referenceSpace = addSirenaLargeFilesContext("", localPlan.map(({ file, mime }) => ({
    id: "x".repeat(36), name: file.name, size: file.size, mime_type: mime
  }))).length;
  const available = SIRENA_CHAT_MESSAGE_LIMIT - referenceSpace - sirenaWorkspaceSnapshotContext(attachments).length;
  if (message.length > available) {
    return { error: "Введите не более " + available + " символов для этого запроса. Большой текст можно прикрепить отдельным файлом." };
  }
  const visuals = plan.filter(item => item.inline && SIRENA_INLINE_VISUAL_TYPES.has(item.mime));
  if (visuals.some(item => item.mime === "application/pdf")) {
    return { error: "Qwen пока не читает PDF напрямую. Извлеки текст или приложи изображения нужных страниц." };
  }
  if (visuals.length > 3) {
    return { error: "Qwen поддерживает до трёх изображений за один запрос. Убери лишние вложения." };
  }
  if (sirenaExperimentalProvider(requestOptions.provider) && visuals.length) {
    return { error: "Экспериментальная модель пока поддерживает только текстовые запросы. Для изображений выбери Auto." };
  }
  if (sirenaExperimentalProvider(requestOptions.provider) &&
      (requestOptions.multiAiMode || localPlan.length || plan.some(item => item.media))) {
    return { error: "Экспериментальная модель пока недоступна для Multi-AI и клиентских инструментов. Выбери Auto." };
  }
  return { plan };
}

// A single, ephemeral offer attached to the last failed text-only Kimi turn.
// Do not add another user message, copy memory/history/files, or switch the
// saved provider. The next send, chat navigation or account change expires it.
let sirenaKimiReserveOffer = null;
function clearSirenaKimiReserveOffer() {
  sirenaKimiReserveOffer?.element.remove();
  sirenaKimiReserveOffer = null;
}
function sirenaKimiReserveTurnIsCurrent(offer) {
  return offer && currentChatId === offer.chatId &&
    sirenaAuth?.currentUser?.uid === offer.uid && sirenaLocalWorkspaceUid === offer.uid &&
    chats.find(chat => chat.id === offer.chatId)?.messages.at(-1) === offer.userEntry;
}
function offerSirenaKimiChatReserve(userEntry, message, requestOptions) {
  const user = sirenaAuth?.currentUser;
  const errorBubble = $("chat").lastElementChild?.querySelector(".bubble");
  if (!sirenaKimiChatReserveConfigured || !user?.uid || sirenaLocalWorkspaceUid !== user.uid || typeof user.getIdToken !== "function" ||
      requestOptions.provider !== "kimi-k31" || !message.trim() || !errorBubble ||
      chats.find(chat => chat.id === currentChatId)?.messages.at(-1) !== userEntry) return;
  clearSirenaKimiReserveOffer();
  const element = document.createElement("div");
  element.className = "kimi-reserve-offer";
  element.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "option";
  button.textContent = "Попробовать DeepSeek · бесплатно";
  button.dataset.kimiReserve = "true";
  const note = document.createElement("small");
  note.textContent = "Только владелец. Повторить исходный текст без истории, памяти и файлов.";
  element.append(button, note);
  errorBubble.append(element);
  const offer = {element, chatId:currentChatId, uid:user.uid, userEntry, message, thinkingLevel:requestOptions.thinkingLevel};
  sirenaKimiReserveOffer = offer;
  button.addEventListener("click", event => {
    if (!event.isTrusted || busy || sirenaKimiReserveOffer !== offer || !element.isConnected ||
        !sirenaKimiChatReserveConfigured || !sirenaKimiReserveTurnIsCurrent(offer) ||
        !$("chatView").classList.contains("active")) return;
    // Remove/consume the offer synchronously before the first await.
    clearSirenaKimiReserveOffer();
    errorBubble.closest(".message")?.remove();
    runSirenaKimiChatReserve(offer);
  });
}
async function runSirenaKimiChatReserve(offer) {
  const controller = new AbortController();
  currentController = controller;
  busy = true;
  stoppedByUser = false;
  setSendButtonMode(true);
  const typing = createThinking();
  controller.signal.addEventListener("abort", () => typing.remove(), {once:true});
  const current = () => currentController === controller && !controller.signal.aborted && sirenaKimiReserveTurnIsCurrent(offer);
  try {
    if (!current()) return;
    const idToken = await sirenaAuth.currentUser.getIdToken();
    if (!current()) return;
    if (typeof idToken !== "string" || !idToken) throw new Error("Войди в аккаунт владельца SIRENA.");
    const response = await fetch(API_BASE + "/chat", {
      method:"POST",
      headers:{"Content-Type":"application/json", Authorization:"Bearer " + idToken},
      redirect:"error",
      body:JSON.stringify({kimi_chat_reserve:true,provider:"deepseek-reserve",message:offer.message,thinking_level:offer.thinkingLevel}),
      signal:controller.signal
    });
    const data = await response.json().catch(() => null);
    if (!current()) return;
    if (!response.ok) {
      const status = response.status === 502 ? data?.upstream_status : response.status;
      throw new Error(status === 429 ? (data?.upstream_status === 429 ? "Лимит бесплатного DeepSeek исчерпан." : "Лимит запросов SIRENA. Попробуй позже.") :
        [401,403].includes(response.status) ? "Ручной резерв доступен только владельцу SIRENA." :
        [401,403].includes(status) ? "Ошибка доступа к бесплатному DeepSeek." :
        status === 402 ? "Бесплатный маршрут отклонён. Платная модель не использовалась." : "DeepSeek не ответил. Повторной попытки не будет.");
    }
    if (data?.success !== true || data.provider !== "deepseek-reserve" ||
        data.model !== "deepseek/deepseek-v4.1-flash-1214:free" || data.requested_model !== data.model ||
        data.fallback_from !== "kimi-k31" || !Array.isArray(data.tool_calls) || data.tool_calls.length ||
        typeof data.reply !== "string" || !data.reply.trim() || /^\s*<think>/i.test(data.reply)) {
      throw new Error("Ответ точной бесплатной модели не подтверждён.");
    }
    // Existing renderer persists the actual provider/model and fallback tag.
    renderSirenaChatApiResponse(data, typing, {thinkingLevel:offer.thinkingLevel,multiAiMode:false});
  } catch (error) {
    if (current()) {
      // Do not display credentials or raw fetch/auth/provider response errors.
      typing.remove();
      addMessage("assistant", error instanceof TypeError ? "DeepSeek: сбой соединения." :
        ["Войди в аккаунт владельца SIRENA.","Лимит бесплатного DeepSeek исчерпан.","Лимит запросов SIRENA. Попробуй позже.","Ручной резерв доступен только владельцу SIRENA.",
        "Ошибка доступа к бесплатному DeepSeek.","Бесплатный маршрут отклонён. Платная модель не использовалась.","DeepSeek не ответил. Повторной попытки не будет.",
        "Ответ точной бесплатной модели не подтверждён."].includes(error.message) ? error.message : "Ручной резерв недоступен.",false);
    }
  } finally {
    typing.remove();
    finishSirenaChatRequest(controller, $("prompt"));
  }
}

async function sendMessage() {
  if (busy) return;

  const prompt = $("prompt");
  const message = prompt.value.trim();
  const attachments = [...selectedAttachments];
  if (!message && !attachments.length) return;
  clearSirenaKimiReserveOffer();
  prompt.setCustomValidity("");

  const requestOptions = sirenaChatRequestOptions();
  const preflight = validateSirenaChatDraft(message, attachments, requestOptions);
  if (preflight.error) {
    prompt.setCustomValidity(preflight.error);
    prompt.reportValidity();
    prompt.focus();
    return;
  }
  const { plan } = preflight;
  const controller = new AbortController();
  let typing, reserveUserEntry = null;
  try {
    const request = beginSirenaChatRequest(prompt, message, attachments, controller);
    const { history, userEntry } = request;
    typing = request.typing;
    controller.signal.addEventListener("abort", () => typing.remove(), { once: true });
    const { attachmentData, largeAttachmentRefs, requiresMultiAi } =
      await prepareSirenaChatAttachments(attachments, controller.signal);
    controller.signal.throwIfAborted();
    if (userEntry?.attachments && largeAttachmentRefs.length) {
      let localIndex = 0;
      plan.forEach((item, index) => {
        if (!item.inline) userEntry.attachments[index].localId = largeAttachmentRefs[localIndex++]?.id;
      });
      saveChats();
    }
    const rawWithFiles = addSirenaLargeFilesContext(message, largeAttachmentRefs) + sirenaWorkspaceSnapshotContext(attachments);
    const requestMessage = buildSirenaRequestMessage(rawWithFiles, { memoryQuery: message });

    if (requestOptions.provider === "kimi-k31" && !requestOptions.multiAiMode &&
        !attachments.length && !requiresMultiAi && !largeAttachmentRefs.length) reserveUserEntry = userEntry;
    const routeHandled = await trySirenaChatSpecialRoutes({
      requestMessage,
      attachments,
      attachmentData,
      largeAttachmentRefs,
      history,
      requiresMultiAi,
      requestOptions,
      signal: controller.signal,
      typing
    });
    controller.signal.throwIfAborted();
    if (routeHandled) {
      if (typeof captureSirenaAutomaticMemory === "function" && message) captureSirenaAutomaticMemory(message);
      return;
    }

    const data = await requestSirenaChatApi({
      requestMessage,
      attachmentData,
      history,
      requestOptions,
      signal: controller.signal
    });

    controller.signal.throwIfAborted();
    if (data && data.success && typeof data.reply === "string" && data.reply.trim() && typeof captureSirenaAutomaticMemory === "function" && message) captureSirenaAutomaticMemory(message);
    renderSirenaChatApiResponse(data, typing, requestOptions);
    if (reserveUserEntry && !(data?.success === true && typeof data.reply === "string" && data.reply.trim())) {
      offerSirenaKimiChatReserve(reserveUserEntry,message,requestOptions);
    }

  } catch (error) {
    if (controller === currentController) {
      handleSirenaChatRequestError(error, typing);
      if (reserveUserEntry && !controller.signal.aborted && error?.name !== "AbortError" && !sirenaPrivateModeDenial(error)) {
        offerSirenaKimiChatReserve(reserveUserEntry,message,requestOptions);
      }
    }
  } finally {
    finishSirenaChatRequest(controller, prompt);
  }
}
