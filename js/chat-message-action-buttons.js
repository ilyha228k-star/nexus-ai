"use strict";

function renderSirenaMessageActions(bubble, role, text, attachments, messageIndex) {
  if (role === "user" && String(text).trim() && attachments.every(file => file instanceof Blob)) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    actions.setAttribute("aria-label", "Действия с сообщением");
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

    // Показываем действия только после осознанного долгого нажатия.
    if (!window.__sirenaHoldActionsBound) {
      window.__sirenaHoldActionsBound = true;
      document.addEventListener("pointerdown", event => {
        if (!event.target.closest(".message.user")) {
          document.querySelectorAll(".message.user .bubble.show-actions").forEach(node => node.classList.remove("show-actions"));
        }
      });
    }

    let holdTimer = null;
    let holdTriggered = false;
    const startHold = event => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.target.closest(".message-actions")) return;
      holdTriggered = false;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        holdTriggered = true;
        document.querySelectorAll(".message.user .bubble.show-actions").forEach(node => node.classList.remove("show-actions"));
        bubble.classList.add("show-actions");
      }, 500);
    };
    const cancelHold = () => clearTimeout(holdTimer);
    bubble.addEventListener("pointerdown", startHold);
    bubble.addEventListener("pointerup", cancelHold);
    bubble.addEventListener("pointerleave", cancelHold);
    bubble.addEventListener("pointercancel", cancelHold);
    bubble.addEventListener("contextmenu", event => {
      if (event.pointerType !== "mouse") event.preventDefault();
    });
  }

  if (role === "assistant" && String(text).trim()) {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "message-copy";
    copyButton.innerHTML = '<span aria-hidden="true">▢</span>';
    copyButton.setAttribute("aria-label", "Копировать ответ");
    copyButton.title = "Копировать ответ";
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
        copyButton.innerHTML = '<span aria-hidden="true">✓</span>';
        copyButton.setAttribute("aria-label", "Скопировано");
        copyButton.title = "Скопировано";
        copyButton.classList.add("copied");
        setTimeout(() => {
          copyButton.innerHTML = '<span aria-hidden="true">▢</span>';
          copyButton.setAttribute("aria-label", "Копировать ответ");
          copyButton.title = "Копировать ответ";
          copyButton.classList.remove("copied");
        }, 1500);
      } catch (error) { copyButton.textContent = "Не удалось скопировать"; }
    });
    actions.appendChild(copyButton);
    bubble.appendChild(actions);
  }
}
