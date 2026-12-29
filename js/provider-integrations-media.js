"use strict";

function createThinking() {
  const typing = document.createElement("div");
  typing.className = "typing";

  const text = document.createElement("span");
  text.textContent = "SIRENA AI думает";

  const dots = document.createElement("div");
  dots.className = "thinking-dots";

  for (let i = 0; i < 3; i++) {
    dots.appendChild(document.createElement("span"));
  }

  typing.append(text, dots);
  $("chat").appendChild(typing);

  const content = document.querySelector(".content");
  content.scrollTop = content.scrollHeight;

  return typing;
}

/* =========================
   GEMINI CONNECTION
========================= */
/* Streaming: ответ появляется по частям. Если Worker ещё без /chat-stream — вернёт handled:false и сработает обычный /chat */
function getCurrentChatHistory() {
  const chat = chats.find(item => item.id === currentChatId);
  if (!chat || !Array.isArray(chat.messages)) return [];

  return chat.messages
    .filter(item =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.text === "string" &&
      item.text.trim()
    )
    .slice(-10)
    .map(item => ({
      role: item.role,
      text: item.text.length > 3000
        ? item.text.slice(0, 3000) + " [truncated]"
        : item.text
    }));
}
  async function tryStream(message, level, history, signal, typing) {
  let bubbleEl = null;
  let full = "";
  let streamError = null;
  let meta = null;
  const scrollDown = () => {
    const content = document.querySelector(".content");
    if (content) content.scrollTop = content.scrollHeight;
  };
  const finalize = () => {
    if (bubbleEl) {
      const el = bubbleEl.closest(".message");
      if (el) el.remove();
      bubbleEl = null;
    }
    if (full) addMessage("assistant", full, true, meta);
  };

  let response;
  try {
    response = await fetch(API_BASE + "/chat-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, thinking_level: level, provider: getSelectedProvider(), history }),
      signal
    });
  } catch (error) {
    if (signal.aborted || error.name === "AbortError") throw error;
    console.warn("SIRENA stream unavailable; retrying with /chat:", error);
    return { handled: false };
  }

  // Ошибка до первого токена не должна ломать весь ответ: повторяем запрос через обычный endpoint.
  if (response.status === 404 || response.status === 405 || !response.ok || !response.body) {
    if (!response.ok && response.status !== 404 && response.status !== 405) {
      const data = await response.json().catch(() => ({}));
      console.warn("SIRENA stream rejected; retrying with /chat:", data.error || response.status);
    }
    return { handled: false };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const onLine = line => {
    line = line.trim();
    if (!line.startsWith("data:")) return;
    let ev;
    try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
    if (ev.meta && ev.meta.provider) {
      meta = ev.meta;
    } else if (typeof ev.t === "string" && ev.t) {
      if (!bubbleEl) {
        typing.remove();
        addMessage("assistant", "", false);
        bubbleEl = $("chat").lastElementChild.querySelector(".bubble");
      }
      full += ev.t;
      bubbleEl.textContent = normalizeDisplayText(full);
      scrollDown();
    } else if (ev.error) {
      streamError = String(ev.error);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        onLine(line);
      }
    }
    buf += decoder.decode();
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      onLine(line);
    }
    if (buf.trim()) onLine(buf);
  } catch (error) {
    try { await reader.cancel(); } catch (_) {}
    if (signal.aborted || error.name === "AbortError") {
      finalize();
      throw error;
    }
    if (!full) {
      console.warn("SIRENA stream failed before first token; retrying with /chat:", error);
      return { handled: false };
    }
    finalize();
    throw error;
  }

  if (streamError && !full) {
    throw new Error(streamError);
  }
  finalize();
  if (streamError) throw new Error(streamError);
  if (!full) return { handled: false };
  return { handled: true };
}
  async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.split(",")[1]);
    };

    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));

    reader.readAsDataURL(file);
  });
  }

/* ---------- FFmpeg.wasm: локальная обработка вложенных медиафайлов ---------- */
let sirenaFFmpeg = null;
let sirenaFFmpegInit = null;
let sirenaFFmpegProgressHandler = null;

async function sirenaToBlobURL(url, mimeType) {
  const response = await fetch(url, { mode: "cors", credentials: "omit" });
  if (!response.ok) throw new Error("Не удалось загрузить компонент FFmpeg: HTTP " + response.status);
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: mimeType }));
}

