"use strict";

function renderSirenaMessageActions(bubble, role, text, attachments, messageIndex) {
  if (role === "user" && String(text).trim() && !attachments.length) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const storedIndex = Number.isInteger(messageIndex) ? messageIndex : (() => {
      const activeChat = chats.find(item => item.id === currentChatId);
      return activeChat ? activeChat.messages.length : -1;
    })();
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "message-copy";
    editButton.textContent = "Изменить";
    editButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, true));
    const retryButton = document.createElement("button");
    retryButton.type = "button";
    retryButton.className = "message-copy";
    retryButton.textContent = "Повторить";
    retryButton.addEventListener("click", () => editAndRepeatUserMessage(storedIndex, false));
    actions.append(editButton, retryButton);
    bubble.appendChild(actions);
  }

  if (role === "assistant" && String(text).trim()) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "message-copy";
    copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
    copyButton.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(String(text));
        } else {
          const field = document.createElement("textarea");
          field.value = String(text);
          document.body.appendChild(field);
          field.select();
          document.execCommand("copy");
          field.remove();
        }
        copyButton.innerHTML = '<span aria-hidden="true">✓</span> Скопировано';
        copyButton.classList.add("copied");
        setTimeout(() => {
          copyButton.innerHTML = '<span aria-hidden="true">▢</span> Копировать';
          copyButton.classList.remove("copied");
        }, 1500);
      } catch (error) { copyButton.textContent = "Не удалось скопировать"; }
    });
    actions.appendChild(copyButton);
    bubble.appendChild(actions);
  }
}
