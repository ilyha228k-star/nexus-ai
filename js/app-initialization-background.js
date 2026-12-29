/* =========================
   BACKGROUND
========================= */

const canvas = $("fx");
const ctx = canvas.getContext("2d");

let particles = [];

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;

  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  particles = Array.from({ length: 45 }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    size: Math.random() * 2 + 1,
    speed: Math.random() * 0.35 + 0.1
  }));
}

function drawBackground() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  const intensity = settings.intensity / 100;

  if (settings.effect !== "none" && intensity > 0) {
    const color = (colors[settings.color] || colors.red)[0];

    if (settings.effect === "particles") {
      particles.forEach(particle => {
        particle.y -= particle.speed;

        if (particle.y < 0) {
          particle.y = window.innerHeight;
          particle.x = Math.random() * window.innerWidth;
        }

        ctx.globalAlpha = intensity * 0.7;
        ctx.fillStyle = color;

        ctx.beginPath();
        ctx.arc(
          particle.x,
          particle.y,
          particle.size,
          0,
          Math.PI * 2
        );
        ctx.fill();
      });
    }

    if (settings.effect === "aurora") {
      const gradient = ctx.createRadialGradient(
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        0,
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        window.innerWidth * 0.7
      );

      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");

      ctx.globalAlpha = intensity * 0.12;
      ctx.fillStyle = gradient;
      ctx.fillRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
      );
    }
  }

  ctx.globalAlpha = 1;
  animationFrame = requestAnimationFrame(drawBackground);
}

window.addEventListener("resize", resizeCanvas);

/* =========================
   INITIALIZATION
========================= */

function init() {
  loadStorage();
  initFirebaseAuth();
  applyTheme();
  renderNotes();
  renderMemories();
  renderSkills();
  renderPlugins();

  resizeCanvas();
  drawBackground();

  const footer = document.querySelector(".footer");

  if (footer) {
    footer.textContent =
      "SIRENA AI • Искусственный интеллект. Может ошибаться — проверяй важную информацию.";
  }

  if (chats.length > 0) {
  const latestChat = chats.slice().sort(
    (a, b) => b.updatedAt - a.updatedAt
  )[0];

  openChat(latestChat.id);
} else {
  renderHistory();
  showView("chatView");
  }

  loadProviders();

  console.log("SIRENA AI initialized successfully.");
}

init();
