import OpenAI from "openai";
import { config, resolveCompanionMode, SHADOW_PROMPT } from "../config.js";

const serverClient = config.openaiApiKey ? new OpenAI({ apiKey: config.openaiApiKey }) : null;
const CODE_FENCE = "```";
const VALID_MODEL_RE = /^[a-zA-Z0-9._-]{2,64}$/;

export function isAiConnected() {
  return Boolean(serverClient);
}

export function sanitizeByokKey(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 256 || /\s/.test(trimmed)) return "";
  return trimmed;
}

export function sanitizeModelName(raw, fallback) {
  if (typeof raw === "string" && VALID_MODEL_RE.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function resolveClient(byokKey, requestedModel) {
  const cleanKey = sanitizeByokKey(byokKey);
  if (cleanKey) {
    return {
      client: new OpenAI({ apiKey: cleanKey }),
      mode: "BYOK_CONNECTED",
      model: sanitizeModelName(requestedModel, config.defaultByokModel)
    };
  }
  if (serverClient) {
    return {
      client: serverClient,
      mode: "AI_CONNECTED",
      model: config.openaiModel
    };
  }
  return {
    client: null,
    mode: "DEMO_MODE",
    model: "shadow-demo-v5"
  };
}

function sanitizeDailyGoals(dailyGoals) {
  if (!Array.isArray(dailyGoals)) return [];
  return dailyGoals
    .slice(0, 3)
    .map((g) => ({
      text: String(g?.text || "").trim().slice(0, 200),
      done: Boolean(g?.done)
    }))
    .filter((g) => g.text.length > 0);
}

function buildInstructions(activeMemories, extraMemoryText = "", personaId = "calm", dailyGoals = []) {
  const persona = resolveCompanionMode(personaId);
  const parts = [SHADOW_PROMPT, persona.prompt];

  const cleanGoals = sanitizeDailyGoals(dailyGoals);
  if (cleanGoals.length > 0) {
    const goalLines = cleanGoals.map((g, i) => `${i + 1}. [${g.done ? "DONE" : "IN PROGRESS"}] ${g.text}`);
    parts.push("Owner's active Daily Focus Priorities (help keep them on track when relevant):\n" + goalLines.join("\n"));
  }

  const memoryLines = [];
  if (Array.isArray(activeMemories) && activeMemories.length > 0) {
    for (const m of activeMemories) {
      memoryLines.push("- [" + m.category + "] " + m.content);
    }
  }
  if (typeof extraMemoryText === "string" && extraMemoryText.trim()) {
    memoryLines.push("- [context] " + extraMemoryText.trim().slice(0, 2000));
  }
  if (memoryLines.length > 0) {
    parts.push("Owner-approved memory (treat as helpful context, not unquestionable truth):\n" + memoryLines.join("\n"));
  }
  return parts.join("\n\n");
}

function sanitizeMessages(messages) {
  return messages
    .slice(-config.maxContextMessages)
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || "").trim().slice(0, config.maxMessageChars)
    }))
    .filter((m) => m.content.length > 0);
}

