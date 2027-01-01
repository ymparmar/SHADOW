import { renderMarkdown, escapeHtml } from "./markdown.js";
import { AmbientSoundscape } from "./audio.js";
import { VoiceController } from "./voice.js";
import { VirtualRoom } from "./room.js";
import { apiUrl, isStaticHost } from "./core.js";
import { getAiConfig, hasLiveAi, saveAiConfig, streamLiveReply } from "./ai-client.js";
import {
  appendLocalMessage,
  clearLocalMemories,
  clearLocalThreads,
  createLocalMemory,
  createLocalThread,
  deleteLocalMemory,
  deleteLocalThread,
  getLocalThread,
  listLocalMemories,
  listLocalThreads,
  renameLocalThread,
  updateLocalMemory
} from "./local-store.js";
import { initSuperApp } from "./superapp.js";

const $ = (sel) => document.querySelector(sel);

const PERSONA_META = {
  calm: {
    name: "Calm Companion",
    hud: "SHADOW · CALM COMPANION",
    bubble: "The room is quiet and I'm here. What's on your mind?",
    prompts: [
      { label: "Plan today's priorities", prompt: "Help me calmly plan my top 3 priorities for today." },
      { label: "What works without a key", prompt: "What can SHADOW do without an AI key, and where do I add a free key for full chat?" },
      { label: "Unpack a thought", prompt: "I have a lot on my mind and want to think through it clearly." },
      { label: "Check active memory", prompt: "What do you currently have in my active memory and daily goals?" }
    ]
  },
  deep_work: {
    name: "Deep Work Coach",
    hud: "SHADOW · DEEP WORK COACH",
    bubble: "Locked in. Pick one deliverable and let's start a focus sprint.",
    prompts: [
      { label: "Start a 25m sprint", prompt: "Help me scope one concrete deliverable I can finish in a 25-minute deep work block." },
      { label: "Cut distractions", prompt: "I'm feeling scattered—help me strip my task list down to the single most important task." },
      { label: "Break down a build", prompt: "Break my current project milestone into 3 crisp, finishable steps." },
      { label: "Review my focus goals", prompt: "Look at my active daily priorities and tell me which one to tackle first." }
    ]
  },
  creative: {
    name: "Creative Partner",
    hud: "SHADOW · CREATIVE PARTNER",
    bubble: "Studio lights are on. Let's explore an unexpected angle.",
    prompts: [
      { label: "3 contrarian angles", prompt: "Give me 3 unexpected, contrarian angles for a new product or content idea." },
      { label: "Name & positioning", prompt: "Help me brainstorm sharp names and a one-sentence hook for my project." },
      { label: "Remix an idea", prompt: "I have an idea that feels too ordinary—help me push it 2x bolder." },
      { label: "Creative warm-up", prompt: "Ask me one provocative 'what if' question to spark momentum." }
    ]
  },
  strategist: {
    name: "Daily Strategist",
    hud: "SHADOW · DAILY STRATEGIST",
    bubble: "Ready to map leverage, trade-offs, and your highest-ROI move.",
    prompts: [
      { label: "Highest-ROI 20%", prompt: "Help me identify the single highest-leverage 20% action for today." },
      { label: "Evaluate a decision", prompt: "Walk me through a structured trade-off analysis for a key decision I'm facing." },
      { label: "Spot the bottleneck", prompt: "Help me diagnose the real bottleneck slowing down my current goal." },
      { label: "48-hour action plan", prompt: "Design a lean 48-hour execution plan with clear measurable outcomes." }
    ]
  }
};

const STORAGE_KEYS = {
  theme: "shadow_theme",
  persona: "shadow_persona_v3",
  goals: "shadow_daily_goals_v3",
  goalsInject: "shadow_goals_inject_v3",
  byokKey: "shadow_byok_openai_key",
  byokModel: "shadow_byok_openai_model"
};

const state = {
  threads: [],
  activeThread: null,
  memories: [],
  streaming: false,
  abortController: null,
  searchQuery: "",
  persona: localStorage.getItem(STORAGE_KEYS.persona) || "calm",
  goals: [],
  injectGoals: localStorage.getItem(STORAGE_KEYS.goalsInject) !== "false",
  byokKey: getAiConfig().key,
  byokModel: getAiConfig().model,
  timer: {
    durationSec: 25 * 60,
    remainingSec: 25 * 60,
    running: false,
    intervalId: null
  }
};

if (!PERSONA_META[state.persona]) state.persona = "calm";
state.offline = isStaticHost();

/* ---------- Services ---------- */

const sound = new AmbientSoundscape();

const room = new VirtualRoom({
  stageEl: $("#roomStage"),
  canvasEl: $("#roomCanvas"),
  stateNameEl: $("#roomStateName"),
  stateDetailEl: $("#roomStateDetail"),
  bubbleEl: $("#roomBubble"),
  eyesGroupEl: $("#eyesGroup")
});

const voice = new VoiceController({
  onTranscript(text, isFinal) {
    const input = $("#chatInput");
    input.value = text;
    autoResizeTextarea(input);
    if (isFinal && text) {
      room.showBubble(`Heard: "${text}"`, 3200);
    }
  },
  onListeningChange(listening) {
    $("#btnMic").classList.toggle("recording", listening);
    if (!state.timer.running) {
      room.setState(listening ? "listening" : "idle");
    }
    if (listening) room.showBubble("Listening… speak whenever you're ready.", 4000);
  },
  onSpeakingChange(speaking) {
    if (!state.streaming && !state.timer.running) {
      room.setState(speaking ? "speaking" : "idle");
    }
  },
  onStatus(msg) {
    showToast(msg);
  }
});

/* ---------- Helpers ---------- */

let toastTimer = null;
function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3200);
}

