"use strict";

// Explicit, local snapshot only. Do not access attachment bytes, account sync,
// model metadata, other conversations, request context or browser storage.
const sirenaChatExportButton = $("chatExportBtn");
const sirenaChatExportUrls = new Set();
function currentSirenaChatForExport() {
  if (!currentChatId) return null;
  return chats.find(chat => chat.id === currentChatId && Array.isArray(chat.messages) &&
    chat.messages.some(message => message && ["user", "assistant"].includes(message.role) && typeof message.text === "string")) || null;
}
function syncSirenaChatExport() {
  sirenaChatExportButton.hidden = !currentSirenaChatForExport();
  sirenaChatExportButton.disabled = busy;
  sirenaChatExportButton.title = busy ? "Дождись ответа или останови его, чтобы скачать переписку" : "Скачать текущий чат (.md), только текст";
}
function sirenaChatExportScopeMatches(uid, epoch, chat) {
  // Same authentication transition guard as account-scoped animation history.
  return !authInitPromise && (sirenaAuth?.currentUser?.uid || null) === uid && uid === sirenaLocalWorkspaceUid &&
    epoch === sirenaWorkspaceSessionToken() && !(sirenaAuth && uid === null && $("accountSyncStatus")?.dataset.state === "working") &&
    !busy && $("chatView").classList.contains("active") && currentSirenaChatForExport() === chat;
}
function sirenaChatExportVisibleText(entry, count) {
  let text = entry.role === "user" ? entry.text : normalizeDisplayText(entry.text);
  // Legacy internal Animation briefs were once persisted, but the ordinary
  // chat renderer only exposes their user idea. Match that visible behavior.
  if (entry.role === "user" && text.startsWith("[SIRENA ANIMATIONS — CONTENT FLOW]")) {
    const idea=text.match(/^ИДЕЯ ПОЛЬЗОВАТЕЛЯ \(СОХРАНИ СМЫСЛ И ДЕТАЛИ\):\s*([\s\S]*?)(?=\nВИЗУАЛЬНЫЙ СТИЛЬ:)/m);
    text=idea?.[1].trim() || "Создание видео";
  }
  // An attachment-only turn has a generated text summary of filenames. Exclude
  // that redundant summary, as it can include private Workspace paths.
  if (count && entry.role === "user" && text === "Вложения: " + entry.attachments.map(file => file?.name).join(", ")) return "";
  return text;
}
function sirenaMarkdownFenceBoundary(text) {
  // Keep the exact message text. If its Markdown fence is unfinished, append
  // only the closing delimiter to prevent later role headings becoming code.
  let open = null;
  for (const match of text.matchAll(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm)) {
    const token = match[1], rest = match[2];
    if (open) {
      if (token[0] === open[0] && token.length >= open.length && !rest.trim()) open = null;
    } else if (token[0] === "~" || !rest.includes("`")) open = token;
  }
  return open ? "\n" + open : "";
}
function sirenaChatExportMarkdown(chat) {
  const parts = ["# SIRENA — переписка", "Сохранённые текстовые сообщения. Вложения, служебные данные и детали работы моделей не включены. Незакрытые ограждения Markdown закрыты только для читаемости файла."];
  for (const entry of chat.messages) {
    if (!entry || !["user", "assistant"].includes(entry.role) || typeof entry.text !== "string") continue;
    const count = Array.isArray(entry.attachments) ? entry.attachments.filter(Boolean).length : 0;
    const heading = entry.role === "user" ? "## Пользователь" : "## SIRENA" + (entry.incomplete === true ? " (ответ не завершён)" : "");
    const text = sirenaChatExportVisibleText(entry,count);
    parts.push(heading + (count ? "\n\nВложения: " + count + " (файлы не включены)" : "") + (text ? "\n\n" + text + sirenaMarkdownFenceBoundary(text) : ""));
  }
  return parts.join("\n\n") + "\n";
}
function releaseSirenaChatExportUrl(url) {
  if (sirenaChatExportUrls.delete(url)) URL.revokeObjectURL(url);
}
function downloadSirenaCurrentChat(event) {
  if (!event.isTrusted) return;
  const chat = currentSirenaChatForExport(), uid = sirenaLocalWorkspaceUid, epoch = sirenaWorkspaceSessionToken();
  if (!chat) return;
  if (!sirenaChatExportScopeMatches(uid,epoch,chat)) {
    alert("Сейчас чат нельзя скачать. Дождись завершения ответа или обновления аккаунта и попробуй снова.");
    return;
  }
  const content = sirenaChatExportMarkdown(chat);
  if (!sirenaChatExportScopeMatches(uid,epoch,chat)) return;
  const blob = new Blob([content],{type:"text/markdown;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  sirenaChatExportUrls.add(url);
  const anchor = document.createElement("a");
  anchor.href=url;
  anchor.download="sirena-chat-"+new Date().toISOString().replace(/[:.]/g,"-")+".md";
  anchor.hidden=true;
  try { document.body.appendChild(anchor);anchor.click(); }
  finally { anchor.remove();setTimeout(()=>releaseSirenaChatExportUrl(url),30000); }
}
sirenaChatExportButton.addEventListener("click",downloadSirenaCurrentChat);
document.addEventListener("sirena-account-changing",()=>{
  sirenaChatExportButton.hidden=true;
  for (const url of sirenaChatExportUrls) releaseSirenaChatExportUrl(url);
});
syncSirenaChatExport();
