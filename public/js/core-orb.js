const REDUCED = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

export function mountCoreOrb(canvas) {
  if (!canvas) return { setListening() {}, stop() {} };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setListening() {}, stop() {} };

  let listening = false;
  let frame = 0;
  let raf = 0;
  let running = true;
  const particles = Array.from({ length: 42 }, (_, i) => ({
    a: (Math.PI * 2 * i) / 42,
    r: 0.34 + (i % 5) * 0.03,
    s: 0.004 + (i % 7) * 0.0007
  }));

  function size() {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(box.width * dpr));
    canvas.height = Math.max(1, Math.floor(box.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw() {
    if (!running) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.28;
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--accent").trim() || "#5ee7f5";
    const violet = styles.getPropertyValue("--violet").trim() || "#b79cff";
    ctx.clearRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 2.1);
    glow.addColorStop(0, accent);
    glow.addColorStop(0.45, "transparent");
    ctx.globalAlpha = listening ? 0.34 : 0.22;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const core = ctx.createRadialGradient(cx - radius * 0.25, cy - radius * 0.3, radius * 0.1, cx, cy, radius);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.28, accent);
    core.addColorStop(1, violet);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    if (!REDUCED()) {
      frame += 1;
      for (const p of particles) {
        p.a += p.s * (listening ? 2.2 : 1);
        const orbit = radius * (1.35 + p.r);
        const x = cx + Math.cos(p.a) * orbit;
        const y = cy + Math.sin(p.a * 1.04) * orbit * 0.72;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(x, y, listening ? 2.2 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    raf = requestAnimationFrame(draw);
  }

  size();
  draw();
  const onResize = () => size();
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
    } else if (!running) {
      running = true;
      draw();
    }
  });

  return {
    setListening(value) {
      listening = Boolean(value);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    }
  };
}
