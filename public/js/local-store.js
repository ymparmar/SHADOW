import { loadJson, saveJson, uid } from "./core.js";

const THREADS_KEY = "shadow_local_threads_v5";
const MEMORY_KEY = "shadow_local_memory_v5";

function now() {
  return new Date().toISOString();
}

function previewOf(thread) {
  const last = [...(thread.messages || [])].reverse().find((m) => m.role === "assistant" || m.role === "user");
  return last ? String(last.content).slice(0, 80) : "Empty thread";
}

export const LOCAL_WELCOME = [
  "SHADOW Core commands work without an AI key: reminders, notes, expenses, opening screens, BTC price, and news.",
  "",
  "Full AI chat needs a free key:",
  "1. Open Profile → AI Engine.",
  "2. Create a free Gemini key at aistudio.google.com/apikey, a Groq key at console.groq.com/keys, or an OpenRouter key at openrouter.ai/keys.",
  "3. Paste the key, choose the matching provider, then tap Test Connection."
].join("\n");

function rewriteStaleWelcome(thread) {
  const first = thread?.messages?.[0];
  if (first?.role === "assistant" && /SHADOW v5 is online in local demo mode/i.test(first.content || "")) {
    first.content = LOCAL_WELCOME;
    return true;
  }
  return false;
}

function readThreads() {
  const threads = loadJson(THREADS_KEY, []);
  const rows = Array.isArray(threads) ? threads : [];
  let changed = false;
  for (const thread of rows) {
    if (rewriteStaleWelcome(thread)) changed = true;
  }
  if (changed) writeThreads(rows);
  return rows;
}

function writeThreads(threads) {
  saveJson(THREADS_KEY, threads.slice(0, 80));
}

export function listLocalThreads() {
  return readThreads().map((t) => ({
    id: t.id,
    title: t.title,
    preview: previewOf(t),
    updatedAt: t.updatedAt
  }));
}

export function getLocalThread(id) {
  return readThreads().find((t) => t.id === id) || null;
}

export function createLocalThread(title = "New conversation") {
  const thread = {
    id: uid("thr"),
    title,
    createdAt: now(),
    updatedAt: now(),
    messages: [
      {
        id: uid("msg"),
        role: "assistant",
        content: LOCAL_WELCOME,
        createdAt: now()
      }
    ]
  };
  const threads = readThreads();
  threads.unshift(thread);
  writeThreads(threads);
  return thread;
}

export function renameLocalThread(id, title) {
  const threads = readThreads();
  const thread = threads.find((t) => t.id === id);
  if (!thread) return null;
  thread.title = String(title || thread.title).slice(0, 120);
  thread.updatedAt = now();
  writeThreads(threads);
  return thread;
}

export function deleteLocalThread(id) {
  writeThreads(readThreads().filter((t) => t.id !== id));
  return true;
}

export function clearLocalThreads() {
  writeThreads([]);
  return createLocalThread("Welcome back");
}

export function appendLocalMessage(threadId, role, content) {
  const threads = readThreads();
  const thread = threads.find((t) => t.id === threadId);
  if (!thread) return null;
  const message = { id: uid("msg"), role, content, createdAt: now() };
  thread.messages.push(message);
  thread.updatedAt = now();
  if (role === "user" && thread.title === "New conversation") {
    thread.title = content.slice(0, 42);
  }
  writeThreads(threads);
  return { thread, message };
}

export function listLocalMemories() {
  const memories = loadJson(MEMORY_KEY, []);
  return Array.isArray(memories) ? memories : [];
}

export function createLocalMemory({ content, category, active }) {
  const memories = listLocalMemories();
  const memory = {
    id: uid("mem"),
    content: String(content || "").slice(0, 1000),
    category: category || "note",
    active: active !== false,
    createdAt: now()
  };
  memories.unshift(memory);
  saveJson(MEMORY_KEY, memories.slice(0, 200));
  return memory;
}

export function updateLocalMemory(id, patch) {
  const memories = listLocalMemories();
  const memory = memories.find((m) => m.id === id);
  if (!memory) return null;
  if (typeof patch.content === "string") memory.content = patch.content.slice(0, 1000);
  if (typeof patch.category === "string") memory.category = patch.category;
  if (typeof patch.active === "boolean") memory.active = patch.active;
  saveJson(MEMORY_KEY, memories);
  return memory;
}

export function deleteLocalMemory(id) {
  saveJson(MEMORY_KEY, listLocalMemories().filter((m) => m.id !== id));
  return true;
}

export function clearLocalMemories() {
  saveJson(MEMORY_KEY, []);
}
