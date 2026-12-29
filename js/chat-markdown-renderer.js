"use strict";

function renderSirenaMarkdown(container, source) {
  const text = String(source ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let list = null, code = null;
  const flushList = () => { if (list) { container.appendChild(list); list = null; } };
  const inline = (parent, value) => {
    const pattern = /(\`[^\`]+\`|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|(?<!_)_[^_\n]+_(?!_)|~~[^~]+~~)/g;
    let last = 0, match;
    while ((match = pattern.exec(value))) {
      if (match.index > last) parent.appendChild(document.createTextNode(value.slice(last, match.index)));
      const raw = match[0], node = raw[0] === "\`" ? document.createElement("code") :
        raw.startsWith("~~") ? document.createElement("del") :
        raw.startsWith("**") || raw.startsWith("__") ? document.createElement("strong") : document.createElement("em");
      node.textContent = raw.slice(raw.startsWith("~~") ? 2 : raw[0] === "\`" ? 1 : 1, raw.startsWith("~~") ? -2 : raw[0] === "\`" ? -1 : -1);
      parent.appendChild(node); last = pattern.lastIndex;
    }
    if (last < value.length) parent.appendChild(document.createTextNode(value.slice(last)));
  };
  lines.forEach(line => {
    if (line.startsWith("```")) {
      flushList();
      if (code) { container.appendChild(code); code = null; }
      else { code = document.createElement("pre"); const block = document.createElement("code"); code.appendChild(block); code._code = block; }
      return;
    }
    if (code) { code._code.appendChild(document.createTextNode(line + "\n")); return; }
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    const item = line.match(/^\s*([-*+] |\d+[.)] )(.+)$/);
    if (item) {
      if (!list) list = document.createElement(/^\s*\d/.test(line) ? "ol" : "ul");
      const li = document.createElement("li"); inline(li, item[2]); list.appendChild(li); return;
    }
    flushList();
    if (!line.trim()) return;
    if (/^\s*>/.test(line)) { const q=document.createElement("blockquote"); inline(q,line.replace(/^\s*>\s?/,"")); container.appendChild(q); return; }
    const p = document.createElement(heading ? "h" + heading[1].length : "p");
    inline(p, heading ? heading[2] : line); container.appendChild(p);
  });
  flushList();
  if (code) container.appendChild(code);
}
