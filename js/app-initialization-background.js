/* =========================
   INITIALIZATION
========================= */

function init() {
  loadStorage();
  initFirebaseAuth();
  applyTheme();
  renderNotes();
  renderMemories();
  renderSkills();
  renderPlugins();

  resizeCanvas();
  drawBackground();

  const footer = document.querySelector(".footer");

  if (footer) {
    footer.textContent =
      "SIRENA AI • Искусственный интеллект. Может ошибаться — проверяй важную информацию.";
  }

  if (chats.length > 0) {
  const latestChat = chats.slice().sort(
    (a, b) => b.updatedAt - a.updatedAt
  )[0];

  openChat(latestChat.id);
} else {
  renderHistory();
  showView("chatView");
  }

  loadProviders();

  console.log("SIRENA AI initialized successfully.");
}

init();