async function ensureSirenaFFmpeg(onProgress) {
  if (!sirenaFFmpegInit) {
    sirenaFFmpegInit = (async () => {
      const moduleUrl = "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js";
      const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
      const module = await import(moduleUrl);
      const engine = new module.FFmpeg();
      const [coreURL, wasmURL] = await Promise.all([
        sirenaToBlobURL(coreBase + "/ffmpeg-core.js", "text/javascript"),
        sirenaToBlobURL(coreBase + "/ffmpeg-core.wasm", "application/wasm")
      ]);
      // Загружаем class worker из того же CDN-пакета, что и ESM-модуль.
      // Относительный путь к ffmpeg-worker.js на домене Pages был неверным.
      const classWorkerURL = new URL("./ffmpeg-worker.js", window.location.href).href;
      try {
        await engine.load({ coreURL, wasmURL, classWorkerURL });
      } catch (firstError) {
        // Один повтор загрузки движка с новым экземпляром после временного сбоя CDN/Worker.
        const retryModule = await import(moduleUrl);
        const retryEngine = new retryModule.FFmpeg();
        await retryEngine.load({ coreURL, wasmURL, classWorkerURL });
        sirenaFFmpeg = retryEngine;
        retryEngine.on("progress", event => {
          if (typeof sirenaFFmpegProgressHandler === "function") sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
        });
        return retryEngine;
      }
      sirenaFFmpeg = engine;
      engine.on("progress", event => {
        if (typeof sirenaFFmpegProgressHandler === "function") {
          sirenaFFmpegProgressHandler(Math.max(0, Math.min(1, Number(event.progress) || 0)));
        }
      });
      return engine;
    })().catch(error => {
      sirenaFFmpegInit = null;
      throw error;
    });
  }
  sirenaFFmpegProgressHandler = onProgress || null;
  return await sirenaFFmpegInit;
}