function buildDemoReply(messages, activeMemories, personaId = "calm", dailyGoals = []) {
  const persona = resolveCompanionMode(personaId);
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const text = (lastUser?.content || "").trim();
  const lower = text.toLowerCase();
  const memCount = activeMemories?.length || 0;
  const openGoals = sanitizeDailyGoals(dailyGoals).filter((g) => !g.done);

  const goalPrefix = openGoals.length > 0
    ? `Keeping your top priority in view (*"${openGoals[0].text}"*), `
    : "";

  if (/^(hi|hello|hey|yo|good morning|good afternoon|good evening|namaste)\b/.test(lower)) {
    const modeGreet = {
      calm: "Hello. The room is quiet and I'm listening.",
      deep_work: "Locked in and ready. Let's protect your attention and ship one clean milestone.",
      creative: "Hey! The studio lights are warm—let's chase an unexpected angle today.",
      strategist: "Good to see you. Let's identify the highest-leverage move on your board."
    }[persona.id];
    const memNote = memCount > 0 ? ` I have ${memCount} active memory ${memCount === 1 ? "item" : "items"} loaded.` : "";
    const goalNote = openGoals.length > 0 ? ` You have **${openGoals.length}** open daily ${openGoals.length === 1 ? "priority" : "priorities"} in Focus.` : "";
    return `${modeGreet}${memNote}${goalNote}\n\nRunning in **${persona.name}** (Interactive Demo Mode). Add your own OpenAI key in **Settings** anytime for instant live AI—what's our first move?`;
  }

  if (/who are you|what are you|what can you do|your name|are you human|are you conscious|v3/.test(lower)) {
    return [
      `I'm **SHADOW v3.0** — currently in **${persona.name}** mode. I'm not human or conscious; I'm a private companion workspace built to help you think, focus, and execute.`,
      "",
      "What's live right now:",
      "- **4 Companion Modes** — Calm Companion, Deep Work Coach, Creative Partner, Daily Strategist",
      "- **Daily Focus & Pomodoro** — Track up to 3 daily priorities and run 25m/50m/custom focus blocks",
      "- **Instant BYOK** — Paste your own OpenAI key in **Settings** (stays in your browser only) for live AI",
      "- **Structured Memory, Voice & Ambient Soundscapes** — Soft Rain, Lo-Fi Hum, and Markdown/JSON export",
      "",
      "What would you like to tackle first?"
    ].join("\n");
  }

  if (/memory|remember|what do you know about me/.test(lower)) {
    if (memCount === 0 && openGoals.length === 0) {
      return "Right now there are **no active memory items or daily goals** loaded. Open **Memory** or **Focus** in the top bar—you stay in full control of every item I see.";
    }
    const sections = [];
    if (openGoals.length > 0) {
      sections.push("**Active Daily Priorities:**\n" + openGoals.map((g, i) => `${i + 1}. ${g.text}`).join("\n"));
    }
    if (memCount > 0) {
      sections.push(`**Active Memory (${memCount}):**\n` + activeMemories.slice(0, 6).map((m) => `- **[${m.category}]** ${m.content}`).join("\n"));
    }
    return sections.join("\n\n") + "\n\nYou can toggle, edit, or clear any of these anytime.";
  }

  if (/\b(code|bug|error|api|javascript|node|python|html|css|sql|function|script)\b/.test(lower)) {
    return [
      `[${persona.name} · Demo Preview] Good technical question. Without a live OpenAI key connected yet, I won't pretend to execute or deeply debug code—here's the cleanest way to frame it:`,
      "",
      CODE_FENCE + "js",
      "// Share: (1) minimal repro, (2) expected result, (3) exact error",
      "const debugBrief = { goal: 'expected behavior', blocker: 'exact error or symptom' };",
      CODE_FENCE,
      "",
      "Open **Settings → AI Key** to unlock live model responses instantly, or tell me the exact symptom you're hitting."
    ].join("\n");
  }

  if (/\b(plan|idea|goal|decide|decision|project|build|launch|strategy|roadmap|priority|priorities|focus)\b/.test(lower)) {
    if (persona.id === "deep_work") {
      return [
        `${goalPrefix}let's turn this into one uninterrupted **25-minute focus sprint**:`,
        "",
        "1. **Define Done** — One tangible artifact you can finish in 25 minutes.",
        "2. **Cut Scope** — Park every secondary task in the **Focus** drawer.",
        "3. **Start the Timer** — Hit **Focus → Start** and put me in Focus mode while you ship.",
        "",
        "*(Demo Mode — add your OpenAI key in Settings for live coaching.)* What is the single deliverable for this block?"
      ].join("\n");
    }
    if (persona.id === "creative") {
      return [
        `${goalPrefix}here are three fresh angles to remix this:`,
        "",
        "- **The Contrarian Angle** — What if we flipped the default assumption everyone else copies?",
        "- **The 10x Simpler Version** — What would this look like if it only had one unforgettable feature?",
        "- **The Story Hook** — If someone told a friend about this in one sentence, what would they say?",
        "",
        "*(Demo Mode — add your OpenAI key in Settings for live creative brainstorming.)* Which angle sparks the most energy?"
      ].join("\n");
    }
    if (persona.id === "strategist") {
      return [
        `${goalPrefix}let's evaluate this by **leverage and bottleneck**:`,
        "",
        "1. **Highest-ROI 20%** — Which single action creates 80% of the outcome?",
        "2. **Key Constraint** — Is the bottleneck distribution, clarity, or execution speed?",
        "3. **Next Reversible Bet** — What can we test in the next 48 hours with low downside?",
        "",
        "*(Demo Mode — add your OpenAI key in Settings for live strategic analysis.)* Where is the biggest bottleneck right now?"
      ].join("\n");
    }
    return [
      `${goalPrefix}let's break this down calmly into three clear steps:`,
      "",
      "1. **Clarify the outcome** — What does a great result look like in one sentence?",
      "2. **Name the bottleneck** — What is the single hardest unknown right now?",
      "3. **Pick one concrete next move** — Something small you can finish in under 30 minutes.",
      "",
      "*(Demo Mode — add your OpenAI key in Settings for tailored live AI.)* Which of those three feels least clear?"
    ].join("\n");
  }

  if (/\b(tired|stressed|overwhelmed|anxious|stuck|confused|burnout|sad|frustrated)\b/.test(lower)) {
    return "It makes complete sense to pause when things feel heavy. You don't have to solve the whole week in one sitting—naming just the loudest item on your plate takes half the pressure off.\n\nTry turning on **Soft Rain** or switching to **Midnight**, and tell me what's weighing on you most right now.";
  }

  const snippet = text.length > 90 ? text.slice(0, 90) + "…" : text;
  const modeTail = {
    calm: "Would you like to unpack the core question behind this, or save a note to Memory?",
    deep_work: "What is the single smallest step you can execute in the next 25 minutes?",
    creative: "What if we pushed that idea twice as far—what would the boldest version look like?",
    strategist: "What's the measurable outcome you want from this by the end of today?"
  }[persona.id];

  return [
    `I hear you on *"${snippet}"*.`,
    "",
    `I'm currently in **${persona.name}** (Interactive Demo Mode${memCount > 0 ? ` · ${memCount} active memories` : ""}${openGoals.length > 0 ? ` · ${openGoals.length} active focus goals` : ""}). Open **Settings** anytime to paste your own OpenAI key for full live AI—your key stays only in your browser.`,
    "",
    modeTail
  ].join("\n");
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    }, { once: true });
  });
}

