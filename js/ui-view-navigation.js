function showView(viewId) {
  if (typeof viewId !== "string" || !$(viewId)) return;
  const screen = viewId === "memoryView" ? "settingsView" : viewId;
  // Closing either editor host ends the one-step AI undo lifetime.
  const priorView=document.querySelector(".view.active")?.id;
  if(priorView!==screen&&["toolsView","extensionsView"].includes(priorView)&&typeof clearSirenaWorkspacePatchUndo==="function")
    clearSirenaWorkspacePatchUndo();
  if(priorView!==screen&&["toolsView","extensionsView"].includes(priorView)&&typeof clearSirenaWorkspaceDiff==="function")
    clearSirenaWorkspaceDiff();
  if(priorView!==screen&&["toolsView","extensionsView"].includes(priorView)&&typeof clearSirenaManualGameCheck==="function")
    clearSirenaManualGameCheck();
  const workspace = $("sirenaFileWorkspace");
  const mount = $("workshopMount");
  const legacyMount = $("workspaceLegacyMount");
  // One File Workspace and one set of controls: retain the legacy Plugins entry
  // while exposing it directly in the Workshop. Moving a node preserves handlers.
  if (workspace && mount && legacyMount) {
    if (viewId === "toolsView" && workspace.parentElement !== mount) mount.appendChild(workspace);
    else if (viewId !== "toolsView" && workspace.parentElement === mount) legacyMount.after(workspace);
  }
  if (viewId === "memoryView") activateSettingsTab("memory");
  if (viewId === "settingsView") activateSettingsTab("behavior");
  document.querySelectorAll(".view").forEach(view => {
    view.classList.toggle("active", view.id === screen);
  });
  // Media can be saved by Animations/Multi-AI without a file panel redraw.
  // Refresh once when entering either host of the shared File Transfer panel.
  if (priorView !== screen && (screen === "toolsView" || (screen === "extensionsView" && $("pluginsPane")?.classList.contains("active"))) && typeof renderSirenaLargeFiles === "function")
    void renderSirenaLargeFiles();
  document.body.classList.toggle("origin-mode", viewId.startsWith("origin"));
  if(viewId.startsWith("origin")) originSetTab(viewId);

  document.querySelectorAll(".nav-btn").forEach(button => {
    const isMultiAiButton = button.id === "sidebarMultiAi";
    const isChatButton = button.dataset.view === "chatView";
    const active = isMultiAiButton
      ? viewId === "chatView" && multiAiMode
      : button.dataset.view === viewId && !(isChatButton && multiAiMode);
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });

  const names = {
    chatView: chats.find(chat => chat.id === currentChatId)?.title || "Новый чат",
    toolsView: "Мастерская",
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
  if (viewId !== "chatView") {
    const scroller = document.querySelector(".content");
    if (scroller) scroller.scrollTop = 0;
  }
  if (viewId === "memoryView") $("memoryView")?.scrollIntoView({ block: "start", behavior: "instant" });


document.querySelector(".composer").style.display =
  viewId === "chatView" ? "flex" : "none";

document.querySelector(".footer").style.display =
  viewId === "chatView" ? "block" : "none";

$("sidebar").classList.remove("open");
  }
document.querySelectorAll(".nav-btn[data-view]").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.view === "chatView" && (multiAiMode || multiAiActivationTimer)) {
      if (confirmSirenaDraftDiscard()) newChat();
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
