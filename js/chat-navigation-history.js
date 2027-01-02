"use strict";

// Only explicit navigation actions call this guard. Account resets and cloud
// hydration must remain synchronous, unconditional privacy-safe operations.
function confirmSirenaDraftDiscard() {
  const hasDraft = Boolean($("prompt")?.value.trim()) || selectedAttachments.length > 0;
  return !hasDraft || window.confirm("Черновик и вложения не сохранены. Перейти в другой чат и удалить их?");
}

let sirenaHistorySignature = null;
function renderHistory() {
  if (typeof syncSirenaChatExport === "function") syncSirenaChatExport();
  const container = $("chatHistory");
  if (!container) return;
  const query = String($("chatSearch")?.value || "").toLocaleLowerCase().trim();

  const sorted = chats.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const filtered = query ? sorted.filter(chat =>
    String(chat.title || "").toLocaleLowerCase().includes(query) ||
    chat.messages.some(message => String(message.text || "").toLocaleLowerCase().includes(query) ||
      (Array.isArray(message.attachments) && message.attachments.some(file => String(file?.name || "").toLocaleLowerCase().includes(query))))
  ) : sorted;
  // Updating an already-top chat after a token stream should not rebuild the
  // entire sidebar, lose scroll position or remove keyboard focus.
  const signature = JSON.stringify([currentChatId, filtered.length ? "" : query, filtered.map(item => [item.id, item.title])]);
  if (sirenaHistorySignature === signature && container.childElementCount) return;
  sirenaHistorySignature = signature;

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = query ? "Чаты не найдены" : "Пока нет переписок";
    container.replaceChildren(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  filtered.forEach(chat => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    if (chat.id === currentChatId) {
      button.classList.add("active");
      button.setAttribute("aria-current", "true");
    }
    const title = String(chat.title || "Новый чат");
    button.textContent = title;
    button.title = title;
    button.addEventListener("click", () => {
      // Selecting the current conversation merely reveals it. Do not abort a
      // running request or rebuild its active stream/tools panel.
      if (chat.id === currentChatId) {
        if (!$("chatView").classList.contains("active")) showView("chatView");
        else $("sidebar")?.classList.remove("open");
        return;
      }
      if (confirmSirenaDraftDiscard()) openChat(chat.id);
    });
    fragment.appendChild(button);
  });
  container.replaceChildren(fragment);
}

$("chatSearch").addEventListener("input", renderHistory);

function resizePrompt() {
  const prompt = $("prompt");
  // The current layout uses native field-sizing:content; writing an inline
  // height and reading scrollHeight on every keypress forces a layout flush.
  if (typeof CSS !== "undefined" && CSS.supports("field-sizing", "content")) {
    prompt.style.removeProperty("height");
    prompt.style.removeProperty("overflow-y");
    return;
  }
  prompt.style.height = "35px";
  const height = Math.min(prompt.scrollHeight, 140);
  prompt.style.height = height + "px";
  prompt.style.overflowY = prompt.scrollHeight > 140 ? "auto" : "hidden";
}
$("prompt").addEventListener("input", () => {
  $("prompt").setCustomValidity("");
  resizePrompt();
});
resizePrompt();

function openChat(id) {
  const chat = chats.find(c => c.id === id);
  if (!chat) return;
  const changed = currentChatId !== id;
  resetChatRequest();
  if (chat.multiAi) activateMultiAi();
  else deactivateMultiAi();
  currentChatId = id;
  if (changed) {
    selectedAttachments.length = 0;
    renderAttachments();
    closeAttachMenu();
    $("prompt").value = "";
    $("prompt").setCustomValidity("");
    resizePrompt();
  }
  clearSirenaChatMessages();
  // Build the history in one pass, then scroll once.
  chat.messages.forEach((message, index) => {
    addMessage(message.role, message.text, false, message.provider || message.incomplete === true ? message : null, sirenaChatFilesForEntry(message), index, { scroll: false });
  });
  $("hero").style.display = chat.messages.length ? "none" : "";
  if ($("agents")) $("agents").style.display = "none";
  if ($("agentTitle")) $("agentTitle").style.display = "none";
  renderHistory();
  showView("chatView");
  $("pageName").textContent = chat.title;
  const content = document.querySelector(".content");
  if (content) content.scrollTop = content.scrollHeight;
}