async function runSirenaVideoRender(args, onProgress) {
  const scenes=Array.isArray(args.scenes)?args.scenes:[];
  const width=Number(args.width||720),height=Number(args.height||1280),fps=Number(args.fps||24);
  const totalDuration=scenes.reduce((n,s)=>n+Number(s.duration||0),0),frameCount=Math.ceil(totalDuration*fps);
  if(!scenes.length||frameCount<1||frameCount>192||width*height>921600)throw Error("Параметры рендера превышают лимит этой версии.");
  const filename=String(args.filename||"sirena_render.mp4");
  if(!/^[a-zA-Z0-9._-]{1,80}\.mp4$/i.test(filename))throw Error("Некорректное имя MP4.");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Canvas недоступен.");
  const engine=await ensureSirenaFFmpeg(),frameNames=[],ffmpegLogs=[],clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
  // Сохраняем stderr/stdout FFmpeg: иначе код 1 скрывает настоящую причину сбоя.
  const logHandler=({message})=>{if(message){ffmpegLogs.push(String(message));if(ffmpegLogs.length>80)ffmpegLogs.shift();}};
  engine.on("log",logHandler);
  const drawLayer=(layer,p)=>{
    const start=Number(layer.start||0),end=layer.end===undefined?1:Number(layer.end);if(p<start||p>end)return;
    const q=end>start?clamp((p-start)/(end-start),0,1):1;
    const xn=layer.fromX!==undefined||layer.toX!==undefined?lerp(Number(layer.fromX??layer.x??.5),Number(layer.toX??layer.x??.5),q):Number(layer.x??.5);
    const yn=layer.fromY!==undefined||layer.toY!==undefined?lerp(Number(layer.fromY??layer.y??.5),Number(layer.toY??layer.y??.5),q):Number(layer.y??.5);
    ctx.save();ctx.globalAlpha=clamp(Number(layer.opacity??1),0,1);ctx.translate(xn*width,yn*height);
    if(layer.rotation)ctx.rotate(Number(layer.rotation)*Math.PI/180*p);
    const color=String(layer.color||"#fff");
    if(layer.type==="text"){
      const size=clamp(Number(layer.fontSize||54),12,180);ctx.fillStyle=color;ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="700 "+size+"px Arial,sans-serif";
      const words=String(layer.text||"").split(/\s+/),lines=[];let line="";
      for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>width*.84&&line){lines.push(line);line=word;}else line=test;}if(line)lines.push(line);
      const shown=lines.slice(0,5),lh=size*1.16;shown.forEach((txt,n)=>ctx.fillText(txt,0,(n-(shown.length-1)/2)*lh));
    }else if(layer.type==="circle"){ctx.beginPath();ctx.arc(0,0,clamp(Number(layer.r||.08),.002,.45)*Math.min(width,height),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
    else if(layer.type==="rect"){const w=clamp(Number(layer.w||.25),.001,1)*width,h=clamp(Number(layer.h||.12),.001,1)*height;ctx.fillStyle=color;ctx.fillRect(-w/2,-h/2,w,h);}
    else if(layer.type==="line"){ctx.strokeStyle=color;ctx.lineWidth=clamp(Number(layer.w||.004),.001,.05)*Math.min(width,height);ctx.beginPath();ctx.moveTo(-width*.25,0);ctx.lineTo(width*.25,0);ctx.stroke();}
    ctx.restore();
  };
  let sceneIndex=0,sceneStart=0;
  try{
    for(let frame=0;frame<frameCount;frame++){
      const time=frame/fps;
      while(sceneIndex<scenes.length-1&&time>=sceneStart+Number(scenes[sceneIndex].duration)){sceneStart+=Number(scenes[sceneIndex].duration);sceneIndex++;}
      const scene=scenes[sceneIndex],progress=clamp((time-sceneStart)/Number(scene.duration),0,1);
      ctx.fillStyle=String(scene.background||"#101522");ctx.fillRect(0,0,width,height);
      for(const layer of (scene.layers||[]))drawLayer(layer,progress);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось получить кадр Canvas.")),"image/jpeg",.78));
      const bytes=new Uint8Array(await blob.arrayBuffer()),name="sirena_frame_"+String(frame).padStart(5,"0")+".jpg";
      await engine.writeFile(name,bytes);frameNames.push(name);if(onProgress)onProgress((frame+1)/frameCount*.72);
    }
    const outputName="sirena_render_output.mp4";
    // В некоторых сборках ffmpeg.wasm libx264 отсутствует. Пробуем его первым,
    // а затем используем более совместимый MPEG-4 Part 2, сохраняя контейнер MP4.
    let exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-c:v","libx264","-preset","ultrafast","-crf","24","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    if(exitCode!==0){
      try{await engine.deleteFile(outputName);}catch(_){}
      ffmpegLogs.length=0;
      exitCode=await engine.exec(["-y","-framerate",String(fps),"-i","sirena_frame_%05d.jpg","-c:v","mpeg4","-q:v","5","-pix_fmt","yuv420p","-movflags","+faststart",outputName],110000);
    }
    if(exitCode!==0){
      const detail=ffmpegLogs.slice(-12).join(" | ").slice(-1400);
      throw Error("FFmpeg не смог закодировать MP4 даже резервным кодеком (код "+exitCode+"). "+(detail||"Лог FFmpeg пуст."));
    }
    if(onProgress)onProgress(.95);
    const output=await engine.readFile(outputName);if(!(output instanceof Uint8Array)||!output.length)throw Error("FFmpeg не создал MP4.");
    if(output.byteLength>100*1024*1024)throw Error("MP4 превышает лимит 100 МБ.");
    return {name:filename,blob:new Blob([output.slice().buffer],{type:"video/mp4"}),bytes:output.byteLength,frames:frameCount,duration:totalDuration};
  }finally{engine.off("log",logHandler);for(const name of frameNames){try{await engine.deleteFile(name);}catch(_){}}try{await engine.deleteFile("sirena_render_output.mp4");}catch(_){}}
}

