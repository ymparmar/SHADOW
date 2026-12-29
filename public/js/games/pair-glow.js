import { fitCanvas , gamePalette } from "./engine.js";
import { shuffle } from "./rng.js";

const GLYPHS = ["▲", "●", "■", "◆", "★", "✚"];

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let cards = [], open = [], score = 0, lock = false, alive = true;
  function deal() {
    const count = Math.min(6, 3 + Math.floor(level / 2));
    const glyphs = shuffle(rng, GLYPHS).slice(0, count);
    cards = shuffle(rng, [...glyphs, ...glyphs]).map((glyph) => ({ glyph, up: false, done: false }));
    open = [];
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    const cols = 4;
    const cell = Math.min(64, (width - 24) / cols);
    cards.forEach((card, i) => {
      const x = 12 + (i % cols) * cell;
      const y = 24 + Math.floor(i / cols) * cell;
      ctx.fillStyle = card.done ? gamePalette().cell : gamePalette().cell;
      ctx.fillRect(x, y, cell - 8, cell - 8);
      if (card.up || card.done) {
        ctx.fillStyle = "#3cf0ff";
        ctx.font = "22px sans-serif";
        ctx.fillText(card.glyph, x + 14, y + 32);
      }
    });
  }
  return {
    start() { view = fitCanvas(canvas); deal(); draw(); },
    pause() {},
    resume() { draw(); },
    destroy() {},
    onPointer(px, py) {
      if (!alive || lock) return;
      const cols = 4;
      const cell = Math.min(64, (view.width - 24) / cols);
      const i = Math.floor((py - 24) / cell) * cols + Math.floor((px - 12) / cell);
      const card = cards[i];
      if (!card || card.up || card.done) return;
      card.up = true;
      open.push(card);
      draw();
      if (open.length < 2) return;
      lock = true;
      const [a, b] = open;
      setTimeout(() => {
        if (a.glyph === b.glyph) { a.done = b.done = true; score += 1; onScore(score); beep(520); }
        else { a.up = b.up = false; beep(220); }
        open = [];
        lock = false;
        if (cards.every((c) => c.done)) { alive = false; onOver(score); }
        draw();
      }, 420);
    }
  };
}
