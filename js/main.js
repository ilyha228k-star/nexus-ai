"use strict";

"use strict";

/* =========================
   SIRENA AI — MAIN SCRIPT
==========================*/
  const API_BASE = "https://nexusaiapi.ilyha228k.workers.dev";
const $ = id => document.getElementById(id);

const defaults = {
  theme: "liquid",
  color: "red",
  effect: "aurora",
  intensity: 55,
  cursorGlow: "prism",
  cursorGlowSize: 28,
  cursorGlowIntensity: 70,
  motion: "on",
  multiIntroAnimation: true,
  answerFormat: "adaptive",
  technicalDepth: "adaptive",
  creativity: 50,
  uiRadius: 22,
  uiDensity: "comfortable",
  fontScale: 100,
  responseStyle: "balanced",
  responseTone: "natural",
  responseLanguage: "auto",
  useEmoji: false,
  enterToSend: true,
  aiInstruction: "",
  preferredProvider: "auto",
  thinkingLevel: "medium"
};

const colors = {
  red: ["#A9C5D8", "#DCE8EF"],
  violet: ["#8878ff", "#b5aaff"],
  cyan: ["#36bfce", "#83e5ed"],
  green: ["#35bd88", "#83e5bd"],
  orange: ["#ff923d", "#ffc08c"]
};

// Old settings used one switch for both the pointer and background. Preserve
// the explicit Off/zero choice once; subsequent controls are independent.
function restoreSirenaSettings(raw) {
  const restored = { ...defaults, ...raw };
  if (raw && !Object.prototype.hasOwnProperty.call(raw, "cursorGlow") &&
      (raw.effect === "none" || Number(raw.intensity) === 0)) {
    restored.cursorGlow = "none";
  }
  // The previous 48–128px cloud is now a compact 18–44px ring. Convert
  // legacy choices once so existing visitors actually see the new size.
  if (Number(restored.cursorGlowSize) > 44) {
    restored.cursorGlowSize = Math.round((18 + (Math.min(128, Number(restored.cursorGlowSize)) - 48) * 26 / 80) / 2) * 2;
  }
  if (typeof normalizeSirenaProviderPreference === "function") restored.preferredProvider = normalizeSirenaProviderPreference(restored.preferredProvider);
  if (!["low", "medium", "high"].includes(restored.thinkingLevel)) restored.thinkingLevel = "medium";
  return restored;
}

let settings = { ...defaults };
let busy = false;
let multiAiMode = false;
let currentController = null;
let stoppedByUser = false;
let animationFrame = null;

/* =========================
   ANIMATIONS
========================= */

const animationStyle = document.createElement("style");

animationStyle.textContent = `
.typing {
  display:flex;
  align-items:center;
  gap:9px;
  color:var(--muted);
  font-size:12px;
  padding:12px;
  animation:appear .25s ease;
}

.thinking-dots {
  display:flex;
  gap:4px;
}

.thinking-dots span {
  width:5px;
  height:5px;
  border-radius:50%;
  background:var(--accent);
  animation:thinking 1.2s infinite ease-in-out;
}

.thinking-dots span:nth-child(2) {
  animation-delay:.2s;
}

.thinking-dots span:nth-child(3) {
  animation-delay:.4s;
}

@keyframes thinking {
  0%,60%,100% {
    transform:translateY(0);
    opacity:.35;
  }
  30% {
    transform:translateY(-5px);
    opacity:1;
  }
}
`;

document.head.appendChild(animationStyle);
let chats = [];
let currentChatId = null;

function makeChatTitle(message) {
  let title = message.replace(/\s+/g, " ").trim();
  if (title.length > 32) {
    title = title.slice(0, 32).trim() + "...";
  }
  return title || "Новый чат";
}