async function runSirenaFFmpegForAgent(args, payload, onProgress) {
  const operation = String(args.operation || "");
  const inputName = String(args.input || "");
  const attachment = Array.isArray(payload && payload.attachments)
    ? payload.attachments.find(file => file && file.name === inputName)
    : null;
  if (!attachment || typeof attachment.data !== "string") throw new Error("Не нашёл вложенный файл с точным именем: " + inputName);
  const allowedMime = ["video/mp4","video/webm","video/quicktime","video/x-matroska","audio/mpeg","audio/mp3","audio/mp4","audio/wav","audio/x-wav","audio/ogg","audio/webm"];
  if (!allowedMime.includes(attachment.mime_type)) throw new Error("Этот тип файла не поддерживается FFmpeg.");
  const size = Math.floor(attachment.data.length * 3 / 4);
  if (size > 8 * 1024 * 1024) throw new Error("Файл больше лимита FFmpeg — 8 МБ.");
  const extension = (inputName.match(/\.([a-z0-9]{1,8})$/i) || [,"mp4"])[1].toLowerCase();
  const inputPath = "sirena_input." + extension;
  const start = Number(args.start || 0);
  const duration = Number(args.duration || (operation === "gif" ? 5 : 10));
  if (!Number.isFinite(start) || start < 0 || start > 86400) throw new Error("Некорректное время начала.");
  if (!Number.isFinite(duration) || duration <= 0 || duration > (operation === "gif" ? 15 : 3600)) throw new Error("Некорректная длительность.");
  const quality = String(args.quality || "balanced");
  const crf = quality === "small" ? "32" : quality === "high" ? "21" : "27";
  const defaults = { compress:"compressed.mp4", trim:"trimmed." + extension, extract_audio:"audio.m4a", thumbnail:"thumbnail.jpg", gif:"clip.gif" };
  if (!Object.prototype.hasOwnProperty.call(defaults, operation)) throw new Error("Неизвестная операция FFmpeg.");
  const outputName = String(args.output || defaults[operation]);
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(outputName) || outputName.startsWith(".")) throw new Error("Некорректное имя выходного файла.");
  const expectedExt = { compress:"mp4", trim:extension, extract_audio:"m4a", thumbnail:"jpg", gif:"gif" }[operation];
  if (!outputName.toLowerCase().endsWith("." + expectedExt)) throw new Error("Для этой операции нужен выходной формат ." + expectedExt + ".");
  let command;
  if (operation === "compress") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Сжатие требует видеофайл.");
    command = ["-i",inputPath,"-c:v","libx264","-preset","ultrafast","-crf",crf,"-c:a","aac","-b:a","128k","-movflags","+faststart",outputName];
  } else if (operation === "trim") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Обрезка требует видеофайл.");
    command = ["-ss",String(start),"-i",inputPath,"-t",String(duration),"-c","copy",outputName];
  } else if (operation === "extract_audio") {
    command = ["-i",inputPath,"-vn","-c:a","aac","-b:a","128k",outputName];
  } else if (operation === "thumbnail") {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("Превью-кадр требует видеофайл.");
    command = ["-ss",String(start),"-i",inputPath,"-frames:v","1","-q:v","2",outputName];
  } else {
    if (!attachment.mime_type.startsWith("video/")) throw new Error("GIF можно сделать только из видео.");
    command = ["-ss",String(start),"-t",String(duration),"-i",inputPath,"-vf","fps=10,scale=480:-1:flags=lanczos",outputName];
  }
  const binary = atob(attachment.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const engine = await ensureSirenaFFmpeg(onProgress);
  try {
    await engine.writeFile(inputPath, bytes);
    const exitCode = await engine.exec(command, 100000);
    if (exitCode !== 0) throw new Error("FFmpeg завершился с кодом " + exitCode + ". Возможно, формат или кодек не поддерживается.");
    const output = await engine.readFile(outputName);
    if (!(output instanceof Uint8Array) || !output.length) throw new Error("FFmpeg не создал выходной файл.");
    if (output.byteLength > 100 * 1024 * 1024) throw new Error("Выходной файл превышает лимит 100 МБ.");
    const mime = { mp4:"video/mp4",m4a:"audio/mp4",jpg:"image/jpeg",gif:"image/gif",webm:"video/webm",mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg" }[expectedExt] || "application/octet-stream";
    const blob = new Blob([output.slice().buffer], { type:mime });
    try { await engine.deleteFile(inputPath); } catch (_) {}
    try { await engine.deleteFile(outputName); } catch (_) {}
    return { name:outputName, blob, bytes:output.byteLength, operation };
  } catch (error) {
    try { await engine.deleteFile(inputPath); } catch (_) {}
    try { await engine.deleteFile(outputName); } catch (_) {}
    throw error;
  } finally {
    sirenaFFmpegProgressHandler = null;
  }
}

