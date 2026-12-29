import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";

const API_ORIGIN = location.hostname.endsWith("github.io") ? "https://shadow-v2-kohl.vercel.app" : "";
const PREF_KEY = "shadow_listen_v79";

const player = {
  title: "",
  subtitle: "",
  kind: "tts",
  sentences: [],
  chapters: [],
  index: 0,
  playing: false,
  ended: false,
  starting: false,
  rate: 1,
  voice: "",
  sleepUntil: 0,
  audio: null,
  tracks: [],
  trackIndex: 0
};

function prefs() {
  return { rate: 1, voice: "", sleepMin: 0, ...loadJson(PREF_KEY, {}) };
}

function savePrefs(patch) {
  saveJson(PREF_KEY, { ...prefs(), ...patch });
}

function splitSentences(text) {
  return String(text || "").replace(/\s+/g, " ").split(/(?<=[.!?।])\s+/).map((row) => row.trim()).filter(Boolean);
}

function splitChapters(text) {
  const parts = String(text || "").split(/(?=\n\s*(?:CHAPTER|Chapter|BOOK|PART|अध्याय)\b)/);
  const chapters = parts.map((row) => row.trim()).filter(Boolean);
  return chapters.length ? chapters : [String(text || "").trim()].filter(Boolean);
}

function native() {
  return window.AndroidBridge || null;
}

