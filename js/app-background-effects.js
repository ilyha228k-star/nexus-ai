/* Liquid Light: a lightweight CSS wash plus an event-driven pointer halo.
   Replaces the old hidden full-screen canvas and its endless drawing loop. */
(function () {
  "use strict";
  const root = document.body;
  const app = document.querySelector(".app");
  if (!root || !app) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = window.matchMedia("(hover: hover) and (pointer: fine)");
  const hero = $("hero");
  const welcomeSvg = hero?.querySelector("svg.sirena-mark");
  const oldCanvas = $("fx");

  // Kept in the HTML for compatibility, but never allocate a drawing surface.
  if (oldCanvas) {
    oldCanvas.width = 0;
    oldCanvas.height = 0;
    oldCanvas.hidden = true;
  }

  const wash = document.createElement("div");
  wash.id = "sirena-liquid-wash";
  wash.setAttribute("aria-hidden", "true");
  // Three soft gradients drift independently instead of drawing particles on
  // a full-screen canvas. CSS transforms/opacity stay composited.
  const blob = document.createElement("span");
  blob.className = "sirena-liquid-blob";
  wash.append(blob);
  // Smaller floating drops give the lava lamp a varied silhouette.
  for (const variant of ["cool", "warm"]) {
    const drop = document.createElement("span");
    drop.className = "sirena-liquid-drop " + variant;
    wash.append(drop);
  }
  app.prepend(wash);

  const glow = document.createElement("div");
  glow.id = "sirena-pointer-glow";
  glow.setAttribute("aria-hidden", "true");
  glow.hidden = true;
  app.append(glow);

  let idleTimer = null;
  let pointerAllowed = false;
  let motionAllowed = false, lastSvgState = null;
  let lastTarget = null, pointerShape = "arrow";

  function stopPointer() {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = null;
    lastTarget = null;
    glow.classList.remove("is-visible");
  }

  function onPointerMove(event) {
    if (!pointerAllowed || event.pointerType !== "mouse") return;
    // Native cursor stays available: on text, buttons and resizing controls
    // only a tiny light accent is used, rather than drawing a false arrow.
    if (event.target !== lastTarget) {
      lastTarget = event.target;
      const cursor = lastTarget instanceof Element ? getComputedStyle(lastTarget).cursor : "auto";
      pointerShape = cursor === "auto" || cursor === "default" ? "arrow" : "spot";
      glow.dataset.pointerShape = pointerShape;
    }
    // Follow the event coordinates in the same update. No easing, smoothing
    // or queued animation frame: the native pointer never outruns its light.
    glow.style.transform = pointerShape === "arrow"
      ? `translate3d(${event.clientX}px,${event.clientY}px,0) translate(-11%,-7%)`
      : `translate3d(${event.clientX}px,${event.clientY}px,0) translate(-50%,-50%)`;
    glow.classList.add("is-visible");
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(stopPointer, 1050);
  }

  function syncWelcomeMotion() {
    if (!welcomeSvg?.pauseAnimations) return;
    // Avoid running SMIL when the welcome screen isn't visible. This also
    // covers opening another chat or switching to settings without a reload.
    const visible = Boolean(hero?.getClientRects().length);
    const animate = motionAllowed && visible;
    if (lastSvgState === animate) return;
    lastSvgState = animate;
    if (animate) welcomeSvg.unpauseAnimations();
    else {
      welcomeSvg.pauseAnimations();
      welcomeSvg.setCurrentTime?.(0);
    }
  }

  function syncLiquidLight() {
    const intensity = Math.max(0, Math.min(100, Number(settings.intensity) || 0)) / 100;
    const effect = ["aurora", "particles", "pearl"].includes(settings.effect) && intensity > 0
      ? settings.effect : "none";
    const cursorSize = Math.max(18, Math.min(44, Number(settings.cursorGlowSize) || defaults.cursorGlowSize));
    const cursorIntensity = Math.max(0, Math.min(100, Number(settings.cursorGlowIntensity ?? defaults.cursorGlowIntensity) || 0)) / 100;
    const cursorEffect = ["prism", "pearl"].includes(settings.cursorGlow) && cursorIntensity > 0
      ? settings.cursorGlow : "none";
    const enabled = effect !== "none";
    const visibleTab = !document.hidden;
    const noMotion = settings.motion === "off" || reduced.matches;
    const allowMovement = visibleTab && !noMotion && desktop.matches;
    const movingBackground = allowMovement && ["aurora", "particles"].includes(effect);

    root.dataset.liquidEffect = effect;
    root.dataset.liquidCursor = cursorEffect;
    root.dataset.liquidMotion = allowMovement && (enabled || cursorEffect !== "none") ? "on" : "off";
    root.dataset.liquidBackgroundMotion = movingBackground ? "on" : "off";
    root.dataset.liquidVisible = visibleTab ? "yes" : "no";
    root.style.setProperty("--liquid-intensity", intensity);
    root.style.setProperty("--liquid-cursor-size", cursorSize + "px");
    root.style.setProperty("--liquid-cursor-intensity", cursorIntensity);
    const selected = (colors[settings.color] || colors.red || ["#A9C5D8"])[0];
    root.style.setProperty("--liquid-tint", selected);
    wash.hidden = !enabled;
    motionAllowed = allowMovement && (enabled || cursorEffect !== "none");
    pointerAllowed = allowMovement && cursorEffect !== "none";
    if (!pointerAllowed) stopPointer();
    glow.hidden = !pointerAllowed;
    syncWelcomeMotion();
  }

  window.syncLiquidLight = syncLiquidLight;
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", stopPointer, { passive: true });
  window.addEventListener("blur", stopPointer);
  document.addEventListener("visibilitychange", syncLiquidLight);
  window.addEventListener("resize", syncLiquidLight, { passive: true });
  reduced.addEventListener?.("change", syncLiquidLight);
  desktop.addEventListener?.("change", syncLiquidLight);
  if (hero) {
    const observer = new MutationObserver(syncWelcomeMotion);
    observer.observe(hero, { attributes: true, attributeFilter: ["style", "class", "hidden"] });
    const chatView = $("chatView");
    if (chatView) observer.observe(chatView, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
  }
})();
