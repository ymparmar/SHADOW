const REDUCED = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

export function mountCoreOrb(canvas) {
  if (!canvas) return { setState() {}, setAmplitude() {}, stop() {} };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setState() {}, setAmplitude() {}, stop() {} };

  let state = "idle";
  let amplitude = 0;
  let raf = 0;
  let running = true;
  let t = 0;
  const particles = Array.from({ length: 48 }, (_, i) => ({
    a: (Math.PI * 2 * i) / 48,
    r: 0.32 + (i % 6) * 0.028,
    s: 0.0035 + (i % 7) * 0.0006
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
    t += 0.016;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) {
      raf = requestAnimationFrame(draw);
      return;
    }
    const cx = w / 2;
    const cy = h / 2;
    const breath = REDUCED() ? 0 : Math.sin(t * (state === "idle" ? 1.4 : 3.2)) * (state === "listening" ? 6 : 4);
    const react = state === "listening" ? amplitude * 18 : state === "speaking" ? 8 + Math.sin(t * 10) * 4 : state === "thinking" ? 5 : 0;
    const radius = Math.max(8, Math.min(w, h) * 0.22 + breath + react);
    const halo = Math.max(radius + 8, Math.min(w, h) * 0.46);
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--accent").trim() || "#5ee7f5";
    const violet = styles.getPropertyValue("--violet").trim() || "#b79cff";
    ctx.clearRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, halo);
    glow.addColorStop(0, accent);
    glow.addColorStop(0.28, accent);
    glow.addColorStop(0.72, "transparent");
    glow.addColorStop(1, "transparent");
    ctx.globalAlpha = state === "idle" ? 0.2 : 0.34;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, halo, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const core = ctx.createRadialGradient(cx - radius * 0.28, cy - radius * 0.32, radius * 0.08, cx, cy, radius);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.3, accent);
    core.addColorStop(1, violet);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    if (!REDUCED()) {
      const speed = state === "listening" ? 2.4 : state === "thinking" ? 1.8 : state === "speaking" ? 2 : 1;
      for (const p of particles) {
        p.a += p.s * speed;
        const orbit = Math.min(Math.min(w, h) * 0.46, radius * (1.42 + p.r) + (state === "listening" ? amplitude * 16 : 0));
        const x = cx + Math.cos(p.a) * orbit;
        const y = cy + Math.sin(p.a * 1.05) * orbit * 0.74;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.35 + amplitude * 0.5;
        ctx.beginPath();
        ctx.arc(x, y, state === "listening" ? 2.4 : 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    raf = requestAnimationFrame(draw);
  }

  size();
  draw();
  window.addEventListener("resize", size);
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
    setState(next) {
      state = next || "idle";
    },
    setAmplitude(value) {
      amplitude = Math.max(0, Math.min(1, Number(value) || 0));
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
}
