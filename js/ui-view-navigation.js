function showView(viewId) {
  if (typeof viewId !== "string" || !$(viewId)) return;
  const screen = viewId === "memoryView" ? "settingsView" : viewId;
  if (viewId === "memoryView") activateSettingsTab("memory");
  if (viewId === "settingsView" && $("memoryView").classList.contains("active")) activateSettingsTab(document.querySelector("[data-settings-tab]").dataset.settingsTab);
  document.querySelectorAll(".view").forEach(view => {
    view.classList.toggle("active", view.id === screen);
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
    chatView: chats.find(chat => chat.id === currentChatId)?.title || "Новый чат",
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
    if (button.dataset.view === "chatView" && (multiAiMode || multiAiActivationTimer)) {
      newChat();
      return;
    }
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
