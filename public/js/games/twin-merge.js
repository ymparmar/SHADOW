import { fitCanvas , gamePalette } from "./engine.js";
import { randInt } from "./rng.js";

export function createGame({ canvas, rng, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let grid = [];
  let score = 0, alive = true;
  function spawn() {
    const empty = [];
    grid.forEach((row, y) => row.forEach((v, x) => { if (!v) empty.push([x, y]); }));
    if (!empty.length) return;
    const [x, y] = empty[randInt(rng, 0, empty.length - 1)];
    grid[y][x] = rng() < 0.9 ? 2 : 4;
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    const size = Math.min(width, height) - 24;
    const cell = size / 4;
    const ox = (width - size) / 2;
    const oy = (height - size) / 2;
    if (grid.length !== 4) return;
    for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) {
      ctx.fillStyle = grid[y][x] ? gamePalette().cell : gamePalette().cell;
      ctx.fillRect(ox + x * cell + 4, oy + y * cell + 4, cell - 8, cell - 8);
      if (grid[y][x]) {
        ctx.fillStyle = gamePalette().text;
        ctx.font = "700 20px sans-serif";
        ctx.fillText(String(grid[y][x]), ox + x * cell + cell / 2 - 10, oy + y * cell + cell / 2 + 6);
      }
    }
  }
  function slide(dir) {
    const next = grid.map((row) => [...row]);
    const lines = dir === "left" || dir === "right" ? [0, 1, 2, 3] : [0, 1, 2, 3];
    for (const i of lines) {
      let vals = dir === "left" || dir === "right" ? [...next[i]] : next.map((row) => row[i]);
      if (dir === "right" || dir === "down") vals.reverse();
      vals = vals.filter(Boolean);
      for (let k = 0; k < vals.length - 1; k += 1) {
        if (vals[k] === vals[k + 1]) { vals[k] *= 2; score += vals[k]; vals.splice(k + 1, 1); }
      }
      while (vals.length < 4) vals.push(0);
      if (dir === "right" || dir === "down") vals.reverse();
      if (dir === "left" || dir === "right") next[i] = vals;
      else vals.forEach((v, y) => { next[y][i] = v; });
    }
    const changed = JSON.stringify(next) !== JSON.stringify(grid);
    grid = next;
    if (changed) { spawn(); onScore(score); beep(440); }
    if (!grid.flat().includes(0)) { alive = false; onOver(score); }
    draw();
  }
  return {
    start() {
      view = fitCanvas(canvas);
      grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
      spawn(); spawn(); draw();
    },
    pause() {},
    resume() { draw(); },
    destroy() {},
    onSwipe(dir) { if (alive) slide(dir); }
  };
}
