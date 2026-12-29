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

  currentChatId = id;
  $("chat").innerHTML = "";

  chat.messages.forEach((message, index) => {
    addMessage(message.role, message.text, false, message.provider ? message : null, [], index);
  });

  $("hero").style.display = "none";
  $("agents")?.style && ($("agents").style.display = "none");
  $("agentTitle")?.style && ($("agentTitle").style.display = "none");
  $("suggestions").style.display = "none";

  $("pageName").textContent = chat.title;
  renderHistory();
  showView("chatView");
          }
/* =========================
   NAVIGATION
========================= */

function showView(viewId) {
  if (typeof viewId !== "string" || !$(viewId)) return;
  document.querySelectorAll(".view").forEach(view => {
    view.classList.toggle("active", view.id === viewId);
  });
  document.body.classList.toggle("origin-mode", viewId.startsWith("origin"));
  if(viewId.startsWith("origin")) originSetTab(viewId);

  document.querySelectorAll(".nav-btn").forEach(button => {
    const isMultiAiButton = button.id === "sidebarMultiAi";
    const isChatButton = button.dataset.view === "chatView";
    const active = isMultiAiButton
      ? viewId === "chatView" && multiAiMode
      : button.dataset.view === viewId && !(isChatButton && multiAiMode);
    button.classList.toggle("active", active);
  });

  const names = {
    chatView: "Новый чат",
    toolsView: "Инструменты",
    originView: "Создай свою ИИ",
    originModelsView: "Мои модели",
    originAnalyticsView: "Аналитика",
    originChatView: "Чат с моей ИИ",
    settingsView: "Настройки",
    memoryView: "Долговременная память",
    extensionsView: "Навыки и плагины",
    mcpHubView: "MCP Hub",
    animationsView: "Animations"
  };

  $("pageName").textContent = names[viewId] || "SIRENA AI";

document.querySelector(".composer").style.display =
  viewId === "chatView" ? "flex" : "none";

document.querySelector(".footer").style.display =
  viewId === "chatView" ? "block" : "none";

$("sidebar").classList.remove("open");
  }
document.querySelectorAll(".nav-btn[data-view]").forEach(button => {
  button.addEventListener("click", () => {
    showView(button.dataset.view);
  });
});
$("menuBtn").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});
document.addEventListener("click", event => {
  const sidebar = $("sidebar");
  const menuBtn = $("menuBtn");

  if (
    sidebar.classList.contains("open") &&
    !sidebar.contains(event.target) &&
    !menuBtn.contains(event.target)
  ) {
    sidebar.classList.remove("open");
  }
});
/* =========================
   CHAT MESSAGES
========================= */
