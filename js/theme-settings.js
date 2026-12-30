/* =========================
   THEME
========================= */

function updateSelectedButtons() {
  document.querySelectorAll("[data-theme]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.theme === settings.theme
    );
  });

  document.querySelectorAll("[data-color]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.color === settings.color
    );
  });

  document.querySelectorAll("[data-effect], [data-cursor-glow]").forEach(button => {
    const selected = button.hasAttribute("data-effect")
      ? button.dataset.effect === settings.effect
      : button.dataset.cursorGlow === settings.cursorGlow;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  document.querySelectorAll("[data-motion]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.motion === settings.motion
    );
  });

  if ($("intensity")) $("intensity").value = settings.intensity;
  if ($("cursorGlowSize")) $("cursorGlowSize").value = settings.cursorGlowSize ?? defaults.cursorGlowSize;
  if ($("cursorGlowIntensity")) $("cursorGlowIntensity").value = settings.cursorGlowIntensity ?? defaults.cursorGlowIntensity;
  if ($("cursorGlowSizeValue")) $("cursorGlowSizeValue").textContent = (settings.cursorGlowSize ?? defaults.cursorGlowSize) + " px";
  if ($("cursorGlowIntensityValue")) $("cursorGlowIntensityValue").textContent = (settings.cursorGlowIntensity ?? defaults.cursorGlowIntensity) + "%";
  if ($("uiRadius")) $("uiRadius").value = settings.uiRadius ?? defaults.uiRadius;
  if ($("fontScale")) $("fontScale").value = settings.fontScale ?? defaults.fontScale;
  if ($("intensityValue")) $("intensityValue").textContent = settings.intensity + "%";
  if ($("radiusValue")) $("radiusValue").textContent = (settings.uiRadius ?? defaults.uiRadius) + " px";
  if ($("fontScaleValue")) $("fontScaleValue").textContent = (settings.fontScale ?? defaults.fontScale) + "%";
  document.querySelectorAll("[data-density]").forEach(button => button.classList.toggle("selected", button.dataset.density === settings.uiDensity));
  ["responseStyle","responseTone","responseLanguage"].forEach(id => { if ($(id)) $(id).value = settings[id] || defaults[id]; });
  if ($("useEmoji")) $("useEmoji").checked = !!settings.useEmoji;
  if ($("multiIntroMotion")) $("multiIntroMotion").checked = settings.multiIntroAnimation !== false;
  ["answerFormat","technicalDepth"].forEach(id => { if ($(id)) $(id).value = settings[id] || defaults[id]; });
  if ($("creativity")) $("creativity").value = settings.creativity ?? defaults.creativity;
  if ($("creativityValue")) $("creativityValue").textContent = (settings.creativity ?? defaults.creativity) + "%";
  if ($("enterToSend")) $("enterToSend").checked = settings.enterToSend !== false;
  if ($("memoryAutoEnabled")) $("memoryAutoEnabled").checked = settings.memoryAutoEnabled !== false;
}

function applyTheme() {
  const selectedColor = colors[settings.color] || colors.red;
  const [accent, accent2] = selectedColor;

  const themes = {
    liquid: ["#111214", "#202124", "#292B2F"],
    frost: ["#15191D", "#202A31", "#2C3942"],
    darkglass: ["#0E1115", "#191D22", "#252B32"],
    pureblack: ["#070809", "#111316", "#1B1F23"]
  };

  const theme = themes[settings.theme] || themes.liquid;

  document.documentElement.style.setProperty("--bg", theme[0]);
  document.documentElement.style.setProperty("--panel", theme[1]);
  document.documentElement.style.setProperty("--panel2", theme[2]);
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent2", accent2);

  const rgb = parseInt(accent.slice(1), 16);
  const r = (rgb >> 16) & 255;
  const g = (rgb >> 8) & 255;
  const b = rgb & 255;

  document.documentElement.style.setProperty(
    "--glow",
    `rgba(${r},${g},${b},.25)`
  );

  document.body.classList.toggle("no-motion", settings.motion === "off");
  document.body.classList.toggle("no-multi-intro", settings.multiIntroAnimation === false);
  document.documentElement.style.setProperty("--ui-radius", (Number(settings.uiRadius) || 22) + "px");
  document.documentElement.style.setProperty("--font-scale", (Number(settings.fontScale) || 100) / 100);
  document.body.classList.toggle("compact-ui", settings.uiDensity === "compact");
  updateSelectedButtons();
  window.syncLiquidLight?.();
  if (typeof renderSettingsAppearancePreview === "function") renderSettingsAppearancePreview();
  saveSettings();
}
