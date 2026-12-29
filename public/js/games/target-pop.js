import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let targets = [], score = 0, alive = true, misses = 0;
  const loop = createLoop((dt) => {
    if (!alive) return;
    if (rng() < dt * (1.1 + level * 0.08)) {
      targets.push({ x: 24 + rng() * (view.width - 48), y: 24 + rng() * (view.height - 48), r: 22, life: 1.4 });
    }
    targets.forEach((t) => { t.life -= dt; t.r = Math.max(8, t.r - dt * 6); });
    const before = targets.length;
    targets = targets.filter((t) => t.life > 0);
    misses += before - targets.length;
    if (misses >= 5) { alive = false; onOver(score); }
    draw();
  });
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    targets.forEach((t) => {
      ctx.strokeStyle = "#3cf0ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.stroke();
    });
  }
  return {
    start() { view = fitCanvas(canvas); targets = []; misses = 0; loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer(px, py) {
      if (!alive) return;
      const hit = targets.find((t) => Math.hypot(t.x - px, t.y - py) <= t.r + 6);
      if (!hit) return;
      targets = targets.filter((t) => t !== hit);
      score += 1;
      onScore(score);
      beep(540);
    }
  };
}
