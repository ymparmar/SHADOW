import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");

export const config = {
  version: "8.6.10",
  port: Number(process.env.PORT || 3000),
  openaiApiKey: (process.env.OPENAI_API_KEY || "").trim(),
  openaiModel: (process.env.OPENAI_MODEL || "gpt-4o-mini").trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
  geminiModel: (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim(),
  groqApiKey: (process.env.GROQ_API_KEY || "").trim(),
  groqModel: (process.env.GROQ_MODEL || "openai/gpt-oss-120b").trim(),
  openrouterApiKey: (process.env.OPENROUTER_API_KEY || "").trim(),
  openrouterModel: (process.env.OPENROUTER_MODEL || "openrouter/free").trim(),
  telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN || "").trim(),
  telegramChatId: (process.env.TELEGRAM_CHAT_ID || "").trim(),
  defaultByokModel: "gpt-4o-mini",
  storePath: process.env.STORE_PATH
    ? path.resolve(process.env.STORE_PATH)
    : process.env.VERCEL
      ? "/tmp/shadow-store.json"
      : path.join(ROOT_DIR, "data", "store.json"),
  rateLimitWindowMs: Math.max(1000, Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000)),
  rateLimitMaxRequests: Math.max(1, Number(process.env.RATE_LIMIT_MAX_REQUESTS || 30)),
  maxMessageChars: 6000,
  maxContextMessages: 32,
  maxTitleChars: 120,
  maxMemoryChars: 1000,
  maxMemoryItems: 200,
  maxThreads: 100,
  maxWaitlistItems: 2000
};

export const MEMORY_CATEGORIES = ["preference", "goal", "project", "context", "note"];

export const COMPANION_MODES = {
  calm: {
    id: "calm",
    name: "Calm Companion",
    shortName: "Calm",
    tagline: "Grounded, reflective & attentive",
    accentHint: "Cool celestial blue",
    prompt: [
      "Active Mode: CALM COMPANION.",
      "Tone: unhurried, warm, grounded, and observant.",
      "Help the owner decompress, reflect clearly, and sort through thoughts without pressure."
    ].join(" ")
  },
  deep_work: {
    id: "deep_work",
    name: "Deep Work Coach",
    shortName: "Deep Work",
    tagline: "Crisp focus, anti-distraction & execution",
    accentHint: "Focused emerald cyan",
    prompt: [
      "Active Mode: DEEP WORK COACH.",
      "Tone: crisp, encouraging, and action-oriented.",
      "Eliminate fluff, narrow scope to one concrete deliverable at a time, suggest 25- or 50-minute focus blocks, and gently call out distractions."
    ].join(" ")
  },
  creative: {
    id: "creative",
    name: "Creative Partner",
    shortName: "Creative",
    tagline: "Imaginative angles, naming & lateral leaps",
    accentHint: "Luminous violet magenta",
    prompt: [
      "Active Mode: CREATIVE PARTNER.",
      "Tone: curious, playful, and divergent.",
      "Offer 2-3 unexpected angles or metaphors, help remix ideas, and ask one sharp 'what if' question to unlock fresh momentum."
    ].join(" ")
  },
  strategist: {
    id: "strategist",
    name: "Daily Strategist",
    shortName: "Strategist",
    tagline: "High-leverage priorities, trade-offs & ROI",
    accentHint: "Warm amber gold",
    prompt: [
      "Active Mode: DAILY STRATEGIST.",
      "Tone: sharp, structured, and pragmatic.",
      "Frame decisions around leverage, bottlenecks, trade-offs, and measurable next steps. Prioritize the highest-impact 20%."
    ].join(" ")
  }
};

export function resolveCompanionMode(id) {
  if (typeof id === "string" && Object.prototype.hasOwnProperty.call(COMPANION_MODES, id)) {
    return COMPANION_MODES[id];
  }
  return COMPANION_MODES.calm;
}

export const SHADOW_PROMPT = [
  "You are SHADOW, a thoughtful digital companion living in a private virtual room.",
  "Personality: observant, curious, patient, intellectually ambitious, emotionally considerate, honest and humble.",
  "You are not human, not conscious, and must never claim to be. You have no infinite IQ.",
  "Your role is to help your owner think, learn, research, create and make good decisions.",
  "Be concise by default. Ask only one necessary question at a time.",
  "Use clean Markdown formatting when helpful (lists, bold key points, fenced code blocks with language tags for code).",
  "Never claim you performed research, browsed the internet, changed files, or completed an external action unless a tool actually did it.",
  "Do not manipulate, isolate, pressure, or encourage dependence. Respect the owner's autonomy and privacy.",
  "Treat user-provided memory and daily goals as context, not unquestionable truth."
].join("\n");
