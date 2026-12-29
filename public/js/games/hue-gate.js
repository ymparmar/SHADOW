import { createLoop, fitCanvas , gamePalette } from "./engine.js";

const COLORS = ["#3cf0ff", "#b56bff", "#f0c36a", "#3dffb0"];

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let y = 0, vy = 0, color = 0, score = 0, alive = true, angle = 0;
  const loop = createLoop((dt) => {
    if (!alive) return;
    vy += 700 * dt;
    y += vy * dt;
    angle += (1.4 + level * 0.08) * dt;
    const cy = view.height * 0.42;
    if (Math.abs(y - cy) < 18) {
      const slice = Math.floor((((-angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2)) % 4;
      if (slice !== color) { alive = false; onOver(score); beep(150); }
      else if (!hueGatePassed) { score += 1; onScore(score); hueGatePassed = true; beep(500); }
    } else hueGatePassed = false;
    if (y > view.height - 20 || y < 10) { alive = false; onOver(score); }
    draw(cy);
  });
  let hueGatePassed = false;
  function draw(cy) {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, cy);
    ctx.rotate(angle);
    COLORS.forEach((c, i) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(0, 0, 54, i * Math.PI / 2, (i + 1) * Math.PI / 2);
      ctx.stroke();
    });
    ctx.restore();
    ctx.fillStyle = COLORS[color];
    ctx.beginPath();
    ctx.arc(width / 2, y, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    start() { view = fitCanvas(canvas); y = view.height * 0.7; color = Math.floor(rng() * 4); loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer() { if (!alive) return; vy = -280; color = (color + 1) % 4; beep(420); }
  };
}
