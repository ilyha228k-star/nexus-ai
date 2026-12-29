/* Multi-AI live session panel and activity feed */
function createMultiAiLivePanel(typing) {
  const panel = document.createElement("section");
  panel.className = "multi-live-panel";
  panel.hidden = true;
  const head = document.createElement("div");
  head.className = "multi-live-head";
  head.innerHTML = "<span class='multi-live-pulse'></span><strong>Multi-AI · живая командная сессия</strong><span class='multi-live-state'>Подключение…</span>";
  const feed = document.createElement("div");
  feed.className = "multi-live-feed";
  panel.append(head, feed);
  $("chat").appendChild(panel);
  const state = head.querySelector(".multi-live-state");
  const addEvent = (title, body, kind = "message") => {
    const item = document.createElement("article");
    item.className = "multi-live-entry " + kind;
    const label = document.createElement("div");
    label.className = "multi-live-entry-title";
    label.textContent = title;
    const content = document.createElement("div");
    content.className = "multi-live-entry-body";
    content.textContent = normalizeDisplayText(body || "");
    item.append(label, content);
    feed.appendChild(item);
    const scroller = document.querySelector(".content");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  };
  if (typing) {
    typing.classList.add("multi-live-toggle");
    const thinkingLabel = typing.querySelector("span");
    if (thinkingLabel) thinkingLabel.textContent = "SIRENA AI думает · показать ход работы";
    typing.setAttribute("role", "button");
    typing.setAttribute("tabindex", "0");
    typing.setAttribute("aria-expanded", "false");
    typing.title = "Показать ход работы команды Multi-AI";
    const togglePanel = () => {
      panel.hidden = !panel.hidden;
      typing.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) {
        const scroller = document.querySelector(".content");
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }
    };
    typing.addEventListener("click", togglePanel);
    typing.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); togglePanel(); }
    });
  }

  return { panel, head, feed, state, addEvent };
}
