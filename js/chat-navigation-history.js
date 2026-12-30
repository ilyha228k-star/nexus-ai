"use strict";

function renderHistory() {
  const container = $("chatHistory");
  const query = $("chatSearch").value.toLowerCase().trim();

  container.innerHTML = "";

  const filtered = chats
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter(chat =>
      chat.title.toLowerCase().includes(query) ||
      chat.messages.some(message =>
        message.text.toLowerCase().includes(query)
      )
    );

  if (!filtered.length) {
    container.innerHTML =
      '<div class="history-empty">Чаты не найдены</div>';
    return;
  }

  filtered.forEach(chat => {
    const button = document.createElement("button");
    button.className = "history-item";
    if (chat.id === currentChatId) {
      button.classList.add("active");
    }

    button.textContent = chat.title;
    button.title = chat.title;
    button.addEventListener("click", () => openChat(chat.id));

    container.appendChild(button);
  });
}

$("chatSearch").addEventListener("input", renderHistory);
  function resizePrompt() {
  const prompt = $("prompt");

  prompt.style.height = "35px";

  const height = Math.min(prompt.scrollHeight, 140);
  prompt.style.height = height + "px";

  prompt.style.overflowY =
    prompt.scrollHeight > 140 ? "auto" : "hidden";
}

$("prompt").addEventListener("input", resizePrompt);
resizePrompt();
  function openChat(id) {
  const chat = chats.find(c => c.id === id);
  if (!chat) return;

  resetChatRequest();
  if (chat.multiAi) activateMultiAi();
  else deactivateMultiAi();
  currentChatId = id;
  $("chat").innerHTML = "";

  chat.messages.forEach((message, index) => {
    addMessage(message.role, message.text, false, message.provider ? message : null, [], index);
  });

  $("hero").style.display = "none";
  $("agents")?.style && ($("agents").style.display = "none");
  $("agentTitle")?.style && ($("agentTitle").style.display = "none");

  renderHistory();
  showView("chatView");
  $("pageName").textContent = chat.title;
          }
