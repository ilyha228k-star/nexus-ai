const attachPicker = $("attachPicker");
const attachTrigger = $("attachTrigger");
const attachMenu = $("attachMenu");
const photoInput = $("photoInput");
const fileInput = $("fileInput");
const attachmentPreview = $("attachmentPreview");
const selectedAttachments = [];
const sirenaAttachmentPreviewUrls = new Set();

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + " МБ";
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + " ГБ";
}

function renderAttachments() {
  sirenaAttachmentPreviewUrls.forEach(url => URL.revokeObjectURL(url));
  sirenaAttachmentPreviewUrls.clear();
  attachmentPreview.replaceChildren();
  attachmentPreview.classList.toggle("has-files", selectedAttachments.length > 0);
  const fragment = document.createDocumentFragment();

  selectedAttachments.forEach((file, index) => {
    const card = document.createElement("div");
    card.className = "attachment-card";

    // Large images should not be decoded just to draw a draft thumbnail.
    if (String(file.type || "").startsWith("image/") && file.size <= 8 * 1024 * 1024) {
      const img = document.createElement("img");
      const url = URL.createObjectURL(file);
      sirenaAttachmentPreviewUrls.add(url);
      img.src = url;
      img.alt = file.name;
      img.decoding = "async";
      card.appendChild(img);
    }

    const info = document.createElement("div");
    info.className = "attachment-info";

    const name = document.createElement("div");
    name.className = "attachment-name";
    name.textContent = file.name;
    name.title = file.name;

    const size = document.createElement("div");
    size.className = "attachment-size";
    const snapshot=sirenaWorkspaceSnapshotInfo(file);
    size.textContent = snapshot?"Снимок · "+snapshot.length+" симв. · не обновляется":formatFileSize(file.size);

    info.append(name, size);
    const remove = document.createElement("button");
    remove.className = "attachment-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Удалить файл";
    remove.setAttribute("aria-label", "Удалить " + file.name);
    remove.addEventListener("click", () => {
      selectedAttachments.splice(index, 1);
      renderAttachments();
    });
    card.append(info, remove);
    fragment.appendChild(card);
  });
  attachmentPreview.appendChild(fragment);
}

function addAttachments(files) {
  const incoming = Array.from(files || []);
  let skippedTooLarge = 0;
  let skippedLimit = 0;
  for (const file of incoming) {
    if (file.size > 1024 * 1024 * 1024) { skippedTooLarge++; continue; }
    // An identical File object is definitely a duplicate; when the chooser
    // supplies a new object for the same local file, browser metadata matches.
    if (selectedAttachments.some(item => item === file || (item.name === file.name && item.size === file.size && item.type === file.type && item.lastModified === file.lastModified))) continue;
    if (selectedAttachments.length >= 5) { skippedLimit++; continue; }
    selectedAttachments.push(file);
  }
  renderAttachments();
  if (skippedTooLarge || skippedLimit) alert([
    skippedTooLarge ? "Не прикреплены файлы больше 1 ГБ: " + skippedTooLarge + "." : "",
    skippedLimit ? "Лимит — 5 вложений; добавлены только первые доступные." : ""
  ].filter(Boolean).join("\n"));
}
function closeAttachMenu() {
  attachPicker.classList.remove("open");
}
