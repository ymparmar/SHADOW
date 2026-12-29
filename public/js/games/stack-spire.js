import { createLoop, fitCanvas , gamePalette } from "./engine.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let stack = [];
  let mover = { x: 0, w: 120, dir: 1 };
  let score = 0, alive = true;
  const loop = createLoop((dt) => {
    if (!alive) return;
    mover.x += mover.dir * (90 + level * 10 + score * 4) * dt;
    if (mover.x < 8 || mover.x + mover.w > view.width - 8) mover.dir *= -1;
    draw();
  });
  function reset() {
    view = fitCanvas(canvas);
    stack = [{ x: view.width / 2 - 60, w: 120 }];
    mover = { x: 10, w: 120, dir: 1 };
    score = 0;
    alive = true;
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    stack.forEach((slab, i) => {
      ctx.fillStyle = i % 2 ? "#3cf0ff" : "#b56bff";
      ctx.fillRect(slab.x, height - 40 - i * 18, slab.w, 16);
    });
    ctx.fillStyle = "#f0c36a";
    ctx.fillRect(mover.x, height - 40 - stack.length * 18, mover.w, 16);
  }
  return {
    start() { reset(); loop.start(); },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onPointer() {
      if (!alive) return;
      const top = stack[stack.length - 1];
      const left = Math.max(top.x, mover.x);
      const right = Math.min(top.x + top.w, mover.x + mover.w);
      const w = right - left;
      if (w < 12) { alive = false; onOver(score); beep(160); return; }
      stack.push({ x: left, w });
      mover.w = w;
      score += 1;
      onScore(score);
      beep(480);
    }
  };
}
