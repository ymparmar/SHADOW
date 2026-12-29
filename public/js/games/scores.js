import { loadJson, saveJson } from "../core.js";

const KEY = "shadow_games_v78";

export function loadGameStats() {
  return {
    high: {},
    played: {},
    skipped: {},
    recent: [],
    xp: 0,
    streak: 0,
    lastDay: "",
    muted: false,
    ...loadJson(KEY, {})
  };
}

export function saveGameStats(stats) {
  saveJson(KEY, stats);
  return stats;
}

export function istDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

export function recordPlay(stats, gameId, score, day = istDay()) {
  const next = { ...stats, high: { ...stats.high }, played: { ...stats.played }, recent: [...(stats.recent || [])] };
  next.played[gameId] = (next.played[gameId] || 0) + 1;
  const safeScore = Math.max(0, Math.floor(Number(score) || 0));
  next.high[gameId] = Math.max(Math.floor(Number(next.high[gameId] || 0)), safeScore);
  next.xp = Number(next.xp || 0) + Math.max(1, safeScore);
  next.recent = [...next.recent.filter((id) => id !== gameId), gameId].slice(-8);
  if (next.lastDay !== day) {
    const yesterday = istDay(new Date(Date.parse(`${day}T00:00:00+05:30`) - 86400000));
    next.streak = next.lastDay === yesterday ? Number(next.streak || 0) + 1 : 1;
    next.lastDay = day;
  }
  return next;
}

export function recordSkip(stats, gameId) {
  const next = { ...stats, skipped: { ...stats.skipped } };
  next.skipped[gameId] = (next.skipped[gameId] || 0) + 1;
  return next;
}
