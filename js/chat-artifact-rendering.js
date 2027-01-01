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
      header.style.flexWrap="wrap";
      const title = document.createElement("div");
      title.className = "html-preview-title";
      title.textContent = "📦 Проект · " + artifacts.length + " файл(ов)";
      const zip = document.createElement("a");
      zip.className = "html-preview-button";
      zip.textContent = "Скачать ZIP";
      zip.href = sirenaMessageObjectUrl(archive);
      zip.download = "sirena-project.zip";
      zip.style.textDecoration = "none";
      const open=document.createElement("button");
      open.type="button";open.className="html-preview-button";open.textContent="Открыть в Мастерской";
      let stopArtifactPreview=()=>{};
      const importStatus=document.createElement("small");importStatus.className="settings-help";importStatus.setAttribute("role","status");
      open.addEventListener("click",()=>{
        try{
          if(!sirenaWorkspaceCanLeaveEditor())return;
          const imported=sirenaWorkspaceImportArtifacts(artifacts);
          stopArtifactPreview();
          importStatus.textContent="";
          $("workspacePreviewFrame")?.remove();
          showView("toolsView");
          sirenaWorkspaceEditorSelect(imported.entry);
          setSirenaWorkspaceStatus("Импортировано файлов: "+imported.count+" · "+imported.folder+"/. Исходники можно редактировать, а HTML запускать вручную.");
        }catch(err){importStatus.textContent="Не удалось импортировать: "+err.message;}
      });
      header.append(title,zip,open); card.append(header,importStatus);

      const list = document.createElement("div");
      list.style.cssText = "padding:10px 12px;display:flex;flex-wrap:wrap;gap:7px";
      artifacts.forEach((file, index) => {
        const link=document.createElement("a");
        link.className="html-preview-button";link.textContent="↓ "+file.name;
        link.href=sirenaMessageObjectUrl(downloads[index]);
        link.download=file.name;link.style.textDecoration="none";list.appendChild(link);
      });
      card.appendChild(list);

      const html=artifacts.find(file=>file.ext==="html"&&/(^|\/)index\.html?$/i.test(file.name))||artifacts.find(file=>file.ext==="html");
      if(html){
        // Generated scripts are untrusted. Reopening a chat must never execute
        // its old code automatically. Let the user explicitly launch/stop it.
        const controls=document.createElement("div");
        controls.style.cssText="padding:8px 12px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap";
        const launch=document.createElement("button");
        launch.type="button";launch.className="html-preview-button";launch.textContent="Запустить предпросмотр";
        launch.setAttribute("aria-expanded","false");
        const hint=document.createElement("small");
        hint.className="settings-help";hint.textContent="Код запускается локально в изолированном кадре; не запускай чужой код с секретами.";
        controls.append(launch,hint);card.appendChild(controls);
        let frame=null;
        function stop(reason){
          frame?.remove();frame=null;launch.textContent="Запустить предпросмотр";launch.setAttribute("aria-expanded","false");
          hint.textContent=reason||"Код остановлен. Файлы доступны для скачивания.";
          launch.focus();
        }
        stopArtifactPreview=()=>{if(frame)stop();};
        launch.addEventListener("click",()=>{
          if(frame){stop();return;}
          try{
            // Keep this project separate from the user's workspace. Only the
            // files explicitly present in this response can resolve URLs, and
            // chat preview must never inherit an unrelated Workshop CDN opt-in.
            const files=artifacts.map(file=>({path:file.name,content:file.source,encoding:file.encoding,mime_type:file.mime_type}));
            const prepared=sirenaWorkspacePreviewDocument(files.find(file=>file.path===html.name),"",{artifact:true,files});
            const preview=document.createElement("iframe");
            preview.className="html-preview-frame";preview.setAttribute("sandbox","allow-scripts");
            preview.setAttribute("referrerpolicy","no-referrer");preview.setAttribute("title","Предпросмотр "+html.name);
            let first=true;
            preview.addEventListener("load",()=>{
              if(first){first=false;return;}
              if(preview===frame&&preview.isConnected)stop("Предпросмотр остановлен: код попытался открыть другую страницу.");
            });
            preview.srcdoc=prepared.html;
            frame=preview;card.appendChild(preview);launch.textContent="Остановить предпросмотр";launch.setAttribute("aria-expanded","true");
            hint.textContent="Локальный запуск. Внешние ресурсы и формы отключены.";
          }catch(_){stop("Не удалось запустить HTML-предпросмотр. Исходные файлы сохранены.");}
        });
      }
      bubble.appendChild(card);
    }
  }

}
