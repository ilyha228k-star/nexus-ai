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
  const animationsOutput = window.__sirenaAnimationsSession ? document.getElementById("cfSessionOutput") : null;
  const panelHost = animationsOutput || $("chat");
  panelHost.appendChild(panel);
  if (animationsOutput && typing) animationsOutput.appendChild(typing);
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

  const addArtifact = (title, body, blobUrl, filename, mimeType = "application/octet-stream") => {
    const card = document.createElement("article");
    card.className = "sirena-generated-artifact";
    card.style.cssText = "display:flex;flex-direction:column;gap:9px;max-width:760px;margin:14px 0;padding:13px;border:1px solid var(--border);border-radius:14px;background:var(--surface,transparent)";
    const heading = document.createElement("strong");
    heading.className = "sirena-generated-artifact-title";
    heading.textContent = title || "Готовый файл";
    const description = document.createElement("div");
    description.className = "sirena-generated-artifact-name";
    description.textContent = body || filename || "Файл";
    description.style.opacity = ".75";
    card.append(heading, description);
    if (String(mimeType).startsWith("video/")) {
      const video = document.createElement("video");
      video.className = "sirena-generated-artifact-video";
      video.src = blobUrl;
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.style.width = "100%";
      video.style.maxHeight = "360px";
      video.style.objectFit = "contain";
      video.style.borderRadius = "12px";
      video.style.background = "#000";
      card.appendChild(video);
    } else if (String(mimeType).startsWith("audio/")) {
      const audio = document.createElement("audio");
      audio.src = blobUrl;
      audio.controls = true;
      audio.preload = "metadata";
      audio.style.width = "100%";
      card.appendChild(audio);
    }
    const link = document.createElement("a");
    link.className = "sirena-generated-artifact-download";
    link.href = blobUrl;
    link.download = filename || "sirena-output";
    link.textContent = "Скачать файл";
    link.setAttribute("aria-label", "Скачать " + (filename || "готовый файл"));
    link.style.cssText = "align-self:flex-start;display:inline-flex;padding:8px 11px;border:1px solid var(--border);border-radius:9px;color:var(--text);text-decoration:none;font-weight:600";
    card.appendChild(link);
    const target = panel.parentNode || $("chat");
    if (target) target.appendChild(card);
    const scroller = document.querySelector(".content");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    return card;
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

  return { panel, head, feed, state, addEvent, addArtifact };
}
