import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let y = 0, vy = 0, score = 0, alive = true, pipes = [];
  const loop = createLoop((dt) => {
    if (!alive) return;
    vy += 860 * dt;
    y += vy * dt;
    if (rng() < dt * 0.7) {
      const gap = Math.max(90, 140 - level * 4);
      const top = 40 + rng() * (view.height - gap - 80);
      pipes.push({ x: view.width + 10, top, gap });
    }
    pipes.forEach((p) => { p.x -= (120 + level * 8) * dt; });
    pipes = pipes.filter((p) => {
      if (p.x < -40) { score += 1; onScore(score); return false; }
      return true;
    });
    const px = 56;
    for (const p of pipes) {
      if (px + 12 > p.x && px - 12 < p.x + 28 && (y < p.top || y > p.top + p.gap)) {
        alive = false; onOver(score); beep(150);
      }
    }
    if (y < 8 || y > view.height - 8) { alive = false; onOver(score); }
    draw();
  });
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#b56bff";
    pipes.forEach((p) => {
      ctx.fillRect(p.x, 0, 28, p.top);
      ctx.fillRect(p.x, p.top + p.gap, 28, height);
    });
    ctx.fillStyle = "#3cf0ff";
    ctx.beginPath();
    ctx.arc(56, y, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    start() { view = fitCanvas(canvas); y = view.height / 2; vy = 0; pipes = []; loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer() { if (alive) { vy = -280; beep(500); } }
  };
}