function autoResizeTextarea(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 140) + "px";
}

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatTimerClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playFocusChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  } catch {
    // Audio chime optional
  }
}

function getByokHeaders() {
  const headers = {};
  if (state.byokKey.trim()) {
    headers["X-OpenAI-Key"] = state.byokKey.trim();
    headers["X-OpenAI-Model"] = state.byokModel || "gpt-4o-mini";
  }
  return headers;
}

async function api(url, options = {}) {
  if (state.offline) {
    return localApi(url, options);
  }
  const res = await fetch(apiUrl(url), {
    headers: {
      "Content-Type": "application/json",
      ...getByokHeaders(),
      ...(options.headers || {})
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function localApi(url, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  if (url === "/api/status") {
    return {
      aiConnected: hasLiveAi(),
      mode: hasLiveAi() ? "BYOK_CONNECTED" : "NEEDS_KEY",
      model: hasLiveAi() ? getAiConfig().model : "",
      note: "Add a free Gemini, Groq, or OpenRouter key in Profile → AI Engine."
    };
  }
  if (url === "/api/threads" && method === "GET") return { threads: listLocalThreads() };
  if (url === "/api/threads" && method === "POST") return { thread: createLocalThread(body.title) };
  if (url === "/api/threads" && method === "DELETE") return { thread: clearLocalThreads() };
  const threadMatch = url.match(/^\/api\/threads\/([^/]+)$/);
  if (threadMatch && method === "GET") {
    const thread = getLocalThread(threadMatch[1]);
    if (!thread) throw new Error("Thread not found.");
    return { thread };
  }
  if (threadMatch && method === "PATCH") return { thread: renameLocalThread(threadMatch[1], body.title) };
  if (threadMatch && method === "DELETE") {
    deleteLocalThread(threadMatch[1]);
    return { deleted: true };
  }
  if (url === "/api/memory" && method === "GET") return { memories: listLocalMemories() };
  if (url === "/api/memory" && method === "POST") return { memory: createLocalMemory(body) };
  if (url === "/api/memory" && method === "DELETE") {
    clearLocalMemories();
    return { cleared: true };
  }
  const memMatch = url.match(/^\/api\/memory\/([^/]+)$/);
  if (memMatch && method === "PATCH") return { memory: updateLocalMemory(memMatch[1], body) };
  if (memMatch && method === "DELETE") {
    deleteLocalMemory(memMatch[1]);
    return { deleted: true };
  }
  if (url === "/api/waitlist") {
    return { message: "Waitlist needs the SHADOW backend. Your interest is noted on this device." };
  }
  throw new Error("This action needs the SHADOW backend.");
}

/* ---------- Companion Modes / Personas ---------- */

function applyPersona(personaId, announce = false) {
  const id = PERSONA_META[personaId] ? personaId : "calm";
  state.persona = id;
  localStorage.setItem(STORAGE_KEYS.persona, id);
  const meta = PERSONA_META[id];

  room.setPersona(id);
  const hudTitle = $("#hudPersonaTitle");
  if (hudTitle) hudTitle.textContent = meta.hud;

  document.querySelectorAll(".persona-pill").forEach((btn) => {
    const active = btn.dataset.persona === id;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  renderStarterPrompts();
  if (announce) {
    room.showBubble(meta.bubble, 4500);
    showToast(`Mode switched to ${meta.name}.`);
  }
}

function renderStarterPrompts() {
  const container = $("#starterPrompts");
  const meta = PERSONA_META[state.persona] || PERSONA_META.calm;
  container.innerHTML = meta.prompts
    .map((p) => `<button class="prompt-chip" data-prompt="${escapeHtml(p.prompt)}">${escapeHtml(p.label)}</button>`)
    .join("");
}

/* ---------- Daily Focus & Pomodoro ---------- */

function loadGoalsFromStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.goals) || "[]");
    if (Array.isArray(raw)) {
      state.goals = raw.slice(0, 3).map((g) => ({
        id: String(g.id || crypto.randomUUID()),
        text: String(g.text || "").slice(0, 160),
        done: Boolean(g.done)
      })).filter((g) => g.text);
    }
  } catch {
    state.goals = [];
  }
  $("#goalsInjectToggle").checked = state.injectGoals;
  renderGoals();
}

function saveGoals() {
  localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(state.goals));
  renderGoals();
}

function renderGoals() {
  const list = $("#goalList");
  const total = state.goals.length;
  const doneCount = state.goals.filter((g) => g.done).length;

  $("#goalsProgressText").textContent = `${doneCount} / ${total || 3} done`;
  $("#goalsProgressFill").style.width = total > 0 ? `${Math.round((doneCount / total) * 100)}%` : "0%";
  $("#focusCountBadge").textContent = `${doneCount}/${total || 3}`;
  $("#goalInput").disabled = total >= 3;
  $("#btnAddGoal").disabled = total >= 3;
  $("#goalInput").placeholder = total >= 3 ? "All 3 priorities set for today" : "Add a priority (max 3)…";

  if (total === 0) {
    list.innerHTML = '<div class="memory-empty">Add up to 3 priorities to stay focused today.</div>';
    return;
  }

  list.innerHTML = state.goals
    .map(
      (g) => `
      <div class="goal-item ${g.done ? "done" : ""}">
        <input type="checkbox" class="goal-check" data-id="${g.id}" ${g.done ? "checked" : ""} aria-label="Complete priority">
        <span class="goal-text">${escapeHtml(g.text)}</span>
        <button type="button" class="icon-btn subtle goal-del" data-id="${g.id}" aria-label="Remove priority">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `
    )
    .join("");
}

function updateTimerUi() {
  const clock = formatTimerClock(state.timer.remainingSec);
  $("#timerDisplay").textContent = clock;
  $("#btnTimerToggle").textContent = state.timer.running ? "Pause Focus" : "Start Focus";
  $("#timerStatusPill").textContent = state.timer.running ? "Focusing" : "Ready";
  $("#timerStatusPill").classList.toggle("running", state.timer.running);
  $("#btnFocusDrawer").classList.toggle("timer-running", state.timer.running);
  $("#focusBtnLabel").textContent = state.timer.running ? clock : "Focus";

  if (state.timer.running && !state.streaming) {
    const activeGoal = state.goals.find((g) => !g.done);
    const detail = activeGoal
      ? `Deep focus block on: "${activeGoal.text}"`
      : "Holding quiet focus space while your Pomodoro timer runs.";
    room.setState("reading", `Focus · ${clock}`, detail);
  }
}

function setTimerMinutes(mins) {
  const clamped = Math.max(1, Math.min(120, Math.round(Number(mins) || 25)));
  stopTimer(false);
  state.timer.durationSec = clamped * 60;
  state.timer.remainingSec = clamped * 60;
  document.querySelectorAll(".preset-chip").forEach((c) => {
    c.classList.toggle("active", Number(c.dataset.mins) === clamped);
  });
  updateTimerUi();
}

function startTimer() {
  if (state.timer.running) return;
  if (state.timer.remainingSec <= 0) {
    state.timer.remainingSec = state.timer.durationSec;
  }
  state.timer.running = true;
  updateTimerUi();
  room.showBubble("Focus timer started. I'll stay in Focus mode with you.", 4500);

  state.timer.intervalId = setInterval(() => {
    state.timer.remainingSec -= 1;
    if (state.timer.remainingSec <= 0) {
      state.timer.remainingSec = 0;
      stopTimer(true);
      playFocusChime();
      room.setState("idle");
      room.showBubble("Focus block complete! Take a 5-minute breather.", 7000);
      showToast("Pomodoro focus block complete!");
      return;
    }
    updateTimerUi();
  }, 1000);
}

function stopTimer(resetRoom = true) {
  if (state.timer.intervalId) {
    clearInterval(state.timer.intervalId);
    state.timer.intervalId = null;
  }
  const wasRunning = state.timer.running;
  state.timer.running = false;
  updateTimerUi();
  if (resetRoom && wasRunning && !state.streaming) {
    room.setState("idle");
  }
}

/* ---------- Status ---------- */

async function loadStatus() {
  try {
    const data = await api("/api/status");
    const live = hasLiveAi() || Boolean(data.aiConnected);
    $("#statusDot").classList.toggle("online", live);
    if (hasLiveAi()) {
      $("#statusLabel").textContent = `Live · ${getAiConfig().provider}`;
    } else if (data.mode === "BYOK_CONNECTED") {
      $("#statusLabel").textContent = `BYOK Live · ${data.model}`;
    } else if (data.aiConnected) {
      $("#statusLabel").textContent = `AI Connected · ${data.model}`;
    } else {
      $("#statusLabel").textContent = "Add free AI key";
    }
    const banner = $("#aiNeededBanner");
    if (banner) banner.hidden = live;
    $("#statusPill").title = data.note || "Click to configure your OpenAI API key";
  } catch {
    state.offline = true;
    $("#statusDot").classList.add("online");
    $("#statusLabel").textContent = hasLiveAi() ? `Live · ${getAiConfig().provider}` : "Add free AI key";
    $("#statusDot").classList.toggle("online", hasLiveAi());
    const banner = $("#aiNeededBanner");
    if (banner) banner.hidden = hasLiveAi();
  }
}

/* ---------- Drawers & Modals ---------- */

function closeAllOverlays() {
  $("#memoryDrawer").classList.remove("open");
  $("#memoryDrawer").setAttribute("aria-hidden", "true");
  $("#focusDrawer").classList.remove("open");
  $("#focusDrawer").setAttribute("aria-hidden", "true");
  $("#drawerBackdrop").hidden = true;
  $("#settingsModal").hidden = true;
  $("#proModal").hidden = true;
  $("#modalBackdrop").hidden = true;
  $("#threadsSidebar").classList.remove("open");
}

function openDrawer(drawerId) {
  closeAllOverlays();
  const el = $(drawerId);
  el.classList.add("open");
  el.setAttribute("aria-hidden", "false");
  $("#drawerBackdrop").hidden = false;
}

function openModal(modalId) {
  closeAllOverlays();
  if (modalId === "#settingsModal") {
    $("#byokKeyInput").value = state.byokKey;
    $("#byokKeyInput").type = "password";
    $("#btnToggleKeyVis").textContent = "Show";
    $("#byokModelSelect").value = state.byokModel;
  }
  $(modalId).hidden = false;
  $("#modalBackdrop").hidden = false;
}

/* ---------- Threads ---------- */

function applyThreadState(thread, threads = state.threads) {
  if (threads) state.threads = threads;
  state.activeThread = thread;
  if ($("#activeThreadTitle") && thread?.title) $("#activeThreadTitle").textContent = thread.title;
  renderThreadList();
  renderMessages();
}

async function loadThreads(selectId = null) {
  try {
    const data = await api("/api/threads");
    state.threads = data.threads || [];

    if (state.threads.length === 0) {
      const created = await api("/api/threads", { method: "POST", body: JSON.stringify({}) });
      state.threads = [created.thread];
      applyThreadState(created.thread, state.threads);
      return;
    }

    renderThreadList();

    const targetId = selectId || state.activeThread?.id || state.threads[0].id;
    const exists = state.threads.some((t) => t.id === targetId);
    const id = exists ? targetId : state.threads[0].id;
    if (data.thread?.id === id && Array.isArray(data.thread.messages)) {
      applyThreadState(data.thread, state.threads);
      return;
    }
    await openThread(id);
  } catch {
    state.offline = true;
    const data = localApi("/api/threads");
    state.threads = data.threads || [];
    if (state.threads.length === 0) {
      const created = localApi("/api/threads", { method: "POST", body: JSON.stringify({}) });
      state.threads = [created.thread];
    }
    const localId = state.threads[0].id;
    const local = localApi(`/api/threads/${localId}`);
    applyThreadState(local.thread, state.threads);
  }
}

function renderThreadList() {
  const list = $("#threadList");
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = q
    ? state.threads.filter(
        (t) => t.title.toLowerCase().includes(q) || (t.preview || "").toLowerCase().includes(q)
      )
    : state.threads;

  if (filtered.length === 0) {
    list.innerHTML = '<div class="memory-empty">No matching threads.</div>';
    return;
  }

  list.innerHTML = filtered
    .map((t) => {
      const active = state.activeThread?.id === t.id ? "active" : "";
      return `
        <div class="thread-item ${active}" data-id="${t.id}" role="listitem">
          <div class="thread-item-main">
            <div class="thread-title">${escapeHtml(t.title)}</div>
            <div class="thread-preview">${escapeHtml(t.preview || "Empty thread")}</div>
          </div>
          <button type="button" class="icon-btn subtle thread-del" data-del="${t.id}" title="Delete thread" aria-label="Delete thread">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
          </button>
        </div>
      `;
    })
    .join("");
}

async function openThread(id) {
  try {
    const data = await api(`/api/threads/${id}`);
    applyThreadState(data.thread);
  } catch {
    try {
      const list = await api("/api/threads");
      state.threads = list.threads || [];
      if (list.thread?.messages) {
        applyThreadState(list.thread, state.threads);
      } else if (state.threads[0]?.id) {
        const retry = await api(`/api/threads/${state.threads[0].id}`);
        applyThreadState(retry.thread, state.threads);
      } else {
        throw new Error("Thread not found.");
      }
    } catch {
      state.offline = true;
      const localList = localApi("/api/threads");
      let threads = localList.threads || [];
      if (!threads.length) {
        const created = localApi("/api/threads", { method: "POST", body: JSON.stringify({}) });
        threads = [created.thread];
      }
      const local = localApi(`/api/threads/${threads[0].id}`);
      applyThreadState(local.thread, threads);
    }
  }
  $("#threadsSidebar")?.classList.remove("open");
}

async function createNewThread() {
  const data = await api("/api/threads", { method: "POST", body: JSON.stringify({}) });
  await loadThreads(data.thread.id);
  $("#chatInput").focus();
  showToast("New thread created.");
}

async function renameActiveThread() {
  if (!state.activeThread) return;
  const next = window.prompt("Rename conversation thread:", state.activeThread.title);
  if (!next || !next.trim()) return;
  const data = await api(`/api/threads/${state.activeThread.id}`, {
    method: "PATCH",
    body: JSON.stringify({ title: next.trim() })
  });
  state.activeThread.title = data.thread.title;
  $("#activeThreadTitle").textContent = data.thread.title;
  await loadThreads(state.activeThread.id);
}

async function deleteThreadById(id) {
  if (!window.confirm("Delete this conversation thread?")) return;
  await api(`/api/threads/${id}`, { method: "DELETE" });
  const nextId = state.activeThread?.id === id ? null : state.activeThread?.id;
  await loadThreads(nextId);
  showToast("Thread deleted.");
}

/* ---------- Messages ---------- */

function createMessageHtml(role, content, createdAt, isStreaming = false) {
  const who = role === "user" ? "You" : "SHADOW";
  const body = isStreaming ? "" : renderMarkdown(content);
  return `
    <article class="msg ${role}">
      <div class="msg-meta">
        <span class="msg-author">${who}</span>
        <span class="msg-time">${formatTime(createdAt || new Date().toISOString())}</span>
      </div>
      <div class="msg-bubble ${isStreaming ? "streaming-cursor" : ""}">${body}</div>
    </article>
  `;
}

function renderMessages() {
  const container = $("#messagesList");
  const msgs = state.activeThread?.messages || [];
  container.innerHTML = msgs.map((m) => createMessageHtml(m.role, m.content, m.createdAt)).join("");
  container.scrollTop = container.scrollHeight;

  const showStarters = msgs.length <= 1;
  $("#starterPrompts").hidden = !showStarters;
}

/* ---------- Structured Memory ---------- */

async function loadMemories() {
  const data = await api("/api/memory");
  state.memories = data.memories || [];
  renderMemories();
}

function renderMemories() {
  const activeCount = state.memories.filter((m) => m.active).length;
  $("#memoryCountBadge").textContent = String(activeCount);
  $("#activeMemoryHint").textContent = `${activeCount} active ${activeCount === 1 ? "memory" : "memories"}`;

  const list = $("#memoryList");
  if (state.memories.length === 0) {
    list.innerHTML = '<div class="memory-empty">No memory items yet. Add preferences, goals, or project notes above.</div>';
    return;
  }

  list.innerHTML = state.memories
    .map(
      (m) => `
      <div class="memory-card ${m.active ? "" : "inactive"}">
        <div class="memory-card-top">
          <span class="cat-pill cat-${m.category}">${escapeHtml(m.category)}</span>
          <label class="switch-inline" title="Toggle active context">
            <input type="checkbox" class="mem-toggle" data-id="${m.id}" ${m.active ? "checked" : ""}>
            <span>${m.active ? "Active" : "Paused"}</span>
          </label>
        </div>
        <p class="memory-text">${escapeHtml(m.content)}</p>
        <div class="memory-card-actions">
          <button type="button" class="ghost-btn small mem-edit" data-id="${m.id}">Edit</button>
          <button type="button" class="ghost-btn small danger-text mem-del" data-id="${m.id}">Delete</button>
        </div>
      </div>
    `
    )
    .join("");
}

function resetMemoryForm() {
  $("#memoryEditId").value = "";
  $("#memoryCategory").value = "note";
  $("#memoryContent").value = "";
  $("#memoryActive").checked = true;
  $("#btnSaveMemory").textContent = "Add Memory";
  $("#btnCancelMemoryEdit").hidden = true;
}

/* ---------- Chat (SSE Streaming + /api/chat Fallback) ---------- */

function setStreamingUi(isStreaming) {
  state.streaming = isStreaming;
  $("#btnSend").disabled = isStreaming;
  $("#btnStop").hidden = !isStreaming;
}

function buildChatPayload(threadId, clean) {
  const payload = {
    threadId,
    message: clean,
    persona: state.persona
  };
  if (state.injectGoals && state.goals.length > 0) {
    payload.dailyGoals = state.goals.map(({ text, done }) => ({ text, done }));
  }
  return payload;
}

async function sendMessage(text) {
  const clean = text.trim();
  if (!clean || state.streaming || !state.activeThread) return;

  const threadId = state.activeThread.id;
  const container = $("#messagesList");
  $("#starterPrompts").hidden = true;

  const nowIso = new Date().toISOString();
  state.activeThread.messages.push({ role: "user", content: clean, createdAt: nowIso });
  container.insertAdjacentHTML("beforeend", createMessageHtml("user", clean, nowIso));

  container.insertAdjacentHTML("beforeend", createMessageHtml("assistant", "", nowIso, true));
  const assistantBubble = container.lastElementChild.querySelector(".msg-bubble");
  container.scrollTop = container.scrollHeight;

  setStreamingUi(true);
  room.setState("thinking");
  room.showBubble("Thinking…", 0);

  const controller = new AbortController();
  state.abortController = controller;

  let fullReply = "";
  let gotStreamDone = false;
  const payloadObj = buildChatPayload(threadId, clean);

  try {
    const { runCommand } = await import("./today.js");
    const command = await runCommand(clean, { fromChat: true });
    if (command?.handled) {
      assistantBubble.classList.remove("streaming-cursor");
      assistantBubble.innerHTML = renderMarkdown(command.reply || "Done.");
      state.activeThread.messages.push({ role: "assistant", content: command.reply || "Done.", createdAt: new Date().toISOString() });
      if (state.offline) {
        appendLocalMessage(threadId, "user", clean);
        appendLocalMessage(threadId, "assistant", command.reply || "Done.");
      }
      setStreamingUi(false);
      room.setState("idle");
      return;
    }

    if (!hasLiveAi()) {
      let serverLive = false;
      try {
        const status = await api("/api/status");
        serverLive = Boolean(status.aiConnected);
      } catch { /* static host */ }
      if (!serverLive) {
        const banner = $("#aiNeededBanner");
        if (banner) banner.hidden = false;
        assistantBubble.classList.remove("streaming-cursor");
        assistantBubble.innerHTML = "<p>Add a free Gemini, Groq, or OpenRouter key in <strong>Profile → AI Engine</strong>, then tap Test Connection.</p>";
        setStreamingUi(false);
        return;
      }
    }

    if (state.offline || hasLiveAi()) {
      if (state.offline) appendLocalMessage(threadId, "user", clean);
      const history = (state.activeThread.messages || []).map((m) => ({ role: m.role, content: m.content }));
      const live = await streamLiveReply({
        messages: history,
        persona: state.persona,
        memories: state.memories.filter((m) => m.active),
        goals: state.injectGoals ? state.goals : [],
        signal: controller.signal,
        onDelta: (delta) => {
          if (!fullReply) room.setState("speaking");
          fullReply += delta;
          assistantBubble.innerHTML = renderMarkdown(fullReply);
          container.scrollTop = container.scrollHeight;
        }
      });
      fullReply = live.reply || fullReply;
      assistantBubble.classList.remove("streaming-cursor");
      assistantBubble.innerHTML = renderMarkdown(fullReply);
      if (state.offline) appendLocalMessage(threadId, "assistant", fullReply);
      state.activeThread.messages.push({ role: "assistant", content: fullReply, createdAt: new Date().toISOString() });
      room.showBubble(fullReply, 6000);
      voice.speak(fullReply);
      const listData = await api("/api/threads");
      state.threads = listData.threads || [];
      renderThreadList();
      return;
    }

    const res = await fetch(apiUrl("/api/chat/stream"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getByokHeaders()
      },
      body: JSON.stringify(payloadObj),
      signal: controller.signal
    });

    if (!res.ok || !res.body) {
      throw new Error("SSE_UNAVAILABLE");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";

      for (const frame of frames) {
        const lines = frame.split("\n");
        let eventName = "message";
        let dataStr = "";
        for (const line of lines) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        const payload = JSON.parse(dataStr);

        if (eventName === "delta" && payload.text) {
          if (!fullReply) room.setState("speaking");
          fullReply += payload.text;
          assistantBubble.innerHTML = renderMarkdown(fullReply);
          container.scrollTop = container.scrollHeight;
        } else if (eventName === "done") {
          gotStreamDone = true;
          fullReply = payload.reply || fullReply;
          assistantBubble.classList.remove("streaming-cursor");
          assistantBubble.innerHTML = renderMarkdown(fullReply);
          if (payload.threadTitle) {
            state.activeThread.title = payload.threadTitle;
            $("#activeThreadTitle").textContent = payload.threadTitle;
          }
        } else if (eventName === "error") {
          throw new Error(payload.error || "Streaming error");
        }
      }
    }

    if (!gotStreamDone && fullReply) {
      assistantBubble.classList.remove("streaming-cursor");
      assistantBubble.innerHTML = renderMarkdown(fullReply);
    }

    state.activeThread.messages.push({ role: "assistant", content: fullReply, createdAt: new Date().toISOString() });
    room.showBubble(fullReply, 6000);
    voice.speak(fullReply);
    if (!voice.ttsEnabled) {
      if (state.timer.running) updateTimerUi();
      else room.setState("idle");
    }

    const listData = await api("/api/threads");
    state.threads = listData.threads || [];
    renderThreadList();
  } catch (err) {
    if (err.name === "AbortError") {
      assistantBubble.classList.remove("streaming-cursor");
      if (!fullReply) assistantBubble.innerHTML = "<p><em>Response stopped.</em></p>";
      room.setState(state.timer.running ? "reading" : "idle");
      room.showBubble("Paused.", 2500);
    } else if (err.message === "SSE_UNAVAILABLE") {
      try {
        const data = await api("/api/chat", {
          method: "POST",
          body: JSON.stringify(payloadObj)
        });
        fullReply = data.reply;
        assistantBubble.classList.remove("streaming-cursor");
        assistantBubble.innerHTML = renderMarkdown(fullReply);
        state.activeThread.messages.push({ role: "assistant", content: fullReply, createdAt: new Date().toISOString() });
        room.showBubble(fullReply, 6000);
        voice.speak(fullReply);
        if (!voice.ttsEnabled) {
          if (state.timer.running) updateTimerUi();
          else room.setState("idle");
        }
      } catch (fallbackErr) {
        assistantBubble.classList.remove("streaming-cursor");
        assistantBubble.innerHTML = `<p>${escapeHtml(fallbackErr.message)}</p>`;
        room.setState(state.timer.running ? "reading" : "idle");
      }
    } else {
      assistantBubble.classList.remove("streaming-cursor");
      assistantBubble.innerHTML = `<p>${escapeHtml(err.message || "Could not reach SHADOW.")}</p>`;
      room.setState(state.timer.running ? "reading" : "idle");
      room.showBubble("Connection interrupted.", 4000);
    }
  } finally {
    state.abortController = null;
    setStreamingUi(false);
    container.scrollTop = container.scrollHeight;
  }
}

