import { apiUrl } from "./core.js";

const STORE = {
  provider: "shadow_ai_provider_v6",
  key: "shadow_ai_key_v6",
  model: "shadow_ai_model_v6",
  legacyKey: "shadow_byok_openai_key",
  legacyModel: "shadow_byok_openai_model"
};

export const PROVIDERS = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    help: "Free key: https://aistudio.google.com/apikey",
    models: ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.5-flash"],
    fallbacks: ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-3.8-flash"]
  },
  groq: {
    id: "groq",
    label: "Groq",
    help: "Free key: https://console.groq.com/keys",
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile"],
    fallbacks: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile"]
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    help: "Free key: https://openrouter.ai/keys",
    models: ["openrouter/free", "google/gemma-4-31b-it:free", "z-ai/glm-5.3:free", "meta-llama/llama-3.3-70b-instruct:free"],
    fallbacks: ["openrouter/free", "google/gemma-4-31b-it:free", "z-ai/glm-5.3:free", "meta-llama/llama-3.3-70b-instruct:free"]
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    help: "Paid/BYOK key: https://platform.openai.com/api-keys",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
    fallbacks: ["gpt-4o-mini"]
  }
};

export function getAiConfig() {
  const provider = localStorage.getItem(STORE.provider) || (localStorage.getItem(STORE.legacyKey) ? "openai" : "gemini");
  const key = localStorage.getItem(STORE.key) || localStorage.getItem(STORE.legacyKey) || "";
  const fallbackModel = PROVIDERS[provider]?.models[0] || "gemini-3.5-flash-lite";
  const model = localStorage.getItem(STORE.model) || localStorage.getItem(STORE.legacyModel) || fallbackModel;
  return { provider, key: key.trim(), model };
}

export function saveAiConfig({ provider, key, model }) {
  const nextProvider = PROVIDERS[provider] ? provider : "gemini";
  localStorage.setItem(STORE.provider, nextProvider);
  if (key) localStorage.setItem(STORE.key, key.trim());
  else localStorage.removeItem(STORE.key);
  localStorage.setItem(STORE.model, model || PROVIDERS[nextProvider].models[0]);
  if (nextProvider === "openai" && key) {
    localStorage.setItem(STORE.legacyKey, key.trim());
    localStorage.setItem(STORE.legacyModel, model || "gpt-4o-mini");
  }
  return getAiConfig();
}

export function clearAiConfig() {
  localStorage.removeItem(STORE.key);
  localStorage.removeItem(STORE.legacyKey);
}

export function hasLiveAi() {
  return Boolean(getAiConfig().key);
}

function systemPrompt(persona, memories, goals) {
  const parts = [
    "You are SHADOW, a private AI companion. You are not human. Be concise, honest, and useful.",
    `Active mode: ${persona || "calm"}.`
  ];
  if (Array.isArray(goals) && goals.length) {
    parts.push("Daily priorities:\n" + goals.map((g, i) => `${i + 1}. [${g.done ? "DONE" : "OPEN"}] ${g.text}`).join("\n"));
  }
  if (Array.isArray(memories) && memories.length) {
    parts.push("Owner memory:\n" + memories.slice(0, 12).map((m) => `- [${m.category}] ${m.content}`).join("\n"));
  }
  return parts.join("\n\n");
}

async function readError(res) {
  const data = await res.json().catch(() => ({}));
  return data?.error?.message || data?.error || data?.message || `HTTP ${res.status}`;
}

async function callGemini(key, model, messages, signal) {
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents }),
    signal
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!text) throw new Error("Gemini returned an empty reply.");
  return text;
}

async function callOpenAiCompat(url, key, model, messages, extraHeaders, signal) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      ...extraHeaders
    },
    body: JSON.stringify({ model, messages, temperature: 0.6 }),
    signal
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || "";
  if (!text) throw new Error("The model returned an empty reply.");
  return text;
}

async function callProvider(provider, key, model, messages, signal) {
  if (provider === "gemini") return callGemini(key, model, messages, signal);
  if (provider === "groq") {
    return callOpenAiCompat("https://api.groq.com/openai/v1/chat/completions", key, model, messages, {}, signal);
  }
  if (provider === "openrouter") {
    return callOpenAiCompat(
      "https://openrouter.ai/api/v1/chat/completions",
      key,
      model,
      messages,
      { "HTTP-Referer": location.origin, "X-Title": "SHADOW" },
      signal
    );
  }
  return callOpenAiCompat("https://api.openai.com/v1/chat/completions", key, model, messages, {}, signal);
}

async function callBackend({ messages, persona, memories, goals, key, model, provider, signal }) {
  const res = await fetch(apiUrl("/api/chat"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-AI-Provider": provider,
      "X-AI-Key": key,
      "X-AI-Model": model,
      "X-OpenAI-Key": provider === "openai" ? key : "",
      "X-OpenAI-Model": model
    },
    body: JSON.stringify({ messages, persona, dailyGoals: goals, memory: "" }),
    signal
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Backend HTTP ${res.status}`);
  if (!data.reply || data.mode === "DEMO_MODE") throw new Error("Backend has no live AI key.");
  return { reply: data.reply, model: data.model || model, provider };
}

export async function completeChat({
  messages,
  persona = "calm",
  memories = [],
  goals = [],
  signal
} = {}) {
  const cfg = getAiConfig();
  if (!cfg.key) {
    const err = new Error("Add a free Gemini, Groq, or OpenRouter key in Profile → AI Engine.");
    err.code = "NO_KEY";
    throw err;
  }

  const packed = [
    { role: "system", content: systemPrompt(persona, memories, goals) },
    ...messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") }))
  ];

  try {
    return await callBackend({
      messages: packed.filter((m) => m.role !== "system").concat([]),
      persona,
      memories,
      goals,
      key: cfg.key,
      model: cfg.model,
      provider: cfg.provider,
      signal
    });
  } catch {
    // GitHub Pages / Android WebView: call the provider directly.
  }

  const models = [cfg.model, ...(PROVIDERS[cfg.provider]?.fallbacks || [])].filter((v, i, arr) => v && arr.indexOf(v) === i);
  let lastError = null;
  for (const model of models) {
    try {
      const reply = await callProvider(cfg.provider, cfg.key, model, packed, signal);
      return { reply, model, provider: cfg.provider };
    } catch (err) {
      lastError = err;
      if (signal?.aborted) throw err;
    }
  }
  throw lastError || new Error("Live AI request failed.");
}

export async function testAiConnection() {
  const started = performance.now();
  const result = await completeChat({
    messages: [{ role: "user", content: "Reply with the single word: ready" }]
  });
  return {
    ...result,
    latencyMs: Math.round(performance.now() - started)
  };
}

export async function streamLiveReply({ messages, persona, memories, goals, onDelta, signal }) {
  const result = await completeChat({ messages, persona, memories, goals, signal });
  const text = result.reply;
  const parts = text.split(/(\s+)/);
  let built = "";
  for (const part of parts) {
    if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    built += part;
    onDelta(part);
    await new Promise((r) => setTimeout(r, 8));
  }
  return result;
}
