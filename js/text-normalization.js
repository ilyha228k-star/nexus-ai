"use strict";

function normalizeDisplayText(value) {
  const source = String(value == null ? "" : value);
  return source.split(/(\x60{3}[\s\S]*?\x60{3})/g).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/\\+r\\+n/gi, "\n")
      .replace(/\\+n/gi, "\n")
      .replace(/\\+r/gi, "\n")
      .replace(/\\+t/gi, "\t");
  }).join("");
}
