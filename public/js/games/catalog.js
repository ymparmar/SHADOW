export const GAMES = [
  { id: "sky-dash", name: "Sky Dash", mechanic: "endless runner", hint: "Tap to jump the gaps" },
  { id: "stack-spire", name: "Stack Spire", mechanic: "stack tower", hint: "Tap to drop the slab" },
  { id: "hue-gate", name: "Hue Gate", mechanic: "color switch", hint: "Tap to hop through your color" },
  { id: "twin-merge", name: "Twin Merge", mechanic: "merge tiles", hint: "Swipe to merge matching tiles" },
  { id: "coil-run", name: "Coil Run", mechanic: "snake", hint: "Swipe to turn the coil" },
  { id: "wing-tap", name: "Wing Tap", mechanic: "tap flyer", hint: "Tap to stay between the pillars" },
  { id: "snap-clock", name: "Snap Clock", mechanic: "reaction", hint: "Tap the moment the ring turns green" },
  { id: "pair-glow", name: "Pair Glow", mechanic: "memory match", hint: "Flip two matching glyphs" },
  { id: "quick-sum", name: "Quick Sum", mechanic: "quick math", hint: "Tap the right total" },
  { id: "word-twist", name: "Word Twist", mechanic: "word scramble", hint: "Tap letters to rebuild the word" },
  { id: "target-pop", name: "Target Pop", mechanic: "aim tap", hint: "Tap targets before they fade" },
  { id: "brick-bounce", name: "Brick Bounce", mechanic: "brick breaker", hint: "Drag the paddle" },
  { id: "beat-lane", name: "Beat Lane", mechanic: "rhythm tap", hint: "Tap the lane when the beat lands" },
  { id: "slice-arc", name: "Slice Arc", mechanic: "slicing", hint: "Swipe through the flying shapes" },
  { id: "maze-spark", name: "Maze Spark", mechanic: "maze", hint: "Swipe to reach the spark" },
  { id: "number-slide", name: "Number Slide", mechanic: "number puzzle", hint: "Tap a tile beside the gap" }
];

export function gameById(id) {
  return GAMES.find((game) => game.id === id) || null;
}

export function rankFeed(stats = {}, rng = Math.random) {
  const played = stats.played || {};
  const skipped = stats.skipped || {};
  const recent = stats.recent || [];
  return [...GAMES]
    .map((game) => {
      const play = Number(played[game.id] || 0);
      const skip = Number(skipped[game.id] || 0);
      const recency = recent.lastIndexOf(game.id);
      const recentPenalty = recency >= 0 ? (recent.length - recency) * 0.35 : 0;
      const score = 1 + play * 0.45 - skip * 0.55 - recentPenalty + rng() * 0.8;
      return { ...game, score };
    })
    .sort((a, b) => b.score - a.score);
}

export function nextFeedItem(stats, cursor, rng = Math.random) {
  const ranked = rankFeed(stats, rng);
  const game = ranked[cursor % ranked.length];
  const level = 1 + Math.floor(cursor / ranked.length);
  const seed = (cursor + 1) * 9973 + level * 131;
  return { ...game, level, seed, cursor };
}
