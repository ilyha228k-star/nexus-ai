"use strict";

// Raw File objects are kept only for a bounded number of current-tab messages.
// Persist human-readable metadata, never blob URLs or base64 in localStorage.
const sirenaChatSessionFiles = new Map();
const sirenaMessageAttachmentUrls = new Set();

function rememberSirenaChatFiles(entry, files) {
  if (!entry || !entry.attachmentKey || !files.length || !files.every(file => file instanceof Blob)) return;
  sirenaChatSessionFiles.set(entry.attachmentKey, files.slice());
  while (sirenaChatSessionFiles.size > 24) sirenaChatSessionFiles.delete(sirenaChatSessionFiles.keys().next().value);
}

function sirenaChatFilesForEntry(entry) {
  if (!entry || !Array.isArray(entry.attachments)) return [];
  // A corrupted legacy attachment must not hide the rest of the chat,
  // or accidentally make Retry look available. Preserve an unavailable-file
  // placeholder (not a Blob) in the original position.
  return sirenaChatSessionFiles.get(entry.attachmentKey) || entry.attachments.map(file =>
    file && typeof file === "object" && !Array.isArray(file) ? file : { name: "Недоступный файл" });
}

function releaseSirenaMessageAttachmentUrls() {
  sirenaMessageAttachmentUrls.forEach(url => URL.revokeObjectURL(url));
  sirenaMessageAttachmentUrls.clear();
}

function resetSirenaChatAttachmentSession() {
  releaseSirenaMessageAttachmentUrls();
  sirenaChatSessionFiles.clear();
}
function clearSirenaChatMessages() {
  releaseSirenaMessageAttachmentUrls();
  $("chat").replaceChildren();
}
function sirenaMessageObjectUrl(file) {
  const url = URL.createObjectURL(file);
  sirenaMessageAttachmentUrls.add(url);
  return url;
}

function renderSirenaMessageAttachments(bubble, attachments) {
  if (!Array.isArray(attachments) || !attachments.length) return;
  const filesBox = document.createElement("div");
  filesBox.style.cssText = "margin-top:10px;display:flex;flex-direction:column;gap:8px";
  for (const file of attachments) {
    const name = String(file.name || "Файл");
    const type = String(file.type || file.mime_type || "");
    const available = file instanceof Blob;

    if (available && type.startsWith("image/") && file.size <= 8 * 1024 * 1024) {
      const img = document.createElement("img");
      img.src = sirenaMessageObjectUrl(file);
      img.alt = name;
      img.loading = "lazy";
      img.decoding = "async";
      img.style.cssText = "max-width:220px;max-height:220px;width:100%;object-fit:contain;border-radius:12px";
      filesBox.appendChild(img);
      continue;
    }

    const isHtml = type === "text/html" || /\.html?$/i.test(name);
    if (available && isHtml && file.size <= 2 * 1024 * 1024) {
      const card = document.createElement("div");
      card.className = "html-preview-card";
      const header = document.createElement("div");
      header.className = "html-preview-header";
      const title = document.createElement("div");
      title.className = "html-preview-title";
      title.textContent = name;
      const download = document.createElement("a");
      download.className = "html-preview-button";
      download.textContent = "Скачать";
      download.href = sirenaMessageObjectUrl(file);
      download.download = name;
      download.style.textDecoration = "none";
      const frame = document.createElement("iframe");
      frame.className = "html-preview-frame";
      frame.title = "Предпросмотр " + name;
      frame.setAttribute("sandbox", "");
      frame.referrerPolicy = "no-referrer";
      frame.loading = "lazy";
      file.text().then(html => {
        // Static attachment preview must not automatically fetch trackers,
        // remote scripts/styles, or relative URLs from the app origin.
        if (frame.isConnected) frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">` + html;
      }).catch(() => {
        if (frame.isConnected) frame.remove();
      });
      header.append(title, download);
      card.append(header, frame);
      filesBox.appendChild(card);
      continue;
    }

    const row = document.createElement("div");
    row.style.cssText = "display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--line);border-radius:8px;font-size:12px";
    const label = document.createElement("span");
    label.style.cssText = "min-width:0;overflow-wrap:anywhere;flex:1 1 auto";
    label.textContent = name + (Number.isFinite(Number(file.size)) ? " · " + formatFileSize(Number(file.size)) : "");
    row.appendChild(label);
    if (available) {
      const link = document.createElement("a");
      link.href = sirenaMessageObjectUrl(file);
      link.download = name;
      link.textContent = "Скачать";
      row.appendChild(link);
    } else if (file.localId) {
      const download = document.createElement("button");
      download.type = "button";
      download.className = "option";
      download.textContent = "Скачать";
      download.addEventListener("click", async () => {
        try { await sirenaLargeFileOperation({ operation: "download", id: file.localId }); }
        catch (_) {
          download.textContent = "Файл отсутствует на устройстве";
          download.disabled = true;
        }
      });
      row.appendChild(download);
    } else {
      const note = document.createElement("small");
      note.textContent = "Прикрепи заново для повторной отправки";
      note.style.color = "var(--muted)";
      row.appendChild(note);
    }
    filesBox.appendChild(row);
  }
  bubble.appendChild(filesBox);
}
