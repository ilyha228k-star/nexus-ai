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
        launch.addEventListener("click",()=>{
          if(frame){stop();return;}
          try{
            // Parse in an inert document; strip ordinary navigation before
            // inserting model-authored code. Not a network firewall: scripts
            // can still attempt navigation, so never promise complete egress isolation.
            const doc=new DOMParser().parseFromString(html.source,"text/html");
            doc.querySelectorAll("base,meta[http-equiv],link[rel~=prefetch],link[rel~=preconnect],link[rel~=prerender],link[rel~=dns-prefetch],link[rel~=modulepreload]").forEach(el=>el.remove());
            doc.querySelectorAll("a[href],area[href]").forEach(el=>{
              const href=el.getAttribute("href")||"";
              if(!href.startsWith("#"))el.removeAttribute("href");
              el.removeAttribute("ping");el.removeAttribute("target");
            });
            doc.querySelectorAll("[ping]").forEach(el=>el.removeAttribute("ping"));
            const policy=doc.createElement("meta");
            policy.httpEquiv="Content-Security-Policy";
            policy.content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'";
            doc.head.prepend(policy);
            const css=artifacts.filter(file=>file.ext==="css").map(file=>file.source).join("\n");
            const js=artifacts.filter(file=>file.ext==="js").map(file=>file.source).join("\n");
            if(css){const style=doc.createElement("style");style.textContent=css.replace(/<\/style/gi,"<"+String.fromCharCode(92)+"/style");doc.head.appendChild(style);}
            if(js){const script=doc.createElement("script");script.textContent=js.replace(/<\/script/gi,"<"+String.fromCharCode(92)+"/script");doc.body.appendChild(script);}
            const preview=document.createElement("iframe");
            preview.className="html-preview-frame";preview.setAttribute("sandbox","allow-scripts");
            preview.setAttribute("referrerpolicy","no-referrer");preview.setAttribute("title","Предпросмотр "+html.name);
            let first=true;
            preview.addEventListener("load",()=>{
              if(first){first=false;return;}
              if(preview===frame&&preview.isConnected)stop("Предпросмотр остановлен: код попытался открыть другую страницу.");
            });
            preview.srcdoc="<!doctype html>"+doc.documentElement.outerHTML;
            frame=preview;card.appendChild(preview);launch.textContent="Остановить предпросмотр";launch.setAttribute("aria-expanded","true");
            hint.textContent="Локальный запуск. Внешние ресурсы и формы отключены.";
          }catch(_){stop("Не удалось запустить HTML-предпросмотр. Исходные файлы сохранены.");}
        });
      }
      bubble.appendChild(card);
    }
  }

}
