import test from "node:test";
import assert from "node:assert/strict";
import { GAMES, nextFeedItem, rankFeed } from "../public/js/games/catalog.js";
import { mulberry32 } from "../public/js/games/rng.js";
import { recordPlay, recordSkip } from "../public/js/games/scores.js";

test("games catalog has at least 15 distinct original mechanics", () => {
  assert.ok(GAMES.length >= 15);
  assert.equal(new Set(GAMES.map((game) => game.id)).size, GAMES.length);
  assert.equal(new Set(GAMES.map((game) => game.mechanic)).size, GAMES.length);
});

test("seeded rng is deterministic", () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  assert.equal(a(), b());
  assert.equal(a(), b());
});

test("feed ranking prefers played games and avoids immediate repeats", () => {
  const rng = mulberry32(7);
  const ranked = rankFeed({ played: { "coil-run": 6 }, skipped: { "wing-tap": 4 }, recent: ["sky-dash"] }, rng);
  assert.equal(ranked[0].id, "coil-run");
  assert.ok(ranked.findIndex((game) => game.id === "wing-tap") > ranked.findIndex((game) => game.id === "coil-run"));
  const item = nextFeedItem({}, 0, mulberry32(3));
  assert.ok(item.seed > 0);
  assert.equal(item.level, 1);
});

test("local score stats keep high score, xp, and skip counts", () => {
  let stats = { high: {}, played: {}, skipped: {}, recent: [], xp: 0, streak: 0, lastDay: "" };
  stats = recordPlay(stats, "quick-sum", 12, "2026-12-29");
  stats = recordPlay(stats, "quick-sum", 8, "2026-12-29");
  stats = recordSkip(stats, "wing-tap");
  assert.equal(stats.high["quick-sum"], 12);
  assert.equal(stats.xp, 20);
  assert.equal(stats.streak, 1);
  assert.equal(stats.skipped["wing-tap"], 1);
});

test("every catalog game module exports a playable factory", async () => {
  for (const game of GAMES) {
    const mod = await import(`../public/js/games/${game.id}.js`);
    assert.equal(typeof mod.createGame, "function", game.id);
  }
});
