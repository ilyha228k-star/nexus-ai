"use strict";

attachTrigger.addEventListener("click", () => {
  attachPicker.classList.toggle("open");
});

$("addPhotoBtn").addEventListener("click", () => {
  closeAttachMenu();
  photoInput.click();
});

$("addFileBtn").addEventListener("click", () => {
  closeAttachMenu();
  fileInput.click();
});

photoInput.addEventListener("change", () => {
  addAttachments(photoInput.files);
  photoInput.value = "";
});

fileInput.addEventListener("change", () => {
  addAttachments(fileInput.files);
  fileInput.value = "";
});

document.addEventListener("click", event => {
  if (!attachPicker.contains(event.target)) {
    closeAttachMenu();
  }
});
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229 && !event.shiftKey && settings.enterToSend !== false) {
    event.preventDefault();
    sendMessage();
  }
});

/* =========================
   NEW CHAT
========================= */

/* =========================
   SUGGESTIONS
========================= */

document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => {
    $("prompt").value = button.dataset.prompt;
    sendMessage();
  });
});

