"use strict";

function normalizeDisplayText(value) {
  const source = String(value == null ? "" : value);
  // Keep code literal, including an unfinished fenced block while streaming.
  return source.split(/(\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60\r\n]*\x60)/g).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/\\+r\\+n/gi, "\n")
      .replace(/\\+n/gi, "\n")
      .replace(/\\+r/gi, "\n")
      .replace(/\\+t/gi, "\t");
  }).join("");
}
