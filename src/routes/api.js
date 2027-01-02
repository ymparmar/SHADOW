import { Router } from "express";
import { COMPANION_MODES, config, MEMORY_CATEGORIES, resolveCompanionMode } from "../config.js";
import { store } from "../store.js";
import { generateReply, isAiConnected, sanitizeByokKey, sanitizeModelName, streamReply } from "../services/ai.js";
import { createRateLimiter, isValidId } from "../middleware/security.js";
import { fetchUsdInrQuote, getCryptoKlines, getCryptoPrices } from "../services/crypto.js";
import { getMarketSentiment } from "../services/sentiment.js";
import { getSpotBalances, placeLiveOrder } from "../services/exchange.js";
import {
  sanitizeTelegramChatId,
  sanitizeTelegramToken,
  sendTelegramMessage
} from "../services/telegram.js";
import { searchDeals, trendingDeals } from "../services/deals.js";
import { fetchCoupons } from "../services/coupons.js";
import { searchFood } from "../services/food.js";
import { reverseGeocode } from "../services/geo.js";
import { extractProductQuery } from "../services/intent.js";
import { getAiFeed } from "../services/aiFeed.js";
import { getRechargePlans } from "../services/rechargePlans.js";
import { getNewsDigest } from "../services/newsDigest.js";
import { getBookCatalog, getBookText } from "../services/books.js";
import { getLibriVoxAudio } from "../services/librivox.js";
import { getArticles, presentArticleCatalog } from "../services/articles.js";
import { getVideos } from "../services/videos.js";
import { cleanLearnSnapshot, getLearnSnapshot, refreshLearnSnapshot } from "../services/learnRefresh.js";
import { cronAuthorized, cronSecretConfigured } from "../services/cronAuth.js";
import { parseCommand } from "../../public/js/commands.js";

export const apiRouter = Router();
const chatRateLimiter = createRateLimiter();
const waitlistRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });
const alertRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });
const priceRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 90 });
const liveOrderRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 12 });
const spotBalanceRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });
const dealsRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
const aiFeedRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40 });
const rechargeRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });
const newsRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
const booksRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });
const learnRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });

apiRouter.post("/command/intent", async (req, res) => {
  const text = String(req.body?.text || "").slice(0, 240);
  const parsed = parseCommand(text);
  if (parsed.intent !== "unknown" || !isAiConnected()) {
    return res.json({ ok: true, ...parsed, source: "rules" });
  }
  try {
    const reply = await generateReply({
      messages: [{ role: "user", content: `Classify this SHADOW command as JSON only with keys intent, title, amount, category. Allowed intents: reminder, expense, digest, btc, news, bills, games, books, recharge, weather, notes, reminders, saved, calendar, trade, unknown. Command: ${text}` }]
    });
    const match = String(reply?.reply || reply || "").match(/\{[\s\S]*\}/);
    const ai = match ? JSON.parse(match[0]) : null;
    if (ai?.intent) return res.json({ ok: true, ...ai, source: "ai" });
  } catch {
    // Rules stay in charge when the model is unavailable.
  }
  return res.json({ ok: true, intent: "unknown", text, source: "rules" });
});

apiRouter.get("/health", (_req, res) => {
  res.json({
    ok: true,
    online: true,
    version: config.version,
    service: "shadow",
    time: new Date().toISOString()
  });
});

apiRouter.get("/app/version", (_req, res) => {
  res.json({
    ok: true,
    version: config.version,
    versionCode: 108,
    notes: "SHADOW v8.7.1 tracks real Naukri, Wellfound, and Apna job updates, and keeps imports, deletions, and manual edits from duplicating or coming back.",
    apkUrl: "https://github.com/ymparmar/SHADOW/releases/latest/download/SHADOW-app-debug.apk",
    releaseApi: "https://api.github.com/repos/ymparmar/SHADOW/releases/latest"
  });
});

