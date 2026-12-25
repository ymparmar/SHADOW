import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config, MEMORY_CATEGORIES } from "./config.js";

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

function defaultStore() {
  const now = nowIso();
  return {
    version: 2,
    createdAt: now,
    updatedAt: now,
    waitlist: [],
    threads: [
      {
        id: makeId("thr"),
        title: "Welcome to SHADOW's Room",
        createdAt: now,
        updatedAt: now,
        messages: [
          {
            id: makeId("msg"),
            role: "assistant",
            content:
              "I'm here in the room. Whenever you're ready, we can think through an idea, organize a project, write something together, or just talk through what's on your mind.\n\nWhat would you like to explore first?",
            createdAt: now
          }
        ]
      }
    ],
    memories: []
  };
}

class JsonStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = null;
    this.writeQueue = Promise.resolve();
  }

  async init() {
    if (this.data) return this.data;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.threads) && Array.isArray(parsed.memories)) {
        if (!Array.isArray(parsed.waitlist)) parsed.waitlist = [];
        this.data = parsed;
      } else {
        this.data = defaultStore();
        await this.persist();
      }
    } catch (err) {
      if (err && err.code !== "ENOENT") {
        console.warn("store_recovery", err.message);
      }
      this.data = defaultStore();
      await this.persist();
    }
    return this.data;
  }

  persist() {
    this.data.updatedAt = nowIso();
    const payload = JSON.stringify(this.data, null, 2);
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    this.writeQueue = this.writeQueue.then(async () => {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      await fs.writeFile(tmpPath, payload, "utf8");
      await fs.rename(tmpPath, this.filePath);
    });
    return this.writeQueue;
  }

  async getStats() {
    await this.init();
    const activeMemoryCount = this.data.memories.filter((m) => m.active).length;
    return {
      threadCount: this.data.threads.length,
      memoryCount: this.data.memories.length,
      activeMemoryCount,
      waitlistCount: Array.isArray(this.data.waitlist) ? this.data.waitlist.length : 0
    };
  }

  async listThreads() {
    await this.init();
    return this.data.threads
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((t) => {
        const last = t.messages[t.messages.length - 1];
        return {
          id: t.id,
          title: t.title,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
          messageCount: t.messages.length,
          preview: last ? last.content.slice(0, 120) : ""
        };
      });
  }

  async getThread(id) {
    await this.init();
    return this.data.threads.find((t) => t.id === id) || null;
  }

  async createThread(title) {
    await this.init();
    if (this.data.threads.length >= config.maxThreads) {
      throw Object.assign(new Error(`Maximum of ${config.maxThreads} threads reached.`), { status: 400 });
    }
    const now = nowIso();
    const cleanTitle = (typeof title === "string" && title.trim())
      ? title.trim().slice(0, config.maxTitleChars)
      : "New Conversation";
    const thread = {
      id: makeId("thr"),
      title: cleanTitle,
      createdAt: now,
      updatedAt: now,
      messages: []
    };
    this.data.threads.unshift(thread);
    await this.persist();
    return thread;
  }

  async renameThread(id, title) {
    await this.init();
    const thread = this.data.threads.find((t) => t.id === id);
    if (!thread) return null;
    const cleanTitle = String(title || "").trim().slice(0, config.maxTitleChars);
    if (!cleanTitle) {
      throw Object.assign(new Error("Thread title cannot be empty."), { status: 400 });
    }
    thread.title = cleanTitle;
    thread.updatedAt = nowIso();
    await this.persist();
    return thread;
  }

  async deleteThread(id) {
    await this.init();
    const idx = this.data.threads.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.data.threads.splice(idx, 1);
    await this.persist();
    return true;
  }

  async clearThreads() {
    await this.init();
    this.data.threads = [];
    const fresh = await this.createThread("New Conversation");
    return fresh;
  }

  async appendMessage(threadId, role, content) {
    await this.init();
    const thread = this.data.threads.find((t) => t.id === threadId);
    if (!thread) return null;
    const now = nowIso();
    const msg = {
      id: makeId("msg"),
      role: role === "assistant" ? "assistant" : "user",
      content: String(content || "").slice(0, config.maxMessageChars * 2),
      createdAt: now
    };
    thread.messages.push(msg);
    if (
      msg.role === "user" &&
      (thread.title === "New Conversation" || thread.title === "Welcome to SHADOW's Room") &&
      thread.messages.filter((m) => m.role === "user").length === 1
    ) {
      const auto = msg.content.replace(/\s+/g, " ").trim().slice(0, 56);
      if (auto) thread.title = auto + (msg.content.trim().length > 56 ? "…" : "");
    }
    thread.updatedAt = now;
    await this.persist();
    return msg;
  }

  formatThreadMarkdown(thread) {
    const lines = [
      `# ${thread.title}`,
      "",
      `- **Thread ID:** ${thread.id}`,
      `- **Created:** ${thread.createdAt}`,
      `- **Updated:** ${thread.updatedAt}`,
      "",
      "---",
      ""
    ];
    for (const m of thread.messages) {
      const speaker = m.role === "assistant" ? "SHADOW" : "You";
      lines.push(`### ${speaker} (${m.createdAt})`, "", m.content, "");
    }
    return lines.join("\n");
  }

  async listMemories() {
    await this.init();
    return this.data.memories
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getActiveMemories() {
    await this.init();
    return this.data.memories.filter((m) => m.active);
  }

  async createMemory({ content, category = "note", active = true }) {
    await this.init();
    if (this.data.memories.length >= config.maxMemoryItems) {
      throw Object.assign(new Error(`Maximum of ${config.maxMemoryItems} memory items reached.`), { status: 400 });
    }
    const cleanContent = String(content || "").trim().slice(0, config.maxMemoryChars);
    if (!cleanContent) {
      throw Object.assign(new Error("Memory content cannot be empty."), { status: 400 });
    }
    const cleanCategory = MEMORY_CATEGORIES.includes(category) ? category : "note";
    const now = nowIso();
    const item = {
      id: makeId("mem"),
      category: cleanCategory,
      content: cleanContent,
      active: Boolean(active),
      createdAt: now,
      updatedAt: now
    };
    this.data.memories.unshift(item);
    await this.persist();
    return item;
  }

  async updateMemory(id, patch) {
    await this.init();
    const item = this.data.memories.find((m) => m.id === id);
    if (!item) return null;
    if (patch.content !== undefined) {
      const clean = String(patch.content || "").trim().slice(0, config.maxMemoryChars);
      if (!clean) {
        throw Object.assign(new Error("Memory content cannot be empty."), { status: 400 });
      }
      item.content = clean;
    }
    if (patch.category !== undefined) {
      if (!MEMORY_CATEGORIES.includes(patch.category)) {
        throw Object.assign(new Error(`Invalid category. Use one of: ${MEMORY_CATEGORIES.join(", ")}`), { status: 400 });
      }
      item.category = patch.category;
    }
    if (patch.active !== undefined) {
      item.active = Boolean(patch.active);
    }
    item.updatedAt = nowIso();
    await this.persist();
    return item;
  }

  async deleteMemory(id) {
    await this.init();
    const idx = this.data.memories.findIndex((m) => m.id === id);
    if (idx === -1) return false;
    this.data.memories.splice(idx, 1);
    await this.persist();
    return true;
  }

  async clearMemories() {
    await this.init();
    this.data.memories = [];
    await this.persist();
    return true;
  }

  async addWaitlistEmail(email, tier = "pro") {
    await this.init();
    if (!Array.isArray(this.data.waitlist)) this.data.waitlist = [];
    const normalized = String(email || "").trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
      throw Object.assign(new Error("Please enter a valid email address."), { status: 400 });
    }
    const existing = this.data.waitlist.find((w) => w.email === normalized);
    if (existing) {
      return { alreadyJoined: true, count: this.data.waitlist.length, entry: existing };
    }
    if (this.data.waitlist.length >= config.maxWaitlistItems) {
      throw Object.assign(new Error("Waitlist capacity reached."), { status: 400 });
    }
    const entry = {
      id: makeId("wl"),
      email: normalized,
      tier: String(tier || "pro").slice(0, 32),
      createdAt: nowIso()
    };
    this.data.waitlist.push(entry);
    await this.persist();
    return { alreadyJoined: false, count: this.data.waitlist.length, entry };
  }
}

export const store = new JsonStore(config.storePath);
