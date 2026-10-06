/**
 * Chuva de confete nas cores do SprintFlow, desenhada num canvas temporário.
 * Sem dependência externa. Não roda se o usuário pediu menos movimento no sistema.
 */
export function fireConfetti() {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const css = getComputedStyle(document.documentElement);
  const colors = ["--primary", "--success", "--info", "--warning", "--foreground"].map(
    (v) => `hsl(${css.getPropertyValue(v).trim()})`
  );

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    pointerEvents: "none",
    zIndex: "100",
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const W = window.innerWidth;
  const H = window.innerHeight;
  const DURATION = 2600;

  // Dois jatos, saindo dos cantos de baixo em direção ao centro.
  const pieces = Array.from({ length: 160 }, (_, i) => {
    const fromLeft = i % 2 === 0;
    const angle = (fromLeft ? -60 : -120) + (Math.random() - 0.5) * 50;
    const speed = 9 + Math.random() * 11;
    const rad = (angle * Math.PI) / 180;
    return {
      x: fromLeft ? 0 : W,
      y: H * 0.92,
      vx: Math.cos(rad) * speed,
      vy: Math.sin(rad) * speed,
      w: 6 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.35,
      color: colors[i % colors.length],
    };
  });

  const start = performance.now();
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, W, H);
    // some suavemente no último terço
    ctx.globalAlpha = t < DURATION * 0.66 ? 1 : Math.max(0, 1 - (t - DURATION * 0.66) / (DURATION * 0.34));
    for (const p of pieces) {
      p.vy += 0.28; // gravidade
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.spin;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (t < DURATION) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
