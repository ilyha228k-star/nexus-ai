"use strict";

function renderSirenaMessageAttachments(bubble, attachments) {
  if (attachments.length) {
    const filesBox = document.createElement("div");
    filesBox.style.marginTop = "10px";
    filesBox.style.display = "flex";
    filesBox.style.flexDirection = "column";
    filesBox.style.gap = "8px";

    attachments.forEach(file => {
      if (file.type.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = URL.createObjectURL(file);
        img.alt = file.name;
        img.style.maxWidth = "220px";
        img.style.maxHeight = "220px";
        img.style.width = "100%";
        img.style.objectFit = "contain";
        img.style.borderRadius = "12px";
        filesBox.appendChild(img);
      }        else if (
        file.type === "text/html" ||
        file.name.toLowerCase().endsWith(".html") ||
        file.name.toLowerCase().endsWith(".htm")
      ) {
        const card = document.createElement("div");
        card.className = "html-preview-card";

        const header = document.createElement("div");
        header.className = "html-preview-header";

        const title = document.createElement("div");
        title.className = "html-preview-title";
        title.textContent = "🌐 " + file.name;

        const download = document.createElement("a");
        download.className = "html-preview-button";
        download.textContent = "Скачать";
        download.href = URL.createObjectURL(file);
        download.download = file.name;
        download.style.textDecoration = "none";

        const frame = document.createElement("iframe");
        frame.className = "html-preview-frame";
        frame.setAttribute("sandbox", "");

        file.text().then(html => {
          frame.srcdoc = html;
        });

        header.append(title, download);
        card.append(header, frame);
        filesBox.appendChild(card);
      } else {
        const fileLabel = document.createElement("div");
        fileLabel.textContent = "📄 " + file.name;
        filesBox.appendChild(fileLabel);
  }
    });

    bubble.appendChild(filesBox);
  }

}
