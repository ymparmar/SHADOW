import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let y = 0, vy = 0, score = 0, alive = true, grounded = true;
  let obstacles = [];
  const loop = createLoop((dt) => {
    if (!alive) return;
    const speed = 140 + level * 12 + score * 2;
    vy += 980 * dt;
    y += vy * dt;
    const floor = view.height - 36;
    if (y > floor) { y = floor; vy = 0; grounded = true; }
    if (rng() < dt * (0.7 + level * 0.05)) obstacles.push({ x: view.width + 20, w: 18 + rng() * 16, h: 28 + rng() * 30 });
    obstacles.forEach((o) => { o.x -= speed * dt; });
    obstacles = obstacles.filter((o) => o.x > -40);
    const px = 48;
    for (const o of obstacles) {
      if (px + 16 > o.x && px < o.x + o.w && y > floor - o.h) {
        alive = false;
        onOver(score);
        beep(180);
      }
    }
    score += dt * 8;
    onScore(score);
    draw(floor);
  });
  function draw(floor) {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = gamePalette().cell;
    ctx.fillRect(0, floor + 16, width, 20);
    ctx.fillStyle = "#3cf0ff";
    ctx.beginPath();
    ctx.arc(56, y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#b56bff";
    obstacles.forEach((o) => ctx.fillRect(o.x, floor + 16 - o.h, o.w, o.h));
  }
  return {
    start() { view = fitCanvas(canvas); y = view.height - 36; loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer() {
      if (!alive) return;
      if (grounded) { vy = -420; grounded = false; beep(520); }
    }
  };
}
