import { fitCanvas , gamePalette } from "./engine.js";
import { shuffle } from "./rng.js";

export function createGame({ canvas, rng, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let tiles = [], score = 0, alive = true;
  function solved() {
    return tiles.every((v, i) => (i === 8 ? v === 0 : v === i + 1));
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    const cell = Math.min(72, (Math.min(width, height) - 24) / 3);
    tiles.forEach((v, i) => {
      const x = 16 + (i % 3) * cell;
      const y = 40 + Math.floor(i / 3) * cell;
      if (!v) return;
      ctx.fillStyle = gamePalette().cell;
      ctx.fillRect(x, y, cell - 8, cell - 8);
      ctx.fillStyle = gamePalette().text;
      ctx.font = "700 22px sans-serif";
      ctx.fillText(String(v), x + 18, y + 36);
    });
  }
  return {
    start() {
      view = fitCanvas(canvas);
      tiles = shuffle(rng, [1, 2, 3, 4, 5, 6, 7, 8, 0]);
      draw();
    },
    pause() {},
    resume() { draw(); },
    destroy() {},
    onPointer(px, py) {
      if (!alive) return;
      const cell = Math.min(72, (Math.min(view.width, view.height) - 24) / 3);
      const x = Math.floor((px - 16) / cell);
      const y = Math.floor((py - 40) / cell);
      if (x < 0 || y < 0 || x > 2 || y > 2) return;
      const i = y * 3 + x;
      const empty = tiles.indexOf(0);
      const ex = empty % 3, ey = Math.floor(empty / 3);
      if (Math.abs(ex - x) + Math.abs(ey - y) !== 1) return;
      [tiles[i], tiles[empty]] = [tiles[empty], tiles[i]];
      score += 1;
      onScore(score);
      beep(380);
      if (solved()) { alive = false; onOver(score); }
      draw();
    }
  };
}