apiRouter.get("/news/digest", newsRateLimiter, async (req, res, next) => {
  try {
    const payload = await getNewsDigest({
      topics: String(req.query.topics || "india"),
      limit: Number(req.query.limit || 24),
      refresh: String(req.query.refresh || "") === "1",
      maxAgeHours: req.query.maxAgeHours
    });
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error("Live news digest is temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/learn/snapshot", learnRateLimiter, async (req, res, next) => {
  try {
    const refresh = String(req.query.refresh || "") === "1";
    let payload = refresh ? await refreshLearnSnapshot() : await getLearnSnapshot({ refresh: false });
    if (!payload) payload = await refreshLearnSnapshot();
    res.json(cleanLearnSnapshot(payload));
  } catch (err) {
    next(Object.assign(new Error("Learn snapshot is temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/cron/refresh-learn", async (req, res, next) => {
  try {
    if (!cronSecretConfigured()) {
      return res.status(503).json({ error: "CRON_SECRET is not configured. Set it on the Vercel project and redeploy." });
    }
    if (!cronAuthorized(req.headers)) {
      return res.status(401).json({ error: "Cron refresh requires Authorization: Bearer CRON_SECRET." });
    }
    const payload = await refreshLearnSnapshot();
    res.json({ ok: payload.ok, generatedAt: payload.generatedAt });
  } catch (err) {
    next(Object.assign(new Error("Daily learn refresh failed."), { status: 502, cause: err }));
  }
});

apiRouter.get("/books/catalog", booksRateLimiter, async (req, res, next) => {
  try {
    const refresh = String(req.query.refresh || "") === "1";
    const snapshot = refresh ? await refreshLearnSnapshot() : await getLearnSnapshot({ refresh: false });
    if (snapshot?.books?.books?.length) {
      return res.json({
        ...snapshot.books,
        generatedAt: snapshot.generatedAt,
        fetchedAt: snapshot.generatedAt,
        stale: Boolean(snapshot.stale),
        cached: Boolean(snapshot.cached)
      });
    }
    const payload = await getBookCatalog({ refresh: true });
    res.json({ ...payload, generatedAt: payload.fetchedAt });
  } catch (err) {
    next(Object.assign(new Error("Live book catalog is temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/books/text", booksRateLimiter, async (req, res, next) => {
  try {
    const payload = await getBookText(String(req.query.id || ""));
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error(err.message || "Book text is unavailable."), { status: err.status || 502, cause: err }));
  }
});

apiRouter.get("/books/audio", booksRateLimiter, async (req, res, next) => {
  try {
    const payload = await getLibriVoxAudio(String(req.query.id || ""));
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error(err.message || "LibriVox audio is unavailable."), { status: err.status || 502, cause: err }));
  }
});

apiRouter.get("/articles", learnRateLimiter, async (req, res, next) => {
  try {
    const refresh = String(req.query.refresh || "") === "1";
    const snapshot = refresh ? await refreshLearnSnapshot() : await getLearnSnapshot({ refresh: false });
    if (snapshot?.articles) {
      const articles = presentArticleCatalog(snapshot.articles);
      return res.json({
        ...articles,
        generatedAt: snapshot.generatedAt,
        fetchedAt: snapshot.generatedAt,
        stale: Boolean(snapshot.stale),
        cached: Boolean(snapshot.cached)
      });
    }
    const payload = await getArticles({ refresh: true });
    res.json({ ...payload, generatedAt: payload.fetchedAt });
  } catch (err) {
    next(Object.assign(new Error("Live articles are temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/videos", learnRateLimiter, async (req, res, next) => {
  try {
    const refresh = String(req.query.refresh || "") === "1";
    const snapshot = refresh ? await refreshLearnSnapshot() : await getLearnSnapshot({ refresh: false });
    if (snapshot?.videos?.videos?.length) {
      return res.json({
        ...snapshot.videos,
        generatedAt: snapshot.generatedAt,
        fetchedAt: snapshot.generatedAt,
        stale: Boolean(snapshot.stale),
        cached: Boolean(snapshot.cached)
      });
    }
    const payload = await getVideos({
      refresh: true,
      verify: String(req.query.verify || "1") !== "0"
    });
    res.json({ ...payload, generatedAt: payload.fetchedAt });
  } catch (err) {
    next(Object.assign(new Error("Verified videos are temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/recharge/plans", rechargeRateLimiter, async (req, res, next) => {
  try {
    const payload = await getRechargePlans({
      operator: String(req.query.operator || "all"),
      planType: String(req.query.planType || "prepaid"),
      dailyGb: req.query.dailyGb == null || req.query.dailyGb === "" ? null : Number(req.query.dailyGb),
      refresh: String(req.query.refresh || "") === "1"
    });
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error("Live recharge plans are temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/ai/feed", aiFeedRateLimiter, async (req, res, next) => {
  try {
    const payload = await getAiFeed({
      category: String(req.query.category || "all"),
      q: String(req.query.q || ""),
      limit: Number(req.query.limit || 40),
      refresh: String(req.query.refresh || "") === "1"
    });
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error("Live AI feed is temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/deals/search", dealsRateLimiter, async (req, res, next) => {
  try {
    const payload = await searchDeals(req.query.q, { lat: req.query.lat, lon: req.query.lon });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/deals/trending", dealsRateLimiter, async (req, res, next) => {
  try {
    const payload = await trendingDeals(req.query.category || "all", req.query.mode || "shopping");
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/deals/coupons", dealsRateLimiter, async (req, res, next) => {
  try {
    const payload = await fetchCoupons(extractProductQuery(req.query.q || ""), req.query.mode === "food" ? "food" : "shopping");
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/deals/food", dealsRateLimiter, async (req, res, next) => {
  try {
    const payload = await searchFood(req.query.q);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/geo/reverse", dealsRateLimiter, async (req, res, next) => {
  try {
    const payload = await reverseGeocode(req.query.lat, req.query.lon);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/interest/lookup", dealsRateLimiter, async (req, res, next) => {
  try {
    const query = extractProductQuery(req.query.q || "");
    const deals = await searchDeals(query, { lat: req.query.lat, lon: req.query.lon });
    const exact = (deals.exactItems || []).slice(0, 3);
    const alternatives = (deals.alternatives || []).slice(0, 3);
    const top = exact.length ? exact : (deals.items || []).slice(0, 3);
    const summary = exact.length
      ? [
          deals.cheapest ? `Cheapest match: ${deals.cheapest.store} · ${deals.cheapest.title} · ₹${deals.cheapest.priceInr}` : "",
          ...exact.map((item) => `${item.store}: ${item.title}${item.priceInr ? ` · ₹${item.priceInr}` : ""}`)
        ].filter(Boolean).join("\n")
      : deals.specific
        ? `Exact item "${query}" was not found.${alternatives.length ? `\nClose alternatives:\n${alternatives.map((item) => `${item.store}: ${item.title}${item.priceInr ? ` · ₹${item.priceInr}` : ""}`).join("\n")}` : ""}`
        : top.length
          ? top.map((item) => `${item.store}: ${item.title}${item.priceInr ? ` · ₹${item.priceInr}` : ""}`).join("\n")
          : `No live priced matches for ${query}. Store search links are available.`;
    res.json({
      ok: true,
      query,
      originalQuery: String(req.query.q || ""),
      summary,
      deals,
      fetchedAtIst: deals.fetchedAtIst
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/crypto/sentiment", priceRateLimiter, async (_req, res, next) => {
  try {
    const payload = await getMarketSentiment();
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/fx/usd-inr", priceRateLimiter, async (_req, res, next) => {
  try {
    const quote = await fetchUsdInrQuote({ refresh: String(_req.query.refresh || "") === "1" });
    res.json({
      ok: true,
      from: "USD",
      to: "INR",
      rate: quote.rate,
      usdInr: quote.rate,
      source: quote.source,
      sourceUpdatedAt: quote.sourceUpdatedAt,
      updatedAt: quote.sourceUpdatedAt,
      fetchedAt: quote.fetchedAt,
      stale: Boolean(quote.stale),
      cached: Boolean(quote.cached),
      note: quote.note || `USD/INR from ${quote.source} at ${quote.sourceUpdatedAt}.`
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      from: "USD",
      to: "INR",
      rate: null,
      usdInr: null,
      error: "rate unavailable",
      note: "rate unavailable"
    });
  }
});

apiRouter.get("/crypto/prices", priceRateLimiter, async (_req, res, next) => {
  try {
    const payload = await getCryptoPrices();
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error("Live crypto prices are temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.get("/crypto/klines", priceRateLimiter, async (req, res, next) => {
  try {
    const payload = await getCryptoKlines({
      symbol: String(req.query.symbol || "BTCUSDT"),
      interval: String(req.query.interval || "15m"),
      limit: Number(req.query.limit || 48)
    });
    res.json(payload);
  } catch (err) {
    next(Object.assign(new Error("Live chart candles are temporarily unavailable."), { status: 502, cause: err }));
  }
});

apiRouter.post("/trade/live-order", liveOrderRateLimiter, async (req, res, next) => {
  try {
    const result = await placeLiveOrder(req.body || {});
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/trade/spot-balance", spotBalanceRateLimiter, async (req, res, next) => {
  try {
    const result = await getSpotBalances(req.body || {});
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/alerts/telegram", alertRateLimiter, async (req, res, next) => {
  try {
    const token = sanitizeTelegramToken(req.body?.token || req.body?.botToken || config.telegramBotToken);
    const chatId = sanitizeTelegramChatId(req.body?.chatId || req.body?.chat_id || config.telegramChatId);
    const text = req.body?.text || req.body?.message || "";
    const result = await sendTelegramMessage({ token, chatId, text });
    res.json({
      sent: true,
      messageId: result.messageId
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/status", async (req, res) => {
  const stats = await store.getStats();
  const serverConnected = isAiConnected();
  const hasByok = Boolean(sanitizeByokKey(req.get("x-openai-key") || ""));
  const byokModel = sanitizeModelName(req.get("x-openai-model") || "", config.defaultByokModel);

  const mode = hasByok ? "BYOK_CONNECTED" : serverConnected ? "AI_CONNECTED" : "NEEDS_KEY";
  const model = hasByok ? byokModel : serverConnected ? config.openaiModel : "";

  res.json({
    online: true,
    version: config.version,
    aiConnected: serverConnected || hasByok,
    byokActive: hasByok,
    model,
    mode,
    note: hasByok
      ? "Live OpenAI chat active via your browser-stored API key (never saved on server)."
      : serverConnected
        ? "Live OpenAI chat is connected."
        : "Add a free Gemini, Groq, or OpenRouter key in Profile → AI Engine.",
    memoryCategories: MEMORY_CATEGORIES,
    personas: Object.values(COMPANION_MODES).map(({ id, name, shortName, tagline }) => ({
      id,
      name,
      shortName,
      tagline
    })),
    stats
  });
});

apiRouter.post("/waitlist", waitlistRateLimiter, async (req, res, next) => {
  try {
    const email = req.body?.email;
    const tier = req.body?.tier || "pro";
    const result = await store.addWaitlistEmail(email, tier);
    res.status(result.alreadyJoined ? 200 : 201).json({
      joined: true,
      alreadyJoined: result.alreadyJoined,
      count: result.count,
      message: result.alreadyJoined
        ? "You're already on the SHADOW Pro early-access list."
        : "You're on the SHADOW Pro early-access list! We'll notify you when Cloud Sync & Priority Models launch."
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/threads", async (_req, res) => {
  const threads = await store.listThreads();
  const thread = threads[0] ? await store.getThread(threads[0].id) : null;
  res.json({ threads, thread });
});

apiRouter.post("/threads", async (req, res, next) => {
  try {
    const title = req.body?.title;
    const thread = await store.createThread(title);
    res.status(201).json({ thread });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/threads/:id", async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(400).json({ error: "Invalid thread ID." });
  const thread = await store.getThread(req.params.id);
  if (!thread) return res.status(404).json({ error: "Thread not found." });
  res.json({ thread });
});

apiRouter.patch("/threads/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: "Invalid thread ID." });
    const thread = await store.renameThread(req.params.id, req.body?.title);
    if (!thread) return res.status(404).json({ error: "Thread not found." });
    res.json({ thread });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete("/threads/:id", async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(400).json({ error: "Invalid thread ID." });
  const removed = await store.deleteThread(req.params.id);
  if (!removed) return res.status(404).json({ error: "Thread not found." });
  res.json({ deleted: true, id: req.params.id });
});

apiRouter.get("/threads/:id/export", async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(400).json({ error: "Invalid thread ID." });
  const thread = await store.getThread(req.params.id);
  if (!thread) return res.status(404).json({ error: "Thread not found." });

  const format = String(req.query.format || "json").toLowerCase();
  const safeName = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || thread.id;

  if (format === "md" || format === "markdown") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="shadow-${safeName}.md"`);
    return res.send(store.formatThreadMarkdown(thread));
  }

  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="shadow-${safeName}.json"`);
  res.send(JSON.stringify(thread, null, 2));
});

apiRouter.delete("/threads", async (_req, res) => {
  const thread = await store.clearThreads();
  res.json({ cleared: true, thread });
});

apiRouter.get("/memory", async (_req, res) => {
  const memories = await store.listMemories();
  res.json({ memories, categories: MEMORY_CATEGORIES });
});

apiRouter.post("/memory", async (req, res, next) => {
  try {
    const { content, category, active } = req.body || {};
    const memory = await store.createMemory({ content, category, active: active !== false });
    res.status(201).json({ memory });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/memory/export", async (_req, res) => {
  const memories = await store.listMemories();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="shadow-memory.json"');
  res.send(JSON.stringify({ exportedAt: new Date().toISOString(), memories }, null, 2));
});

apiRouter.patch("/memory/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: "Invalid memory ID." });
    const memory = await store.updateMemory(req.params.id, req.body || {});
    if (!memory) return res.status(404).json({ error: "Memory item not found." });
    res.json({ memory });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete("/memory/:id", async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(400).json({ error: "Invalid memory ID." });
  const removed = await store.deleteMemory(req.params.id);
  if (!removed) return res.status(404).json({ error: "Memory item not found." });
  res.json({ deleted: true, id: req.params.id });
});

apiRouter.delete("/memory", async (_req, res) => {
  await store.clearMemories();
  res.json({ cleared: true });
});

async function prepareChatInput(req) {
  const { threadId, message, messages, memory, persona, dailyGoals } = req.body || {};
  const byokKey = sanitizeByokKey(req.get("x-ai-key") || req.get("x-openai-key") || "");
  const requestedModel = req.get("x-ai-model") || req.get("x-openai-model") || "";
  const provider = String(req.get("x-ai-provider") || "").toLowerCase();
  const resolvedPersona = resolveCompanionMode(persona).id;
  const cleanGoals = Array.isArray(dailyGoals) ? dailyGoals.slice(0, 3) : [];

  let thread = null;
  let contextMessages = [];

  if (threadId !== undefined) {
    if (!isValidId(threadId)) {
      throw Object.assign(new Error("Invalid threadId."), { status: 400 });
    }
    thread = await store.getThread(threadId);
    if (!thread) {
      throw Object.assign(new Error("Thread not found."), { status: 404 });
    }
    const cleanMsg = typeof message === "string" ? message.trim() : "";
    if (!cleanMsg) {
      throw Object.assign(new Error("Message cannot be empty."), { status: 400 });
    }
    if (cleanMsg.length > config.maxMessageChars) {
      throw Object.assign(new Error(`Message exceeds ${config.maxMessageChars} characters.`), { status: 400 });
    }
    await store.appendMessage(thread.id, "user", cleanMsg);
    contextMessages = thread.messages.slice(-config.maxContextMessages);
  } else if (Array.isArray(messages) && messages.length > 0 && messages.length <= config.maxContextMessages) {
    contextMessages = messages;
  } else if (typeof message === "string" && message.trim()) {
    contextMessages = [{ role: "user", content: message.trim().slice(0, config.maxMessageChars) }];
  } else {
    throw Object.assign(
      new Error(`Provide a threadId with message, a message string, or between 1 and ${config.maxContextMessages} messages.`),
      { status: 400 }
    );
  }

  const activeMemories = await store.getActiveMemories();
  const extraMemoryText = typeof memory === "string" ? memory : "";

  return {
    thread,
    contextMessages,
    activeMemories,
    extraMemoryText,
    persona: resolvedPersona,
    dailyGoals: cleanGoals,
    byokKey,
    requestedModel,
    provider
  };
}

apiRouter.post("/chat", chatRateLimiter, async (req, res, next) => {
  try {
    const {
      thread,
      contextMessages,
      activeMemories,
      extraMemoryText,
      persona,
      dailyGoals,
      byokKey,
      requestedModel,
      provider
    } = await prepareChatInput(req);

    const result = await generateReply({
      messages: contextMessages,
      activeMemories,
      extraMemoryText,
      persona,
      dailyGoals,
      byokKey,
      requestedModel,
      provider
    });

    let savedMessage = null;
    if (thread) {
      savedMessage = await store.appendMessage(thread.id, "assistant", result.reply);
    }

    res.json({
      reply: result.reply,
      mode: result.mode,
      model: result.model,
      persona: result.persona,
      threadId: thread ? thread.id : null,
      threadTitle: thread ? thread.title : null,
      message: savedMessage
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/chat/stream", chatRateLimiter, async (req, res) => {
  let prepared;
  try {
    prepared = await prepareChatInput(req);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message || "Invalid chat request." });
  }

  const {
    thread,
    contextMessages,
    activeMemories,
    extraMemoryText,
    persona,
    dailyGoals,
    byokKey,
    requestedModel,
    provider
  } = prepared;

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const controller = new AbortController();
  req.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const sendEvent = (event, data) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  let fullReply = "";
  let mode = byokKey ? "BYOK_CONNECTED" : isAiConnected() ? "AI_CONNECTED" : "NEEDS_KEY";
  let model = byokKey
    ? sanitizeModelName(requestedModel, config.defaultByokModel)
    : isAiConnected()
      ? config.openaiModel
      : "";

  sendEvent("start", {
    threadId: thread ? thread.id : null,
    threadTitle: thread ? thread.title : null,
    mode,
    model,
    persona
  });

  try {
    for await (const chunk of streamReply({
      messages: contextMessages,
      activeMemories,
      extraMemoryText,
      persona,
      dailyGoals,
      byokKey,
      requestedModel,
      provider,
      signal: controller.signal
    })) {
      fullReply += chunk.delta;
      mode = chunk.mode;
      model = chunk.model;
      sendEvent("delta", { text: chunk.delta });
    }

    const finalText = fullReply || "I couldn't form a reply just now.";
    let savedMessage = null;
    if (thread && !controller.signal.aborted) {
      savedMessage = await store.appendMessage(thread.id, "assistant", finalText);
    }

    sendEvent("done", {
      reply: finalText,
      mode,
      model,
      persona,
      threadId: thread ? thread.id : null,
      threadTitle: thread ? thread.title : null,
      message: savedMessage
    });
  } catch (err) {
    if (controller.signal.aborted || err?.message === "aborted") {
      if (thread && fullReply.trim()) {
        await store.appendMessage(thread.id, "assistant", fullReply.trim());
      }
    } else {
      console.error("chat_stream_error", err?.status || 500);
      sendEvent("error", {
        error: err?.message || "SHADOW couldn't reach its AI service. Check settings and try again."
      });
    }
  } finally {
    if (!res.writableEnded) res.end();
  }
});
