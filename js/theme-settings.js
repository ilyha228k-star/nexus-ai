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

  document.querySelectorAll("[data-effect]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.effect === settings.effect
    );
  });

  document.querySelectorAll("[data-motion]").forEach(button => {
    button.classList.toggle(
      "selected",
      button.dataset.motion === settings.motion
    );
  });

  if ($("intensity")) $("intensity").value = settings.intensity;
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
}

function applyTheme() {
  const selectedColor = colors[settings.color] || colors.red;
  const [accent, accent2] = selectedColor;

  const themes = {
    liquid: ["#101010", "#191919", "#242424"],
    frost: ["#151719", "#202326", "#2b3034"],
    darkglass: ["#0c0c0d", "#171719", "#222225"],
    pureblack: ["#000000", "#090909", "#151515"]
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
  saveSettings();
}
