"use strict";

function renderSirenaArtifacts(bubble, role, text) {
  // Автоматическая сборка файлов, предпросмотр и ZIP — без отдельного режима.
  if (role === "assistant") {
    const artifacts = sirenaExtractArtifacts(text);
    if (artifacts.length) {
      // Model-provided base64 may be invalid or truncated. Never lose the
      // answer/history because automatic ZIP construction failed.
      let archive, downloads;
      try {
        archive = sirenaZipBlob(artifacts);
        downloads = artifacts.map(file => new Blob([file.encoding === "base64" ? sirenaBase64ToBytes(file.source) : file.source], { type: file.mime_type || "text/plain;charset=utf-8" }));
      } catch (_) {
        const note = document.createElement("p");
        note.textContent = "Не удалось собрать файлы из ответа. Исходный текст сохранён.";
        bubble.appendChild(note);
        return;
      }
      const card = document.createElement("section");
      card.className = "html-preview-card";
      const header = document.createElement("div");
      header.className = "html-preview-header";
      const title = document.createElement("div");
      title.className = "html-preview-title";
      title.textContent = "📦 Проект · " + artifacts.length + " файл(ов)";
      const zip = document.createElement("a");
      zip.className = "html-preview-button";
      zip.textContent = "Скачать ZIP";
      zip.href = sirenaMessageObjectUrl(archive);
      zip.download = "sirena-project.zip";
      zip.style.textDecoration = "none";
      header.append(title,zip); card.appendChild(header);

      const list = document.createElement("div");
      list.style.cssText = "padding:10px 12px;display:flex;flex-wrap:wrap;gap:7px";
      artifacts.forEach((file, index) => {
        const link=document.createElement("a");
        link.className="html-preview-button";link.textContent="↓ "+file.name;
        link.href=sirenaMessageObjectUrl(downloads[index]);
        link.download=file.name;link.style.textDecoration="none";list.appendChild(link);
      });
      card.appendChild(list);

      const html=artifacts.find(file=>file.ext==="html");
      if(html){
        let preview=html.source;
        const css=artifacts.filter(file=>file.ext==="css").map(file=>file.source).join("\n");
        const js=artifacts.filter(file=>file.ext==="js").map(file=>file.source).join("\n");
        if(css){const style="<style>"+css.replace(/<\/style/gi,"<"+String.fromCharCode(92)+"/style")+"</style>";preview=/<\/head>/i.test(preview)?preview.replace(/<\/head>/i,style+"</head>"):style+preview;}
                if(js){const script="<script>"+js.replace(/<\/script/gi,"<"+String.fromCharCode(92)+"/script")+String.fromCharCode(60)+"/script>";preview=/<\/body>/i.test(preview)?preview.replace(/<\/body>/i,script+"</body>"):preview+script;}
        const frame=document.createElement("iframe");
        frame.className="html-preview-frame";frame.setAttribute("sandbox","allow-scripts");
        frame.setAttribute("title","Предпросмотр "+html.name);
        frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:">'+preview;
        card.appendChild(frame);
      }
      bubble.appendChild(card);
    }
  }

}
