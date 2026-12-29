import { createLoop, fitCanvas , gamePalette } from "./engine.js";
import { randInt } from "./rng.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  const cell = 16;
  let cols = 12, rows = 16;
  let snake = [], dir = { x: 1, y: 0 }, food = { x: 4, y: 4 }, acc = 0, score = 0, alive = true;
  const loop = createLoop((dt) => {
    if (!alive) return;
    acc += dt;
    const step = Math.max(0.08, 0.18 - level * 0.008);
    if (acc < step) { draw(); return; }
    acc = 0;
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (head.x < 0 || head.y < 0 || head.x >= cols || head.y >= rows || snake.some((p) => p.x === head.x && p.y === head.y)) {
      alive = false; onOver(score); beep(150); return;
    }
    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      score += 1; onScore(score); beep(520);
      food = { x: randInt(rng, 0, cols - 1), y: randInt(rng, 0, rows - 1) };
    } else snake.pop();
    draw();
  });
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#f0c36a";
    ctx.fillRect(food.x * cell + 8, food.y * cell + 8, cell - 2, cell - 2);
    snake.forEach((p, i) => {
      ctx.fillStyle = i ? "#3cf0ff" : "#b56bff";
      ctx.fillRect(p.x * cell + 8, p.y * cell + 8, cell - 2, cell - 2);
    });
  }
  return {
    start() {
      view = fitCanvas(canvas);
      cols = Math.floor((view.width - 16) / cell);
      rows = Math.floor((view.height - 16) / cell);
      snake = [{ x: 3, y: 3 }, { x: 2, y: 3 }];
      dir = { x: 1, y: 0 };
      food = { x: 6, y: 5 };
      loop.start();
    },
    pause() { loop.stop(); },
    resume() { if (alive) loop.start(); },
    destroy() { loop.stop(); },
    onSwipe(d) {
      const map = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };
      const next = map[d];
      if (next && !(next.x === -dir.x && next.y === -dir.y)) dir = next;
    }
  };
}
