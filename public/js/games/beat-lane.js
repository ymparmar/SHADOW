import { createLoop, fitCanvas , gamePalette } from "./engine.js";
import { randInt } from "./rng.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let notes = [], score = 0, alive = true, misses = 0;
  const lanes = 3;
  const loop = createLoop((dt) => {
    if (!alive) return;
    if (rng() < dt * (1.2 + level * 0.08)) notes.push({ lane: randInt(rng, 0, lanes - 1), y: -10 });
    notes.forEach((n) => { n.y += (140 + level * 10) * dt; });
    const hitY = view.height - 48;
    const before = notes.length;
    notes = notes.filter((n) => n.y < hitY + 24);
    misses += before - notes.length;
    if (misses >= 6) { alive = false; onOver(score); }
    draw(hitY);
  });
  function draw(hitY) {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    const w = width / lanes;
    for (let i = 0; i < lanes; i += 1) {
      ctx.strokeStyle = gamePalette().cell;
      ctx.strokeRect(i * w + 6, 8, w - 12, height - 16);
    }
    ctx.fillStyle = "#f0c36a";
    ctx.fillRect(8, hitY, width - 16, 4);
    notes.forEach((n) => {
      ctx.fillStyle = "#3cf0ff";
      ctx.fillRect(n.lane * w + 16, n.y, w - 32, 16);
    });
  }
  return {
    start() { view = fitCanvas(canvas); notes = []; misses = 0; loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer(px) {
      if (!alive) return;
      const lane = Math.min(lanes - 1, Math.floor(px / (view.width / lanes)));
      const hitY = view.height - 48;
      const note = notes.find((n) => n.lane === lane && Math.abs(n.y - hitY) < 28);
      if (!note) { misses += 1; beep(180); return; }
      notes = notes.filter((n) => n !== note);
      score += 1;
      onScore(score);
      beep(600);
    }
  };
}
