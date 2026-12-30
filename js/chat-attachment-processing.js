"use strict";

/* These are the current Worker wire limits, including base64 padding. The
 * aggregate is enforced before any byte conversion or network request. */
const SIRENA_INLINE_FILE_LIMIT = 8 * 1024 * 1024;
const SIRENA_INLINE_TOTAL_LIMIT = 12 * 1024 * 1024;
const SIRENA_INLINE_VISUAL_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);
const SIRENA_INLINE_MEDIA_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime", "video/x-matroska", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm"]);
const SIRENA_INLINE_TEXT_TYPES = new Set(["text/plain", "text/markdown", "text/csv", "text/html", "text/css", "text/xml", "text/javascript", "application/json", "application/xml", "application/javascript", "application/x-yaml", "text/yaml", "application/yaml", "text/tab-separated-values"]);
const SIRENA_TEXT_EXTENSIONS = /\.(?:txt|md|markdown|csv|tsv|json|xml|yaml|yml|log|html|htm|css|js|ts|jsx|tsx|py|lua|sql|sh|ps1|rb|go|rs|c|cpp|h|hpp|java|kt|ini|toml|conf)$/i;

function sirenaAttachmentMime(file) {
  const supplied = String(file.type || "").trim().toLowerCase().split(";")[0];
  const aliases = { "image/jpg": "image/jpeg", "application/x-javascript": "application/javascript", "text/x-markdown": "text/markdown", "application/x-json": "application/json" };
  const normalized = aliases[supplied] || supplied;
  if (SIRENA_INLINE_VISUAL_TYPES.has(normalized) || SIRENA_INLINE_MEDIA_TYPES.has(normalized) || SIRENA_INLINE_TEXT_TYPES.has(normalized)) return normalized;
  if (!normalized || normalized === "application/octet-stream" || normalized === "text/x-python" || normalized.startsWith("text/x-")) {
    if (SIRENA_TEXT_EXTENSIONS.test(file.name || "")) return "text/plain";
    return sirenaMimeForName(file.name);
  }
  // Never re-label an explicitly unsupported binary as text based solely on
  // its filename. It belongs to the local workspace bridge.
  return normalized;
}

function estimateSirenaWireBytes(size) { return Math.ceil(Number(size) / 3) * 3; }

function planSirenaChatAttachments(files) {
  let inlineBytes = 0;
  return files.map(file => {
    const mime = sirenaAttachmentMime(file);
    const size = Math.max(0, Number(file.size) || 0);
    const wireBytes = estimateSirenaWireBytes(size);
    const recognized = SIRENA_INLINE_VISUAL_TYPES.has(mime) || SIRENA_INLINE_MEDIA_TYPES.has(mime) || SIRENA_INLINE_TEXT_TYPES.has(mime);
    const inline = recognized && size > 0 && wireBytes <= SIRENA_INLINE_FILE_LIMIT && inlineBytes + wireBytes <= SIRENA_INLINE_TOTAL_LIMIT && String(file.name || "").length <= 180;
    if (inline) inlineBytes += wireBytes;
    return { file, mime, inline, media: inline && SIRENA_INLINE_MEDIA_TYPES.has(mime) };
  });
}

// Within a browser session, reusing exactly the same File instance should not
// create a second copy in IndexedDB nor repeat expensive base64 conversion.
const sirenaChatLocalFileRefs = new WeakMap();

async function prepareSirenaChatAttachments(attachments, signal) {
  const attachmentData = [];
  const largeAttachmentRefs = [];
  let requiresMultiAi = false;
  let storedAny = false;

  for (const planned of planSirenaChatAttachments(attachments)) {
    signal?.throwIfAborted();
    const { file, mime, inline, media } = planned;
    if (inline) {
      const data = await fileToBase64(file, signal);
      signal?.throwIfAborted();
      attachmentData.push({ name: file.name, size: file.size, mime_type: mime, data });
      requiresMultiAi ||= media;
      continue;
    }

    let saved = sirenaChatLocalFileRefs.get(file);
    // The user may have deleted a cached file from the workspace since it was
    // attached. Verify the reference before reusing it.
    if (saved) {
      try { await sirenaLargeFileOperation({ operation: "info", id: saved.id }); }
      catch (_) { saved = null; }
      signal?.throwIfAborted();
    }
    if (!saved) {
      saved = await sirenaLargeFileSave(file, signal);
      signal?.throwIfAborted();
      sirenaChatLocalFileRefs.set(file, saved);
      storedAny = true;
    }
    largeAttachmentRefs.push(saved);
    requiresMultiAi = true;
  }
  // Rebuild the file list once per batch rather than once for every file.
  if (storedAny) await renderSirenaLargeFiles();
  signal?.throwIfAborted();
  return { attachmentData, largeAttachmentRefs, requiresMultiAi };
}
