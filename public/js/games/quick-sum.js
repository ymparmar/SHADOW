import { fitCanvas , gamePalette } from "./engine.js";
import { randInt, shuffle } from "./rng.js";

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let a = 0, b = 0, answer = 0, choices = [], score = 0, alive = true, left = 8;
  function next() {
    a = randInt(rng, 2, 6 + level);
    b = randInt(rng, 2, 6 + level);
    answer = a + b;
    choices = shuffle(rng, [answer, answer + 1, answer - 1, answer + 2]);
    left = Math.max(3, 8 - level * 0.2);
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = gamePalette().text;
    ctx.font = "700 28px sans-serif";
    ctx.fillText(`${a} + ${b}`, width / 2 - 36, 70);
    choices.forEach((choice, i) => {
      const x = 24 + (i % 2) * (width / 2 - 16);
      const y = 120 + Math.floor(i / 2) * 70;
      ctx.fillStyle = gamePalette().cell;
      ctx.fillRect(x, y, width / 2 - 40, 54);
      ctx.fillStyle = "#3cf0ff";
      ctx.fillText(String(choice), x + 24, y + 36);
    });
  }
  let timer = 0;
  return {
    start() { view = fitCanvas(canvas); next(); draw(); timer = setInterval(() => { left -= 0.25; if (left <= 0 && alive) { alive = false; onOver(score); } }, 250); },
    pause() { clearInterval(timer); },
    resume() { if (alive) timer = setInterval(() => { left -= 0.25; if (left <= 0 && alive) { alive = false; onOver(score); } }, 250); },
    destroy() { clearInterval(timer); },
    onPointer(px, py) {
      if (!alive) return;
      const width = view.width;
      choices.forEach((choice, i) => {
        const x = 24 + (i % 2) * (width / 2 - 16);
        const y = 120 + Math.floor(i / 2) * 70;
        if (px >= x && px <= x + width / 2 - 40 && py >= y && py <= y + 54) {
          if (choice === answer) { score += 1; onScore(score); beep(520); next(); draw(); }
          else { alive = false; onOver(score); beep(150); }
        }
      });
    }
  };
}
