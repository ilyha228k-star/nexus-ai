"use strict";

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
