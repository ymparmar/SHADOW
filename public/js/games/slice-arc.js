import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let shapes = [], score = 0, alive = true, trail = [];
  const loop = createLoop((dt) => {
    if (!alive) return;
    if (rng() < dt * (1 + level * 0.06)) {
      shapes.push({ x: rng() * view.width, y: view.height + 10, vx: (rng() - 0.5) * 80, vy: -(180 + rng() * 80), r: 14 });
    }
    shapes.forEach((s) => { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 220 * dt; });
    shapes = shapes.filter((s) => s.y < view.height + 30);
    trail = trail.slice(-12);
    draw();
  });
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    shapes.forEach((s) => {
      ctx.fillStyle = "#b56bff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = "#3cf0ff";
    ctx.beginPath();
    trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.stroke();
  }
  return {
    start() { view = fitCanvas(canvas); shapes = []; loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer(px, py) {
      if (!alive) return;
      trail.push({ x: px, y: py });
      const hit = shapes.find((s) => Math.hypot(s.x - px, s.y - py) < s.r + 8);
      if (!hit) return;
      shapes = shapes.filter((s) => s !== hit);
      score += 1;
      onScore(score);
      beep(500);
    }
  };
}