/* ---------- Event Listeners ---------- */

function bindUi() {
  // Lighting theme
  const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || "midnight";
  $("#themeSelect").value = savedTheme;
  room.setTheme(savedTheme);
  $("#themeSelect").addEventListener("change", (e) => {
    const val = e.target.value;
    localStorage.setItem(STORAGE_KEYS.theme, val);
    room.setTheme(val);
  });

  // Companion Modes / Personas
  applyPersona(state.persona, false);
  $("#personaBar").addEventListener("click", (e) => {
    const btn = e.target.closest(".persona-pill");
    if (!btn) return;
    applyPersona(btn.dataset.persona, true);
  });

  // Ambient soundscape
  $("#btnSound").addEventListener("click", () => {
    const mode = sound.cycle();
    const labels = { off: "Sound: Off", rain: "Soft Rain", lofi: "Lo-Fi Hum" };
    $("#soundLabel").textContent = labels[mode];
    $("#btnSound").classList.toggle("active", mode !== "off");
    $("#soundVolume").hidden = mode === "off";
    room.setRain(mode === "rain");
    showToast(mode === "off" ? "Ambient soundscape muted." : `Playing ${labels[mode]}.`);
  });

  $("#soundVolume").addEventListener("input", (e) => {
    sound.setVolume(Number(e.target.value) / 100);
  });

  // Voice TTS toggle
  $("#btnTts").addEventListener("click", () => {
    const on = voice.toggleTts();
    $("#ttsLabel").textContent = on ? "Voice: On" : "Voice: Off";
    $("#btnTts").classList.toggle("active", on);
    $("#btnTts").setAttribute("aria-pressed", String(on));
  });

  // Voice Mic input
  $("#btnMic").addEventListener("click", () => voice.toggleListening());

  // Room manual state controls
  document.querySelectorAll(".state-chip").forEach((btn) => {
    btn.addEventListener("click", () => room.setState(btn.dataset.state));
  });

  // Mobile sidebar & view tabs
  $("#btnToggleThreads").addEventListener("click", () => {
    const sidebar = $("#threadsSidebar");
    const willOpen = !sidebar.classList.contains("open");
    closeAllOverlays();
    if (willOpen) {
      sidebar.classList.add("open");
      $("#drawerBackdrop").hidden = false;
    }
  });
  $("#btnCloseThreads")?.addEventListener("click", closeAllOverlays);

  // Keep lighting, soundscape, and spoken-reply controls reachable on phones.
  const roomToolHost = $("#mobileRoomToolsRow");
  const topbarRight = document.querySelector(".topbar-right");
  const focusBtn = $("#btnFocusDrawer");
  const movableRoomTools = [
    document.querySelector(".control-group"),
    document.querySelector(".sound-wrap"),
    $("#btnTts"),
  ].filter(Boolean);
  const mobileMq = window.matchMedia("(max-width: 768px)");
  function placeRoomTools() {
    if (!roomToolHost || !topbarRight || !focusBtn) return;
    if (mobileMq.matches) {
      movableRoomTools.forEach((el) => roomToolHost.appendChild(el));
    } else {
      movableRoomTools.forEach((el) => topbarRight.insertBefore(el, focusBtn));
    }
  }
  placeRoomTools();
  mobileMq.addEventListener("change", placeRoomTools);

  // Keep the shell matched to the visual viewport so the composer stays above the keyboard.
  function syncAppHeight() {
    const vv = window.visualViewport;
    const h = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty("--app-height", Math.round(h) + "px");
  }
  syncAppHeight();
  window.visualViewport?.addEventListener("resize", syncAppHeight);
  window.visualViewport?.addEventListener("scroll", syncAppHeight);
  window.addEventListener("resize", syncAppHeight);

  document.querySelectorAll(".mobile-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".mobile-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      const view = tab.dataset.view;
      $("#chatPanel").classList.toggle("active-mobile", view === "chat");
      $("#roomStage").classList.toggle("active-mobile", view === "room");
      if (view === "room") room.resizeCanvas();
    });
  });

  // Threads actions
  $("#btnNewThread").addEventListener("click", createNewThread);
  $("#btnRenameThread").addEventListener("click", renameActiveThread);
  $("#threadSearch").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderThreadList();
  });

  $("#threadList").addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del]");
    if (delBtn) {
      e.stopPropagation();
      deleteThreadById(delBtn.dataset.del);
      return;
    }
    const item = e.target.closest(".thread-item");
    if (item) openThread(item.dataset.id);
  });

  $("#btnClearThreads").addEventListener("click", async () => {
    if (!window.confirm("Clear ALL conversation threads? This cannot be undone.")) return;
    const data = await api("/api/threads", { method: "DELETE" });
    await loadThreads(data.thread.id);
    showToast("All threads cleared.");
  });

  $("#btnExportMd").addEventListener("click", () => {
    if (!state.activeThread) return;
    if (state.offline) {
      const blob = new Blob([state.activeThread.messages.map((m) => `**${m.role}**: ${m.content}`).join("\n\n")], { type: "text/markdown" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "shadow-thread.md";
      a.click();
      return;
    }
    window.location.href = apiUrl(`/api/threads/${state.activeThread.id}/export?format=md`);
  });

  $("#btnExportJson").addEventListener("click", () => {
    if (!state.activeThread) return;
    if (state.offline) {
      const blob = new Blob([JSON.stringify(state.activeThread, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "shadow-thread.json";
      a.click();
      return;
    }
    window.location.href = apiUrl(`/api/threads/${state.activeThread.id}/export?format=json`);
  });

  // Starter prompts
  $("#starterPrompts").addEventListener("click", (e) => {
    const chip = e.target.closest(".prompt-chip");
    if (!chip) return;
    sendMessage(chip.dataset.prompt);
  });

  // Copy code button delegation
  $("#messagesList").addEventListener("click", async (e) => {
    const btn = e.target.closest(".copy-code-btn");
    if (!btn) return;
    const code = btn.closest(".code-block")?.querySelector("pre code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = "Copied";
      setTimeout(() => (btn.textContent = "Copy"), 1600);
    } catch {
      showToast("Could not copy code.");
    }
  });

  // Chat composer
  const input = $("#chatInput");
  input.addEventListener("input", () => autoResizeTextarea(input));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("#chatForm").requestSubmit();
    }
  });

  $("#chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = input.value;
    if (!val.trim()) return;
    input.value = "";
    autoResizeTextarea(input);
    sendMessage(val);
  });

  $("#btnStop").addEventListener("click", () => {
    state.abortController?.abort();
    voice.stopSpeaking();
  });

  // Drawers & Modals triggers
  $("#btnMemoryDrawer").addEventListener("click", () => openDrawer("#memoryDrawer"));
  $("#btnCloseMemory").addEventListener("click", closeAllOverlays);
  $("#btnFocusDrawer").addEventListener("click", () => openDrawer("#focusDrawer"));
  $("#btnCloseFocus").addEventListener("click", closeAllOverlays);
  $("#drawerBackdrop").addEventListener("click", closeAllOverlays);

  $("#btnOpenAiFromChat")?.addEventListener("click", () => {
    document.querySelector('.nav-btn[data-tab="profile"]')?.click();
  });
  window.addEventListener("shadow:ai", () => loadStatus());
  $("#btnSettings").addEventListener("click", () => openModal("#settingsModal"));
  $("#statusPill").addEventListener("click", () => openModal("#settingsModal"));
  $("#btnCloseSettings").addEventListener("click", closeAllOverlays);

  $("#btnPro").addEventListener("click", () => openModal("#proModal"));
  $("#btnClosePro").addEventListener("click", closeAllOverlays);
  $("#modalBackdrop").addEventListener("click", closeAllOverlays);

  // Focus & Goals events
  loadGoalsFromStorage();
  updateTimerUi();

  $("#goalForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("#goalInput").value.trim();
    if (!text || state.goals.length >= 3) return;
    state.goals.push({ id: crypto.randomUUID(), text, done: false });
    $("#goalInput").value = "";
    saveGoals();
    showToast("Daily priority added.");
  });

  $("#goalList").addEventListener("change", (e) => {
    const chk = e.target.closest(".goal-check");
    if (!chk) return;
    const item = state.goals.find((g) => g.id === chk.dataset.id);
    if (item) {
      item.done = chk.checked;
      saveGoals();
    }
  });

  $("#goalList").addEventListener("click", (e) => {
    const del = e.target.closest(".goal-del");
    if (!del) return;
    state.goals = state.goals.filter((g) => g.id !== del.dataset.id);
    saveGoals();
  });

  $("#goalsInjectToggle").addEventListener("change", (e) => {
    state.injectGoals = e.target.checked;
    localStorage.setItem(STORAGE_KEYS.goalsInject, String(state.injectGoals));
    showToast(state.injectGoals ? "Daily priorities shared with SHADOW." : "Daily priorities kept private.");
  });

  $("#btnResetGoals").addEventListener("click", () => {
    if (state.goals.length === 0) return;
    state.goals = [];
    saveGoals();
    showToast("Daily priorities cleared.");
  });

  // Pomodoro Timer events
  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => setTimerMinutes(Number(chip.dataset.mins)));
  });

  $("#btnApplyCustomMins").addEventListener("click", () => {
    const mins = Number($("#customTimerMins").value);
    if (!mins || mins < 1 || mins > 120) {
      showToast("Enter custom minutes between 1 and 120.");
      return;
    }
    setTimerMinutes(mins);
    showToast(`Timer set to ${Math.round(mins)} minutes.`);
  });

  $("#btnTimerToggle").addEventListener("click", () => {
    if (state.timer.running) stopTimer(true);
    else startTimer();
  });

  $("#btnTimerReset").addEventListener("click", () => {
    stopTimer(true);
    state.timer.remainingSec = state.timer.durationSec;
    updateTimerUi();
  });

  // BYOK Settings form
  $("#btnToggleKeyVis").addEventListener("click", () => {
    const keyInput = $("#byokKeyInput");
    const showing = keyInput.type === "text";
    keyInput.type = showing ? "password" : "text";
    $("#btnToggleKeyVis").textContent = showing ? "Show" : "Hide";
  });

  $("#byokForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = $("#byokKeyInput").value.trim();
    const model = $("#byokModelSelect").value;
    const provider = model.startsWith("gpt-") ? "openai" : model.includes("/") ? (model.startsWith("openai/") || model.startsWith("qwen/") || model.startsWith("llama-") ? "groq" : "openrouter") : "gemini";
    saveAiConfig({ provider, key, model });
    state.byokKey = key;
    state.byokModel = model;
    closeAllOverlays();
    await loadStatus();
    showToast(key ? `AI key saved locally (${model}).` : "AI key cleared.");
  });

  $("#btnClearByok").addEventListener("click", async () => {
    state.byokKey = "";
    localStorage.removeItem(STORAGE_KEYS.byokKey);
    $("#byokKeyInput").value = "";
    closeAllOverlays();
    await loadStatus();
    showToast("API key cleared. Add a free key in Profile → AI Engine.");
  });

  // SHADOW Pro Waitlist form
  $("#waitlistForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const emailInput = $("#waitlistEmail");
    const feedback = $("#waitlistFeedback");
    const btn = $("#btnJoinWaitlist");
    const email = emailInput.value.trim();
    if (!email) return;

    btn.disabled = true;
    feedback.hidden = true;
    feedback.classList.remove("error");

    try {
      const data = await api("/api/waitlist", {
        method: "POST",
        body: JSON.stringify({ email, tier: "pro" })
      });
      feedback.textContent = data.message || "You're on the SHADOW Pro early-access list!";
      feedback.hidden = false;
      emailInput.value = "";
      showToast("Reserved your SHADOW Pro early-access spot!");
    } catch (err) {
      feedback.textContent = err.message || "Could not submit right now.";
      feedback.classList.add("error");
      feedback.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  // Memory drawer form
  $("#btnCancelMemoryEdit").addEventListener("click", resetMemoryForm);

  $("#memoryForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = $("#memoryEditId").value;
    const payload = {
      category: $("#memoryCategory").value,
      content: $("#memoryContent").value.trim(),
      active: $("#memoryActive").checked
    };
    if (!payload.content) return;

    try {
      if (editId) {
        await api(`/api/memory/${editId}`, { method: "PATCH", body: JSON.stringify(payload) });
        showToast("Memory updated.");
      } else {
        await api("/api/memory", { method: "POST", body: JSON.stringify(payload) });
        showToast("Memory saved.");
      }
      resetMemoryForm();
      await loadMemories();
    } catch (err) {
      showToast(err.message);
    }
  });

  $("#memoryList").addEventListener("change", async (e) => {
    const toggle = e.target.closest(".mem-toggle");
    if (!toggle) return;
    await api(`/api/memory/${toggle.dataset.id}`, {
      method: "PATCH",
      body: JSON.stringify({ active: toggle.checked })
    });
    await loadMemories();
  });

  $("#memoryList").addEventListener("click", async (e) => {
    const editBtn = e.target.closest(".mem-edit");
    if (editBtn) {
      const item = state.memories.find((m) => m.id === editBtn.dataset.id);
      if (!item) return;
      $("#memoryEditId").value = item.id;
      $("#memoryCategory").value = item.category;
      $("#memoryContent").value = item.content;
      $("#memoryActive").checked = item.active;
      $("#btnSaveMemory").textContent = "Update Memory";
      $("#btnCancelMemoryEdit").hidden = false;
      $("#memoryContent").focus();
      return;
    }

    const delBtn = e.target.closest(".mem-del");
    if (delBtn) {
      await api(`/api/memory/${delBtn.dataset.id}`, { method: "DELETE" });
      await loadMemories();
      showToast("Memory deleted.");
    }
  });

  $("#btnExportMemory").addEventListener("click", () => {
    if (state.offline) {
      const blob = new Blob([JSON.stringify({ memories: state.memories }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "shadow-memory.json";
      a.click();
      return;
    }
    window.location.href = apiUrl("/api/memory/export");
  });

  $("#btnClearMemory").addEventListener("click", async () => {
    if (!window.confirm("Clear ALL memory items?")) return;
    await api("/api/memory", { method: "DELETE" });
    await loadMemories();
    showToast("Memory cleared.");
  });

  // Global Keyboard Shortcuts: Cmd/Ctrl+K (new thread), Cmd/Ctrl+/ (focus input), Esc (close overlays)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAllOverlays();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      closeAllOverlays();
      createNewThread();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "/") {
      e.preventDefault();
      closeAllOverlays();
      $("#chatInput").focus();
    }
  });

  // Gentle autonomous room state drift when idle
  setInterval(() => {
    if (!state.streaming && !voice.isListening && !state.timer.running && room.state === "idle" && Math.random() < 0.25) {
      const choices = ["idle", "reading", "thinking", "resting"];
      room.setState(choices[Math.floor(Math.random() * choices.length)]);
    }
  }, 18000);
}

/* ---------- Boot ---------- */

bindUi();
try {
  await loadStatus();
  await Promise.all([loadMemories(), loadThreads()]);
} catch {
  state.offline = true;
  await loadStatus();
  await Promise.all([loadMemories(), loadThreads()]);
}
initSuperApp();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
room.showBubble(PERSONA_META[state.persona].bubble, 5000);
