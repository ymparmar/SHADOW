import { $, haptic, loadJson } from "../core.js";
import { GAMES, nextFeedItem } from "./catalog.js";
import { mulberry32 } from "./rng.js";
import { loadGameStats, recordPlay, recordSkip, saveGameStats } from "./scores.js";
import { pointerPos } from "./engine.js";

const LOADERS = Object.fromEntries(GAMES.map((game) => [game.id, () => import(`./${game.id}.js`)]));

let stats = loadGameStats();
let cursor = 0;
let cards = [];
let active = null;
let observer = null;

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

function beep(freq) {
  if (stats.muted) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.04;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.06);
  } catch { /* offline audio optional */ }
}

function renderHud() {
  const hud = $("#gamesHud");
  if (!hud) return;
  hud.textContent = `XP ${stats.xp || 0} · Streak ${stats.streak || 0}d · ${stats.muted ? "Muted" : "Sound on"}`;
}

function bindCard(card) {
  const canvas = card.querySelector("canvas");
  let start = null;
  const point = (event) => pointerPos(canvas, event);
  canvas.addEventListener("pointerdown", (event) => {
    start = point(event);
    card.game?.onPointer?.(start.x, start.y);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!start) return;
    const now = point(event);
    card.game?.onPointer?.(now.x, now.y);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!start) return;
    const end = point(event);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (Math.hypot(dx, dy) > 28) {
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
      card.game?.onSwipe?.(dir);
    }
    start = null;
  });
}

async function mount(card) {
  if (card.game || card.loading) return;
  card.loading = true;
  const mod = await LOADERS[card.item.id]();
  const canvas = card.querySelector("canvas");
  let score = 0;
  card.game = mod.createGame({
    canvas,
    rng: mulberry32(card.item.seed),
    level: card.item.level,
    reducedMotion: reducedMotion(),
    beep,
    onScore(value) {
      score = value;
      card.querySelector("[data-score]").textContent = `Score ${Math.floor(value)} · Best ${Math.floor(stats.high[card.item.id] || 0)}`;
    },
    onOver(value) {
      stats = recordPlay(stats, card.item.id, value);
      saveGameStats(stats);
      renderHud();
      haptic(24);
      card.querySelector("[data-score]").textContent = `Over · ${Math.floor(value)} · Best ${Math.floor(stats.high[card.item.id] || 0)}`;
    }
  });
  bindCard(card);
  card.loading = false;
  if (card === active) {
    card.game.start();
    card.started = true;
  }
}

function activate(card) {
  if (active && active !== card) {
    active.game?.pause();
    if (!active.played) {
      stats = recordSkip(stats, active.item.id);
      saveGameStats(stats);
    }
  }
  active = card;
  card.played = true;
  mount(card).then(() => {
    if (!card.game) return;
    if (!card.started) {
      card.game.start();
      card.started = true;
    } else {
      card.game.resume();
    }
  });
  const next = card.nextElementSibling;
  if (next) mount(next);
}

function addCard() {
  const item = nextFeedItem(stats, cursor, mulberry32(Date.now() % 100000 + cursor));
  cursor += 1;
  const feed = $("#gamesFeed");
  const card = document.createElement("article");
  card.className = "game-card";
  card.item = item;
  card.innerHTML = `
    <div class="game-card-head">
      <div><small>${item.mechanic}</small><strong>${item.name}</strong></div>
      <span data-score>Score 0 · Best ${Math.floor(stats.high[item.id] || 0)}</span>
    </div>
    <p class="muted">${item.hint}</p>
    <canvas aria-label="${item.name}"></canvas>
  `;
  feed.appendChild(card);
  cards.push(card);
  observer.observe(card);
}

export function initGames() {
  const feed = $("#gamesFeed");
  if (!feed) return;
  stats = loadGameStats();
  renderHud();
  $("#btnGamesMute")?.addEventListener("click", () => {
    stats.muted = !stats.muted;
    saveGameStats(stats);
    renderHud();
  });
  observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting && entry.intersectionRatio > 0.65)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible) activate(visible.target);
    if (feed.scrollTop + feed.clientHeight > feed.scrollHeight - feed.clientHeight * 1.2) addCard();
  }, { root: feed, threshold: [0.65] });
  for (let i = 0; i < 3; i += 1) addCard();
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail !== "games") active?.game?.pause();
    else active?.game?.resume();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) active?.game?.pause();
    else if ($("#tab-games")?.classList.contains("active")) active?.game?.resume();
  });
}