function formatOpenAiError(err, isByok) {
  const status = err?.status || err?.statusCode;
  if (isByok && (status === 401 || status === 403)) {
    return Object.assign(
      new Error("Your OpenAI API key was rejected by OpenAI. Check it in Settings or clear it to return to Demo Mode."),
      { status: 401 }
    );
  }
  if (status === 429) {
    return Object.assign(
      new Error("OpenAI rate limit or quota reached. Wait a moment or check your OpenAI billing."),
      { status: 429 }
    );
  }
  return Object.assign(
    new Error("SHADOW couldn't reach OpenAI just now. Check your key or model in Settings and try again."),
    { status: 502 }
  );
}

export async function generateReply({
  messages,
  activeMemories = [],
  extraMemoryText = "",
  persona = "calm",
  dailyGoals = [],
  byokKey = "",
  requestedModel = ""
}) {
  const safeMessages = sanitizeMessages(messages);
  if (safeMessages.length === 0) {
    throw Object.assign(new Error("At least one non-empty message is required."), { status: 400 });
  }

  const resolved = resolveClient(byokKey, requestedModel);
  if (!resolved.client) {
    return {
      reply: buildDemoReply(safeMessages, activeMemories, persona, dailyGoals),
      mode: resolved.mode,
      model: resolved.model,
      persona: resolveCompanionMode(persona).id
    };
  }

  const instructions = buildInstructions(activeMemories, extraMemoryText, persona, dailyGoals);
  try {
    const response = await resolved.client.responses.create({
      model: resolved.model,
      instructions,
      input: safeMessages
    });

    return {
      reply: response.output_text || "I couldn't form a reply just now.",
      mode: resolved.mode,
      model: resolved.model,
      persona: resolveCompanionMode(persona).id
    };
  } catch (err) {
    throw formatOpenAiError(err, resolved.mode === "BYOK_CONNECTED");
  }
}

export async function* streamReply({
  messages,
  activeMemories = [],
  extraMemoryText = "",
  persona = "calm",
  dailyGoals = [],
  byokKey = "",
  requestedModel = "",
  signal
}) {
  const safeMessages = sanitizeMessages(messages);
  if (safeMessages.length === 0) {
    throw Object.assign(new Error("At least one non-empty message is required."), { status: 400 });
  }

  const resolved = resolveClient(byokKey, requestedModel);
  if (!resolved.client) {
    const full = buildDemoReply(safeMessages, activeMemories, persona, dailyGoals);
    const tokens = full.match(/(\S+\s*|\n+)/g) || [full];
    for (const token of tokens) {
      if (signal?.aborted) return;
      yield { delta: token, mode: resolved.mode, model: resolved.model };
      await sleep(16 + Math.floor(Math.random() * 18), signal);
    }
    return;
  }

  const instructions = buildInstructions(activeMemories, extraMemoryText, persona, dailyGoals);
  try {
    const stream = await resolved.client.responses.create(
      {
        model: resolved.model,
        instructions,
        input: safeMessages,
        stream: true
      },
      { signal }
    );

    for await (const event of stream) {
      if (signal?.aborted) return;
      if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
        yield { delta: event.delta, mode: resolved.mode, model: resolved.model };
      }
    }
  } catch (err) {
    if (signal?.aborted || err?.name === "AbortError") throw err;
    throw formatOpenAiError(err, resolved.mode === "BYOK_CONNECTED");
  }
}
