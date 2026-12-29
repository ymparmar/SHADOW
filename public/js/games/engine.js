export function gamePalette() {
  const css = getComputedStyle(document.documentElement);
  return {
    bg: css.getPropertyValue("--game-bg").trim() || "#0b1220",
    cell: css.getPropertyValue("--game-cell").trim() || "#162033",
    text: css.getPropertyValue("--text").trim() || "#f4f7ff",
    accent: css.getPropertyValue("--accent").trim() || "#5ee7f5",
    violet: css.getPropertyValue("--violet").trim() || "#b79cff",
    gold: css.getPropertyValue("--gold").trim() || "#f0c36a"
  };
}

export function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(240, Math.floor(rect.width));
  const height = Math.max(280, Math.floor(rect.height));
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

export function createLoop(step) {
  let raf = 0;
  let last = 0;
  let running = false;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    step(dt);
    raf = requestAnimationFrame(frame);
  }
  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
}

export function pointerPos(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const point = event.touches ? event.touches[0] || event.changedTouches[0] : event;
  return {
    x: point.clientX - rect.left,
    y: point.clientY - rect.top
  };
}
