import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let paddle = 0, ball = { x: 0, y: 0, vx: 120, vy: -160 }, bricks = [], score = 0, alive = true;
  const loop = createLoop((dt) => {
    if (!alive) return;
    ball.x += ball.vx * dt * (1 + level * 0.04);
    ball.y += ball.vy * dt * (1 + level * 0.04);
    if (ball.x < 8 || ball.x > view.width - 8) ball.vx *= -1;
    if (ball.y < 8) ball.vy *= -1;
    if (ball.y > view.height - 28 && ball.x > paddle && ball.x < paddle + 70) { ball.vy = -Math.abs(ball.vy); beep(360); }
    if (ball.y > view.height) { alive = false; onOver(score); }
    bricks.forEach((b) => {
      if (b.alive && ball.x > b.x && ball.x < b.x + b.w && ball.y > b.y && ball.y < b.y + b.h) {
        b.alive = false; ball.vy *= -1; score += 1; onScore(score); beep(500);
      }
    });
    if (bricks.every((b) => !b.alive)) { alive = false; onOver(score); }
    draw();
  });
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    bricks.forEach((b) => { if (b.alive) { ctx.fillStyle = "#b56bff"; ctx.fillRect(b.x, b.y, b.w, b.h); } });
    ctx.fillStyle = "#3cf0ff";
    ctx.fillRect(paddle, height - 22, 70, 10);
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  return {
    start() {
      view = fitCanvas(canvas);
      paddle = view.width / 2 - 35;
      ball = { x: view.width / 2, y: view.height - 40, vx: 130, vy: -170 };
      bricks = [];
      for (let r = 0; r < 4; r += 1) for (let c = 0; c < 6; c += 1) {
        bricks.push({ x: 10 + c * ((view.width - 20) / 6), y: 24 + r * 18, w: (view.width - 28) / 6, h: 14, alive: true });
      }
      loop.start();
    },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer(px) { paddle = Math.max(0, Math.min(view.width - 70, px - 35)); }
  };
}
