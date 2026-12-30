/* Liquid Light: a lightweight CSS wash plus an event-driven pointer halo.
   Replaces the old hidden full-screen canvas and its endless drawing loop. */
(function () {
  "use strict";
  const root = document.body;
  const app = document.querySelector(".app");
  if (!root || !app) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 701px)");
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
  app.prepend(wash);

  const glow = document.createElement("div");
  glow.id = "sirena-pointer-glow";
  glow.setAttribute("aria-hidden", "true");
  glow.hidden = true;
  app.append(glow);

  let frame = null;
  let idleTimer = null;
  let targetX = 0, targetY = 0, x = 0, y = 0;
  let lastFrame = 0, tracking = false, pointerAllowed = false;
  let motionAllowed = false, lastSvgState = null;

  function stopPointer() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = null;
    tracking = false;
    glow.classList.remove("is-visible");
  }

  function movePointer(timestamp) {
    frame = null;
    if (!pointerAllowed || !tracking) return;
    const dt = Math.min(50, lastFrame ? timestamp - lastFrame : 16);
    lastFrame = timestamp;
    const blend = 1 - Math.exp(-dt / 78);
    const dx = targetX - x, dy = targetY - y;
    if (Math.abs(dx) < .35 && Math.abs(dy) < .35) {
      x = targetX;
      y = targetY;
    } else {
      x += dx * blend;
      y += dy * blend;
    }
    glow.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
    // After catching up, do not schedule another frame until the next move.
    if (x !== targetX || y !== targetY) frame = requestAnimationFrame(movePointer);
    else lastFrame = 0;
  }

  function onPointerMove(event) {
    if (!pointerAllowed || event.pointerType !== "mouse") return;
    targetX = event.clientX;
    targetY = event.clientY;
    if (!tracking) {
      tracking = true;
      lastFrame = 0;
      x = targetX;
      y = targetY;
      glow.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
      glow.classList.add("is-visible");
    }
    if (frame === null && (x !== targetX || y !== targetY)) {
      frame = requestAnimationFrame(movePointer);
    }
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(stopPointer, 850);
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
    const effect = ["aurora", "particles"].includes(settings.effect) && intensity > 0
      ? settings.effect : "none";
    const enabled = effect !== "none";
    const visibleTab = !document.hidden;
    const noMotion = settings.motion === "off" || reduced.matches;
    const allowMovement = enabled && visibleTab && !noMotion && desktop.matches;

    root.dataset.liquidEffect = effect;
    root.dataset.liquidMotion = allowMovement ? "on" : "off";
    root.dataset.liquidVisible = visibleTab ? "yes" : "no";
    root.style.setProperty("--liquid-intensity", intensity);
    const selected = (colors[settings.color] || colors.red || ["#A9C5D8"])[0];
    // Only palette colors, never user-provided CSS. Mix with a fixed pearl
    // shade so the default remains quiet and other color choices stay soft.
    root.style.setProperty("--liquid-tint", selected);
    wash.hidden = !enabled;
    motionAllowed = allowMovement;
    pointerAllowed = allowMovement;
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
  $("intensity")?.addEventListener("input", syncLiquidLight);
  if (hero) {
    const observer = new MutationObserver(syncWelcomeMotion);
    observer.observe(hero, { attributes: true, attributeFilter: ["style", "class", "hidden"] });
    const chatView = $("chatView");
    if (chatView) observer.observe(chatView, { attributes: true, attributeFilter: ["class", "style", "hidden"] });
  }
})();
