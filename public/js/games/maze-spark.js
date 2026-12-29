import { fitCanvas , gamePalette } from "./engine.js";
import { randInt } from "./rng.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let grid = [], player = { x: 1, y: 1 }, goal = { x: 1, y: 1 }, size = 9, score = 0, alive = true;
  function build() {
    size = Math.min(13, 7 + level);
    if (size % 2 === 0) size += 1;
    grid = Array.from({ length: size }, () => Array(size).fill(1));
    function carve(x, y) {
      grid[y][x] = 0;
      const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]].sort(() => rng() - 0.5);
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && grid[ny][nx] === 1) {
          grid[y + dy / 2][x + dx / 2] = 0;
          carve(nx, ny);
        }
      }
    }
    carve(1, 1);
    player = { x: 1, y: 1 };
    goal = { x: size - 2, y: size - 2 };
    grid[goal.y][goal.x] = 0;
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    const cell = Math.floor(Math.min(width, height) / size);
    grid.forEach((row, y) => row.forEach((v, x) => {
      ctx.fillStyle = v ? gamePalette().cell : gamePalette().cell;
      ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
    }));
    ctx.fillStyle = "#f0c36a";
    ctx.fillRect(goal.x * cell + 3, goal.y * cell + 3, cell - 7, cell - 7);
    ctx.fillStyle = "#3cf0ff";
    ctx.fillRect(player.x * cell + 3, player.y * cell + 3, cell - 7, cell - 7);
  }
  return {
    start() { view = fitCanvas(canvas); build(); draw(); },
    pause() {},
    resume() { draw(); },
    destroy() {},
    onSwipe(dir) {
      if (!alive) return;
      const step = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
      if (!step) return;
      const nx = player.x + step[0], ny = player.y + step[1];
      if (grid[ny]?.[nx] === 0) { player = { x: nx, y: ny }; beep(320); }
      if (player.x === goal.x && player.y === goal.y) {
        score += 1; onScore(score); beep(560);
        if (score >= 3) { alive = false; onOver(score); }
        else build();
      }
      draw();
    }
  };
}