function voices() {
  const list = [];
  try {
    const raw = native()?.listenVoices?.();
    if (raw) list.push(...JSON.parse(raw));
  } catch { /* ignore */ }
  if (window.speechSynthesis) {
    for (const voice of window.speechSynthesis.getVoices()) {
      list.push({ name: voice.name, lang: voice.lang, source: "web" });
    }
  }
  const seen = new Set();
  return list.filter((voice) => {
    const key = `${voice.name}|${voice.lang}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function preferredVoice(list) {
  const saved = prefs().voice;
  if (saved && list.some((voice) => voice.name === saved)) return saved;
  const hindi = list.find((voice) => /hi(-|_)?IN|hindi/i.test(`${voice.lang} ${voice.name}`));
  const indian = list.find((voice) => /en(-|_)?IN|india/i.test(`${voice.lang} ${voice.name}`));
  return (hindi || indian || list[0] || {}).name || "";
}

function renderVoiceOptions() {
  const select = $("#listenVoice");
  if (!select) return;
  const list = voices();
  const current = preferredVoice(list);
  player.voice = current;
  select.innerHTML = list.map((voice) => `<option value="${escapeHtml(voice.name)}" ${voice.name === current ? "selected" : ""}>${escapeHtml(voice.name)} · ${escapeHtml(voice.lang || "")}</option>`).join("")
    || `<option value="">System voice</option>`;
}

function highlight(index) {
  document.querySelectorAll(".listen-sentence").forEach((node) => node.classList.toggle("on", Number(node.dataset.i) === index));
  const active = document.querySelector(`.listen-sentence[data-i="${index}"]`);
  active?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function loaded() {
  return Boolean(player.title) && (player.sentences.length > 0 || player.tracks.length > 0);
}

function renderMini() {
  const mini = $("#listenMini");
  if (!mini) return;
  const active = loaded();
  mini.hidden = !active;
  if (!active) return;
  $("#listenMiniTitle").textContent = player.title;
  const state = player.playing ? "Playing" : player.starting ? "Starting" : player.ended ? "Finished" : "Paused";
  $("#listenMiniMeta").textContent = state;
  $("#btnListenMiniToggle").textContent = player.playing ? "Pause" : "Play";
}

function renderFull() {
  const title = $("#listenFullTitle");
  if (title) title.textContent = player.title || "Listen";
  const meta = $("#listenFullMeta");
  if (meta) meta.textContent = player.subtitle || "";
  const toggle = $("#btnListenToggle");
  if (toggle) toggle.textContent = player.playing ? "Pause" : "Play";
  const metaState = $("#listenMiniMeta");
  if (metaState && loaded()) metaState.textContent = player.playing ? "Playing" : player.starting ? "Starting" : player.ended ? "Finished" : "Paused";
  const rate = $("#listenRate");
  if (rate) rate.value = String(player.rate);
}

function stopSpeech() {
  try { native()?.listenStop?.(); } catch { /* ignore */ }
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  if (player.audio) {
    player.audio.pause();
  }
  player.playing = false;
  player.starting = false;
}

function clearNative() {
  try { native()?.listenStop?.(); } catch { /* ignore */ }
}

function speakCurrent() {
  if (player.kind === "audio") {
    playTrack(player.trackIndex);
    return;
  }
  const sentence = player.sentences[player.index];
  if (!sentence) {
    player.playing = false;
    renderMini();
    renderFull();
    return;
  }
  highlight(player.index);
  player.starting = true;
  player.playing = false;
  player.ended = false;
  renderMini();
  renderFull();
  const bridge = native();
  if (bridge?.listenSpeak) {
    bridge.listenSpeak(sentence, String(player.rate), player.voice || "");
    window.setTimeout(() => {
      if (player.starting && !player.playing) {
        player.starting = false;
        renderMini();
        renderFull();
      }
    }, 4000);
    return;
  }
  if (!window.speechSynthesis) {
    toast("This browser has no speech engine.");
    player.playing = false;
    return;
  }
  const utter = new SpeechSynthesisUtterance(sentence);
  utter.rate = player.rate;
  const match = window.speechSynthesis.getVoices().find((voice) => voice.name === player.voice);
  if (match) utter.voice = match;
  utter.onstart = () => {
    player.starting = false;
    player.playing = true;
    renderMini();
    renderFull();
  };
  utter.onend = () => nextSentence();
  utter.onerror = () => {
    player.starting = false;
    player.playing = false;
    renderMini();
    renderFull();
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

function nextSentence() {
  if (!player.playing) return;
  if (player.sleepUntil && Date.now() >= player.sleepUntil) {
    stopListen();
    toast("Sleep timer stopped Listen.");
    return;
  }
  player.index += 1;
  if (player.index >= player.sentences.length) {
    player.playing = false;
    player.ended = true;
    clearNative();
    renderMini();
    renderFull();
    return;
  }
  speakCurrent();
}

function playTrack(index) {
  const track = player.tracks[index];
  if (!track) return;
  if (!player.audio) player.audio = new Audio();
  player.audio.src = track.url;
  player.audio.playbackRate = player.rate;
  player.trackIndex = index;
  player.subtitle = track.title;
  player.audio.onended = () => {
    if (player.trackIndex + 1 < player.tracks.length) playTrack(player.trackIndex + 1);
    else {
      player.playing = false;
      renderMini();
      renderFull();
    }
  };
  player.audio.play().then(() => {
    player.playing = true;
    renderMini();
    renderFull();
  }).catch(() => toast("Could not play this LibriVox track."));
}

export function stopListen() {
  stopSpeech();
  clearNative();
  player.playing = false;
  player.starting = false;
  renderMini();
  renderFull();
}

export function dismissListen() {
  stopListen();
  if (player.audio) {
    player.audio.pause();
    player.audio.removeAttribute("src");
  }
  player.title = "";
  player.sentences = [];
  player.tracks = [];
  player.ended = false;
  $("#listenFull")?.setAttribute("hidden", "");
  renderMini();
}

export function openListenPlayer() {
  $("#listenFull")?.removeAttribute("hidden");
  renderVoiceOptions();
  renderFull();
}

export function startTtsListen({ title, subtitle, text }) {
  stopSpeech();
  player.kind = "tts";
  player.title = title;
  player.subtitle = subtitle;
  player.chapters = splitChapters(text);
  player.sentences = splitSentences(text);
  player.index = 0;
  player.rate = Number(prefs().rate || 1);
  player.tracks = [];
  const sleepMin = Number(prefs().sleepMin || 0);
  player.sleepUntil = sleepMin ? Date.now() + sleepMin * 60_000 : 0;
  const body = $("#bookReaderBody");
  if (body && body.dataset.listenReady !== "1") {
    body.innerHTML = player.sentences.map((sentence, i) => `<span class="listen-sentence" data-i="${i}">${escapeHtml(sentence)} </span>`).join("");
    body.dataset.listenReady = "1";
  }
  renderVoiceOptions();
  speakCurrent();
  renderMini();
  openListenPlayer();
}

export async function startLibriVox(book) {
  stopSpeech();
  const res = await fetch(`${API_ORIGIN}/api/books/audio?id=${encodeURIComponent(book.id)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.tracks?.length) throw new Error(data.error || "No live LibriVox recording.");
  player.kind = "audio";
  player.title = data.title;
  player.subtitle = data.license;
  player.tracks = data.tracks;
  player.trackIndex = 0;
  player.rate = Number(prefs().rate || 1);
  playTrack(0);
  renderMini();
  openListenPlayer();
}

export function keyIdeasText(book) {
  return [book.title, book.why, ...(book.ideas || [])].filter(Boolean).join(". ");
}

function skip(delta) {
  if (player.kind === "audio") {
    const next = Math.max(0, Math.min(player.tracks.length - 1, player.trackIndex + delta));
    playTrack(next);
    return;
  }
  player.index = Math.max(0, Math.min(player.sentences.length - 1, player.index + delta));
  if (player.playing) speakCurrent();
  else highlight(player.index);
}

function skipChapter(delta) {
  if (player.kind === "audio") {
    skip(delta);
    return;
  }
  const current = player.sentences[player.index] || "";
  let chapterIndex = player.chapters.findIndex((chapter) => chapter.includes(current.slice(0, 40)));
  if (chapterIndex < 0) chapterIndex = 0;
  const nextChapter = player.chapters[Math.max(0, Math.min(player.chapters.length - 1, chapterIndex + delta))] || "";
  const first = splitSentences(nextChapter)[0];
  const found = player.sentences.findIndex((sentence) => sentence === first);
  player.index = found >= 0 ? found : 0;
  if (player.playing) speakCurrent();
  else highlight(player.index);
}

export function initListen() {
  window.ShadowListen = {
    onNativeStart() {
      player.starting = false;
      player.playing = true;
      renderMini();
      renderFull();
    },
    onNativeEnd() { nextSentence(); },
    onNativeError() {
      player.starting = false;
      player.playing = false;
      renderMini();
      renderFull();
    },
    onNativeRange() { highlight(player.index); }
  };
  window.speechSynthesis?.addEventListener?.("voiceschanged", renderVoiceOptions);
  $("#btnListenMiniToggle")?.addEventListener("click", () => {
    if (player.playing) {
      stopSpeech();
      renderMini();
      renderFull();
    } else speakCurrent();
  });
  $("#btnListenMiniOpen")?.addEventListener("click", openListenPlayer);
  $("#btnListenClose")?.addEventListener("click", () => $("#listenFull")?.setAttribute("hidden", ""));
  $("#btnListenMiniClose")?.addEventListener("click", dismissListen);
  $("#btnListenStop")?.addEventListener("click", dismissListen);
  const mini = $("#listenMini");
  let swipeY = 0;
  mini?.addEventListener("touchstart", (event) => { swipeY = event.touches[0]?.clientY || 0; }, { passive: true });
  mini?.addEventListener("touchend", (event) => {
    const y = event.changedTouches[0]?.clientY || 0;
    if (y - swipeY > 48) dismissListen();
  });
  $("#btnListenToggle")?.addEventListener("click", () => {
    if (player.playing) {
      if (player.kind === "audio") player.audio?.pause();
      stopSpeech();
      renderMini();
      renderFull();
    } else if (player.kind === "audio") playTrack(player.trackIndex);
    else speakCurrent();
  });
  $("#btnListenPrev")?.addEventListener("click", () => skip(-1));
  $("#btnListenNext")?.addEventListener("click", () => skip(1));
  $("#btnListenPrevChapter")?.addEventListener("click", () => skipChapter(-1));
  $("#btnListenNextChapter")?.addEventListener("click", () => skipChapter(1));
  $("#listenRate")?.addEventListener("change", (event) => {
    player.rate = Number(event.target.value);
    savePrefs({ rate: player.rate });
    if (player.audio) player.audio.playbackRate = player.rate;
    try { native()?.listenSetRate?.(String(player.rate)); } catch { /* ignore */ }
    if (player.playing && player.kind === "tts") speakCurrent();
  });
  $("#listenVoice")?.addEventListener("change", (event) => {
    player.voice = event.target.value;
    savePrefs({ voice: player.voice });
    if (player.playing && player.kind === "tts") speakCurrent();
  });
  $("#listenSleep")?.addEventListener("change", (event) => {
    const minutes = Number(event.target.value || 0);
    savePrefs({ sleepMin: minutes });
    player.sleepUntil = minutes ? Date.now() + minutes * 60_000 : 0;
  });
  renderMini();
}
