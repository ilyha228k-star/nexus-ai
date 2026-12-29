const attachPicker = $("attachPicker");
const attachTrigger = $("attachTrigger");
const attachMenu = $("attachMenu");
const photoInput = $("photoInput");
const fileInput = $("fileInput");
const attachmentPreview = $("attachmentPreview");
const selectedAttachments = [];

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  return (bytes / (1024 * 1024)).toFixed(1) + " МБ";
}

function renderAttachments() {
  attachmentPreview.innerHTML = "";
  attachmentPreview.classList.toggle("has-files", selectedAttachments.length > 0);

  selectedAttachments.forEach((file, index) => {
    const card = document.createElement("div");
    card.className = "attachment-card";

    if (file.type.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = URL.createObjectURL(file);
      img.alt = file.name;
      card.appendChild(img);
    }

    const info = document.createElement("div");
    info.className = "attachment-info";

    const name = document.createElement("div");
    name.className = "attachment-name";
    name.textContent = file.name;

    const size = document.createElement("div");
    size.className = "attachment-size";
    size.textContent = formatFileSize(file.size);

    info.appendChild(name);
    info.appendChild(size);
    card.appendChild(info);

    const remove = document.createElement("button");
    remove.className = "attachment-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Удалить файл";

    remove.addEventListener("click", () => {
      selectedAttachments.splice(index, 1);
      renderAttachments();
    });

    card.appendChild(remove);
    attachmentPreview.appendChild(card);
  });
}

function addAttachments(files) {
  const incoming = Array.from(files || []);
  const available = Math.max(0, 5 - selectedAttachments.length);
  if (!available) {
    alert("Можно прикрепить не больше 5 файлов за одно сообщение.");
    return;
  }
  selectedAttachments.push(...incoming.slice(0, available));
  if (incoming.length > available) {
    alert("Лимит вложений — 5 файлов. Добавлены только первые доступные.");
  }
  renderAttachments();
}
function closeAttachMenu() {
  attachPicker.classList.remove("open");
}
