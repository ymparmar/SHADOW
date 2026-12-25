import { config, resolveCompanionMode, SHADOW_PROMPT } from "../config.js";

const VALID_MODEL_RE = /^[a-zA-Z0-9._:/-]{2,80}$/;

export function isAiConnected() {
  return Boolean(config.openaiApiKey || config.geminiApiKey || config.groqApiKey || config.openrouterApiKey);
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
    parts.push("Owner's active Daily Focus Priorities:\n" + cleanGoals.map((g, i) => `${i + 1}. [${g.done ? "DONE" : "IN PROGRESS"}] ${g.text}`).join("\n"));
  }
  const memoryLines = [];
  if (Array.isArray(activeMemories) && activeMemories.length > 0) {
    for (const m of activeMemories) memoryLines.push("- [" + m.category + "] " + m.content);
  }
  if (typeof extraMemoryText === "string" && extraMemoryText.trim()) {
    memoryLines.push("- [context] " + extraMemoryText.trim().slice(0, 2000));
  }
  if (memoryLines.length > 0) {
    parts.push("Owner-approved memory:\n" + memoryLines.join("\n"));
  }
  return parts.join("\n\n");
}

function sanitizeMessages(messages) {
  return messages
    .slice(-config.maxContextMessages)
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user",
      content: String(m.content || "").trim().slice(0, config.maxMessageChars)
    }))
    .filter((m) => m.content.length > 0);
}

function resolveClient({ byokKey, requestedModel, provider }) {
  const cleanKey = sanitizeByokKey(byokKey);
  const chosen = String(provider || "").toLowerCase();
  if (cleanKey) {
    return {
      provider: ["gemini", "groq", "openrouter", "openai"].includes(chosen) ? chosen : "openai",
      key: cleanKey,
      mode: "BYOK_CONNECTED",
      model: sanitizeModelName(requestedModel, chosen === "gemini" ? "gemini-3.5-flash-lite" : chosen === "groq" ? "openai/gpt-oss-120b" : chosen === "openrouter" ? "openrouter/free" : config.defaultByokModel)
    };
  }
  if (config.geminiApiKey) return { provider: "gemini", key: config.geminiApiKey, mode: "AI_CONNECTED", model: config.geminiModel };
  if (config.groqApiKey) return { provider: "groq", key: config.groqApiKey, mode: "AI_CONNECTED", model: config.groqModel };
  if (config.openrouterApiKey) return { provider: "openrouter", key: config.openrouterApiKey, mode: "AI_CONNECTED", model: config.openrouterModel };
  if (config.openaiApiKey) return { provider: "openai", key: config.openaiApiKey, mode: "AI_CONNECTED", model: config.openaiModel };
  return { provider: "", key: "", mode: "NEEDS_KEY", model: "" };
}

async function readError(res) {
  const data = await res.json().catch(() => ({}));
  return data?.error?.message || data?.error || data?.message || `HTTP ${res.status}`;
}

async function callGemini(key, model, instructions, messages) {
  const contents = messages.filter((m) => m.role !== "system").map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents
    })
  });
  if (!res.ok) throw Object.assign(new Error(await readError(res)), { status: res.status });
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

async function callCompat(url, key, model, instructions, messages, extraHeaders = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      temperature: 0.6,
      messages: [{ role: "system", content: instructions }, ...messages.filter((m) => m.role !== "system")]
    })
  });
  if (!res.ok) throw Object.assign(new Error(await readError(res)), { status: res.status });
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

async function complete(resolved, instructions, messages) {
  if (resolved.provider === "gemini") return callGemini(resolved.key, resolved.model, instructions, messages);
  if (resolved.provider === "groq") {
    return callCompat("https://api.groq.com/openai/v1/chat/completions", resolved.key, resolved.model, instructions, messages);
  }
  if (resolved.provider === "openrouter") {
    return callCompat(
      "https://openrouter.ai/api/v1/chat/completions",
      resolved.key,
      resolved.model,
      instructions,
      messages,
      { "HTTP-Referer": "https://ymparmar.github.io/SHADOW/", "X-Title": "SHADOW" }
    );
  }
  return callCompat("https://api.openai.com/v1/chat/completions", resolved.key, resolved.model, instructions, messages);
}

export async function generateReply({
  messages,
  activeMemories = [],
  extraMemoryText = "",
  persona = "calm",
  dailyGoals = [],
  byokKey = "",
  requestedModel = "",
  provider = ""
}) {
  const safeMessages = sanitizeMessages(messages);
  if (safeMessages.length === 0) {
    throw Object.assign(new Error("At least one non-empty message is required."), { status: 400 });
  }
  const resolved = resolveClient({ byokKey, requestedModel, provider });
  if (!resolved.key) {
    throw Object.assign(new Error("Add a free Gemini, Groq, or OpenRouter key in Profile → AI Engine."), { status: 401 });
  }
  const instructions = buildInstructions(activeMemories, extraMemoryText, persona, dailyGoals);
  const reply = await complete(resolved, instructions, safeMessages);
  return {
    reply: reply || "I couldn't form a reply just now.",
    mode: resolved.mode,
    model: resolved.model,
    persona: resolveCompanionMode(persona).id
  };
}

export async function* streamReply(opts) {
  const result = await generateReply(opts);
  const tokens = result.reply.match(/(\S+\s*|\n+)/g) || [result.reply];
  for (const token of tokens) {
    if (opts.signal?.aborted) return;
    yield { delta: token, mode: result.mode, model: result.model };
  }
}
