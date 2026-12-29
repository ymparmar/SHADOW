import { fitCanvas , gamePalette } from "./engine.js";
import { pick, shuffle } from "./rng.js";

const WORDS = [
  { en: "PLANET", hi: "ग्रह" },
  { en: "RIVER", hi: "नदी" },
  { en: "MARKET", hi: "बाज़ार" },
  { en: "FRIEND", hi: "दोस्त" },
  { en: "LIGHT", hi: "रोशनी" },
  { en: "TRAIN", hi: "रेल" }
];

export function createGame({ canvas, rng, level, onScore, onOver, beep }) {
  let view = fitCanvas(canvas);
  let word = WORDS[0], letters = [], built = "", score = 0, alive = true, hindi = false;
  function next() {
    word = pick(rng, WORDS);
    hindi = level % 2 === 0;
    const source = hindi ? word.hi : word.en;
    letters = shuffle(rng, [...source]);
    built = "";
  }
  function draw() {
    const { ctx, width, height } = view;
    ctx.fillStyle = gamePalette().bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#a7b4d4";
    ctx.font = "14px sans-serif";
    ctx.fillText(hindi ? "Hindi word" : "English word", 20, 28);
    ctx.fillStyle = gamePalette().text;
    ctx.font = "700 26px sans-serif";
    ctx.fillText(built || "…", 20, 64);
    letters.forEach((ch, i) => {
      const x = 20 + (i % 6) * 44;
      const y = 110 + Math.floor(i / 6) * 52;
      ctx.fillStyle = gamePalette().cell;
      ctx.fillRect(x, y, 38, 40);
      ctx.fillStyle = "#3cf0ff";
      ctx.fillText(ch, x + 8, y + 28);
    });
  }
  return {
    start() { view = fitCanvas(canvas); next(); draw(); },
    pause() {},
    resume() { draw(); },
    destroy() {},
    onPointer(px, py) {
      if (!alive) return;
      letters.forEach((ch, i) => {
        const x = 20 + (i % 6) * 44;
        const y = 110 + Math.floor(i / 6) * 52;
        if (px >= x && px <= x + 38 && py >= y && py <= y + 40) {
          built += ch;
          letters.splice(i, 1);
          beep(400);
          const target = hindi ? word.hi : word.en;
          if (built === target) { score += 1; onScore(score); next(); }
          else if (built.length >= target.length) { alive = false; onOver(score); beep(150); }
          draw();
        }
      });
    }
  };
}
