import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let wait = 0, ready = false, armedAt = 0, score = 0, alive = true, best = 9999;
  const loop = createLoop((dt) => {
    if (!alive) return;
    wait -= dt;
    if (!ready && wait <= 0) { ready = true; armedAt = performance.now(); }
    draw();
  });
  function arm() {
    ready = false;
    wait = 0.8 + rng() * (1.6 - Math.min(0.8, level * 0.05));
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = ready ? "#3dffb0" : "#ff6b8a";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = gamePalette().text;
    ctx.font = "600 16px sans-serif";
    ctx.fillText(ready ? "TAP" : "WAIT", width / 2 - 18, height / 2 + 6);
  }
  return {
    start() { view = fitCanvas(canvas); arm(); loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer() {
      if (!alive) return;
      if (!ready) { alive = false; onOver(score); beep(140); return; }
      const ms = Math.round(performance.now() - armedAt);
      best = Math.min(best, ms);
      score += Math.max(1, 400 - ms);
      onScore(score);
      beep(560);
      if (score > 800 + level * 40) { alive = false; onOver(score); return; }
      arm();
    }
  };
}
