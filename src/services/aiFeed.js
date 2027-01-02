const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 SHADOW-AI-Feed/7.4";
const FETCH_MS = 9_000;
const CACHE_MS = 8 * 60_000;
const MAX_AGE_MS = 90 * 24 * 60 * 60_000;
const CATEGORIES = new Set(["all", "breaking", "tips", "models", "tools"]);

const TIP_WORDS = [
  "prompt", "workflow", "tutorial", "guide", "how to", "how-to", "tips", "tip ",
  "cheat sheet", "walkthrough", "best practice", "recipe", "playbook", "pattern"
];
const MODEL_WORDS = [
  "gpt-", "gpt ", "claude", "gemini", "llama", "mistral", "grok", "deepseek",
  "qwen", "model release", "new model", "open weights", "open-weight", "weights",
  "arxiv", "paper", "checkpoint", "foundation model", "sora", "o3", "o4", "sonnet",
  "opus", "haiku", "flash", "reasoning model"
];
const TOOL_WORDS = [
  "github", "open source", "open-source", "sdk", "library", "cli", "mcp",
  "plugin", "framework", "toolkit", "repo", "npm", "hugging face", "ollama",
  "langchain", "llama.cpp", "vllm"
];
const BREAKING_WORDS = [
  "launch", "launches", "announces", "announced", "unveils", "releases",
  "released", "introducing", "breaking", "acquires", "acquisition", "raises",
  "ban", "outage", "partnership"
];
const AI_WORDS = [
  "ai", "llm", "gpt", "claude", "gemini", "openai", "anthropic", "model",
  "machine learning", "neural", "prompt", "agent", "deepmind", "hugging face",
  "transformer", "diffusion", "rag", "inference"
];

const LAB_SOURCES = new Set([
  "OpenAI", "Google DeepMind", "Google AI", "Hugging Face", "NVIDIA", "GitHub Blog"
]);

let cache = { at: 0, payload: null };

export function decodeXml(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&nbsp;|&#160;/gi, " ")
    .trim();
}

export function stripHtml(value) {
  return decodeXml(String(value || ""))
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function makeSummary(value, maxChars = 280) {
  const text = stripHtml(value);
  if (!text) return "";
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
  let out = "";
  for (const sentence of sentences.slice(0, 3)) {
    const next = `${out} ${sentence}`.trim();
    if (next.length > maxChars && out) break;
    out = next;
    if (out.length >= maxChars) break;
  }
  if (out.length > maxChars) out = `${out.slice(0, maxChars - 1).trim()}…`;
  return out;
}

function inner(block, tag) {
  const match = String(block || "").match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1] : "";
}

function atomLink(block) {
  const href = String(block || "").match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i);
  if (href) return decodeXml(href[1]);
  return decodeXml(inner(block, "link") || inner(block, "id"));
}

function parseDate(value) {
  const raw = decodeXml(value);
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function hashId(value) {
  const text = String(value || "");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `ai_${(hash >>> 0).toString(16)}`;
}

export function normalizeUrl(url) {
  try {
    const parsed = new URL(String(url || "").trim());
    parsed.hash = "";
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"].forEach((key) => {
      parsed.searchParams.delete(key);
    });
    let href = parsed.toString();
    if (href.endsWith("/")) href = href.slice(0, -1);
    return href;
  } catch {
    return String(url || "").trim();
  }
}

export function normalizeTitle(title) {
  return stripHtml(title).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function hasTerm(hay, term) {
  const word = String(term || "").toLowerCase().trim();
  if (!word) return false;
  if (word.length <= 4 || word.includes(" ") || word.includes("-") || word.includes(".")) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(hay);
  }
  return hay.includes(word);
}

function looksAiRelated(text) {
  const hay = ` ${String(text || "").toLowerCase()} `;
  return AI_WORDS.some((word) => hasTerm(hay, word));
}

export function categorizeItem(item) {
  if (item?.forcedCategory && CATEGORIES.has(item.forcedCategory) && item.forcedCategory !== "all") {
    return item.forcedCategory;
  }
  const hay = `${item?.title || ""} ${item?.summary || ""} ${(item?.tags || []).join(" ")} ${item?.source || ""}`.toLowerCase();
  const tipHit = TIP_WORDS.some((word) => hasTerm(hay, word));
  const modelHit = MODEL_WORDS.some((word) => hasTerm(hay, word));
  const toolHit = TOOL_WORDS.some((word) => hasTerm(hay, word));
  if (item?.sourceKind === "paper") return "models";
  if (item?.sourceKind === "repo") return "tools";
  if (item?.sourceKind === "tips") return "tips";
  if (tipHit && item?.sourceKind !== "news" && item?.sourceKind !== "lab") return "tips";
  if (/\b(release[sd]?|launch(?:es|ed)?|introducing|new model|open weights|model card)\b/.test(hay) && modelHit) {
    return "models";
  }
  if (modelHit && (hay.includes("paper") || hay.includes("arxiv") || hay.includes("benchmark"))) return "models";
  if (toolHit && !modelHit) return "tools";
  return "breaking";
}

export function parseFeedXml(xml, sourceMeta = {}) {
  const source = String(xml || "");
  if (!source.trim()) return [];
  const items = [];
  const rssBlocks = source.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const atomBlocks = source.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  const blocks = rssBlocks.length ? rssBlocks : atomBlocks;
  for (const block of blocks) {
    try {
      const title = stripHtml(inner(block, "title"));
      const url = normalizeUrl(rssBlocks.length ? decodeXml(inner(block, "link") || inner(block, "guid")) : atomLink(block));
      if (!title || !url || !/^https?:\/\//i.test(url)) continue;
      const summary = makeSummary(
        inner(block, "description") || inner(block, "summary") || inner(block, "content") || inner(block, "content:encoded")
      );
      const publishedAt = parseDate(inner(block, "pubDate") || inner(block, "published") || inner(block, "updated") || inner(block, "dc:date"));
      const tags = [...block.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi)]
        .map((match) => stripHtml(match[1]))
        .filter(Boolean)
        .slice(0, 6);
      items.push({
        title,
        summary,
        url,
        source: sourceMeta.source || "Feed",
        sourceIcon: sourceMeta.sourceIcon || "AI",
        sourceKind: sourceMeta.sourceKind || "news",
        publishedAt,
        tags,
        weight: Number(sourceMeta.weight || 1)
      });
    } catch {
      // Skip a single malformed block and keep the rest of the feed.
    }
  }
  return items;
}

export function parseDevtoArticles(rows, sourceMeta = {}) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const title = stripHtml(row?.title);
    const url = normalizeUrl(row?.url || row?.canonical_url);
    if (!title || !url) return [];
    return [{
      title,
      summary: makeSummary(row?.description || row?.readable_publish_date || ""),
      url,
      source: sourceMeta.source || "Dev.to",
      sourceIcon: sourceMeta.sourceIcon || "DEV",
      sourceKind: "tips",
      publishedAt: parseDate(row?.published_at || row?.created_at),
      tags: Array.isArray(row?.tag_list) ? row.tag_list.slice(0, 6) : [],
      popularity: Number(row?.public_reactions_count || row?.positive_reactions_count || 0),
      weight: Number(sourceMeta.weight || 1.1)
    }];
  });
}

export function parseHnHits(payload, sourceMeta = {}) {
  const hits = Array.isArray(payload?.hits) ? payload.hits : [];
  return hits.flatMap((hit) => {
    const title = stripHtml(hit?.title);
    if (!title || !looksAiRelated(`${title} ${hit?.story_text || ""}`)) return [];
    const url = normalizeUrl(hit?.url || (hit?.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ""));
    if (!url) return [];
    return [{
      title,
      summary: makeSummary(hit?.story_text || `${hit.points || 0} points on Hacker News`),
      url,
      source: sourceMeta.source || "Hacker News",
      sourceIcon: sourceMeta.sourceIcon || "HN",
      sourceKind: "community",
      publishedAt: parseDate(hit?.created_at),
      tags: ["hacker-news"],
      popularity: Number(hit?.points || 0),
      weight: Number(sourceMeta.weight || 1.15)
    }];
  });
}

export function parseDailyPapers(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const paper = row?.paper || {};
    const title = stripHtml(row?.title || paper.title);
    const id = String(paper.id || "").trim();
    const url = normalizeUrl(id ? `https://huggingface.co/papers/${id}` : "");
    if (!title || !url) return [];
    return [{
      title,
      summary: makeSummary(row?.summary || paper.summary || ""),
      url,
      source: "Hugging Face Papers",
      sourceIcon: "HF",
      sourceKind: "paper",
      forcedCategory: "models",
      publishedAt: parseDate(row?.publishedAt || paper.publishedAt || paper.submittedOnDailyAt),
      tags: ["paper", "huggingface"],
      popularity: Number(paper.upvotes || 0),
      weight: 1.35
    }];
  });
}

export function parseGithubRepos(payload) {
  const rows = Array.isArray(payload?.items) ? payload.items : [];
  return rows.flatMap((row) => {
    const title = stripHtml(row?.full_name || row?.name);
    const url = normalizeUrl(row?.html_url);
    if (!title || !url) return [];
    const description = stripHtml(row?.description || "");
    return [{
      title: description ? `${title} — ${description}` : title,
      summary: makeSummary(description || `${title} is a recently updated public AI repository.`),
      url,
      source: "GitHub",
      sourceIcon: "GH",
      sourceKind: "repo",
      forcedCategory: "tools",
      publishedAt: parseDate(row?.pushed_at || row?.updated_at),
      tags: Array.isArray(row?.topics) ? row.topics.slice(0, 6) : ["github"],
      popularity: Number(row?.stargazers_count || 0),
      weight: 1.2
    }];
  });
}

export function parseArxivAtom(xml) {
  return parseFeedXml(xml, {
    source: "arXiv",
    sourceIcon: "arX",
    sourceKind: "paper",
    weight: 1.25
  }).map((item) => ({
    ...item,
    forcedCategory: "models",
    tags: [...new Set([...(item.tags || []), "arxiv", "paper"])]
  }));
}

function hoursAgo(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return 24 * 40;
  return Math.max(0, (Date.now() - ms) / 36e5);
}

export function scoreItem(item) {
  const ageHours = hoursAgo(item.publishedAt);
  let freshness = Math.max(0, 48 - Math.min(ageHours, 48)) * 1.6 + Math.max(0, 14 - Math.min(ageHours / 24, 14)) * 2;
  if (item.sourceKind === "repo") freshness *= 0.28;
  const lab = LAB_SOURCES.has(item.source) ? 22 : 0;
  const popularityCap = item.sourceKind === "repo" ? 10 : 16;
  const popularity = Math.min(popularityCap, Math.log10(1 + Number(item.popularity || 0)) * 4);
  const breakingHay = `${item.title} ${item.summary}`.toLowerCase();
  const breaking = BREAKING_WORDS.some((word) => hasTerm(breakingHay, word)) ? 10 : 0;
  const paperBoost = item.sourceKind === "paper" ? 12 : 0;
  const weight = Number(item.weight || 1) * 10;
  return Math.round((freshness + lab + popularity + breaking + paperBoost + weight) * 10) / 10;
}

export function dedupeItems(items) {
  const byUrl = new Map();
  const byTitle = new Map();
  const kept = [];
  for (const item of items) {
    const urlKey = normalizeUrl(item.url);
    const titleKey = normalizeTitle(item.title);
    if (!urlKey || !titleKey) continue;
    const existing = byUrl.get(urlKey) || (titleKey.length > 18 ? byTitle.get(titleKey) : null);
    if (existing) {
      if ((item.score || 0) > (existing.score || 0)) {
        Object.assign(existing, item, { id: existing.id });
      }
      continue;
    }
    const next = { ...item, url: urlKey };
    byUrl.set(urlKey, next);
    if (titleKey.length > 18) byTitle.set(titleKey, next);
    kept.push(next);
  }
  return kept;
}

function isRecentEnough(item) {
  const ms = Date.parse(item.publishedAt || "");
  if (!Number.isFinite(ms)) return true;
  return Date.now() - ms <= MAX_AGE_MS;
}

export function rankItems(items) {
  return [...items]
    .map((item) => {
      const category = categorizeItem(item);
      const score = scoreItem({ ...item, category });
      return {
        ...item,
        id: item.id || hashId(item.url || item.title),
        category,
        score,
        importance: score
      };
    })
    .sort((a, b) => b.score - a.score || String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
}

export function capPerSource(items, maxPerSource = 6) {
  const counts = new Map();
  return items.filter((item) => {
    const key = item.source || "Feed";
    const next = (counts.get(key) || 0) + 1;
    counts.set(key, next);
    return next <= maxPerSource;
  });
}

export function pickHighlights(items) {
  const preferred = items.filter((item) => item.category === "breaking" || item.category === "models" || item.sourceKind === "lab");
  const pool = preferred.length >= 3 ? preferred : items;
  const picks = [];
  for (const item of pool) {
    if (picks.length >= 3) break;
    if (picks.some((row) => row.source === item.source)) continue;
    picks.push(item);
  }
  for (const item of items) {
    if (picks.length >= 3) break;
    if (!picks.some((row) => row.id === item.id)) picks.push(item);
  }
  return picks.slice(0, 3);
}

export function markHotItems(items) {
  const hotIds = new Set(
    items
      .filter((item) => hoursAgo(item.publishedAt) <= 72 && item.sourceKind !== "repo")
      .slice(0, 8)
      .map((item) => item.id)
  );
  return items.map((item) => ({
    ...item,
    isHot: hotIds.has(item.id) || (item.score >= 78 && hoursAgo(item.publishedAt) <= 48 && item.sourceKind !== "repo")
  }));
}

export function filterFeed(items, { category = "all", q = "", limit = 40 } = {}) {
  const cat = CATEGORIES.has(category) ? category : "all";
  const query = String(q || "").trim().toLowerCase();
  const max = Math.min(80, Math.max(1, Number(limit) || 40));
  return items
    .filter((item) => (cat === "all" ? true : item.category === cat))
    .filter((item) => {
      if (!query) return true;
      const hay = `${item.title} ${item.summary} ${item.source} ${(item.tags || []).join(" ")} ${item.category}`.toLowerCase();
      return hay.includes(query);
    })
    .slice(0, max);
}

function publicItem(item) {
  return {
    id: item.id,
    title: item.title,
    summary: item.summary || "",
    url: item.url,
    source: item.source,
    sourceIcon: item.sourceIcon || "AI",
    category: item.category,
    publishedAt: item.publishedAt,
    score: item.score,
    importance: item.importance,
    tags: item.tags || [],
    isHot: Boolean(item.isHot)
  };
}

async function fetchText(url, { accept = "*/*", headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: accept, ...headers },
      signal: controller.signal,
      redirect: "follow"
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, headers = {}) {
  const text = await fetchText(url, { accept: "application/json, */*", headers });
  return JSON.parse(text);
}

function recentGithubQuery() {
  const since = new Date(Date.now() - 21 * 24 * 60 * 60_000).toISOString().slice(0, 10);
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(`topic:ai pushed:>${since}`)}&sort=stars&order=desc&per_page=15`;
}

function hnRecentUrl(query) {
  const week = Math.floor(Date.now() / 1000) - 7 * 24 * 60 * 60;
  return `https://hn.algolia.com/api/v1/search?tags=story&query=${encodeURIComponent(query)}&hitsPerPage=20&numericFilters=${encodeURIComponent(`created_at_i>${week}`)}`;
}

export const AI_FEED_SOURCES = [
  {
    id: "openai",
    source: "OpenAI",
    sourceIcon: "OA",
    sourceKind: "lab",
    weight: 1.5,
    load: async () => parseFeedXml(await fetchText("https://openai.com/news/rss.xml", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "OpenAI", sourceIcon: "OA", sourceKind: "lab", weight: 1.5
    }).slice(0, 18)
  },
  {
    id: "deepmind",
    source: "Google DeepMind",
    sourceIcon: "DM",
    sourceKind: "lab",
    weight: 1.45,
    load: async () => parseFeedXml(await fetchText("https://deepmind.google/blog/rss.xml", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "Google DeepMind", sourceIcon: "DM", sourceKind: "lab", weight: 1.45
    }).slice(0, 12)
  },
  {
    id: "google-ai",
    source: "Google AI",
    sourceIcon: "G",
    sourceKind: "lab",
    weight: 1.35,
    load: async () => parseFeedXml(await fetchText("https://blog.google/technology/ai/rss/", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "Google AI", sourceIcon: "G", sourceKind: "lab", weight: 1.35
    }).slice(0, 12)
  },
  {
    id: "hf-blog",
    source: "Hugging Face",
    sourceIcon: "HF",
    sourceKind: "lab",
    weight: 1.3,
    load: async () => parseFeedXml(await fetchText("https://huggingface.co/blog/feed.xml", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "Hugging Face", sourceIcon: "HF", sourceKind: "lab", weight: 1.3
    }).slice(0, 12)
  },
  {
    id: "techcrunch",
    source: "TechCrunch",
    sourceIcon: "TC",
    sourceKind: "news",
    weight: 1.2,
    load: async () => parseFeedXml(await fetchText("https://techcrunch.com/category/artificial-intelligence/feed/", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "TechCrunch", sourceIcon: "TC", sourceKind: "news", weight: 1.2
    }).slice(0, 12)
  },
  {
    id: "verge",
    source: "The Verge",
    sourceIcon: "VG",
    sourceKind: "news",
    weight: 1.15,
    load: async () => parseFeedXml(await fetchText("https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", { accept: "application/atom+xml, application/xml, text/xml" }), {
      source: "The Verge", sourceIcon: "VG", sourceKind: "news", weight: 1.15
    }).slice(0, 10)
  },
  {
    id: "mit-tr",
    source: "MIT Tech Review",
    sourceIcon: "MIT",
    sourceKind: "news",
    weight: 1.2,
    load: async () => parseFeedXml(await fetchText("https://www.technologyreview.com/topic/artificial-intelligence/feed", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "MIT Tech Review", sourceIcon: "MIT", sourceKind: "news", weight: 1.2
    }).slice(0, 10)
  },
  {
    id: "ars",
    source: "Ars Technica",
    sourceIcon: "AR",
    sourceKind: "news",
    weight: 1.1,
    load: async () => parseFeedXml(await fetchText("https://arstechnica.com/ai/feed/", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "Ars Technica", sourceIcon: "AR", sourceKind: "news", weight: 1.1
    }).slice(0, 10)
  },
  {
    id: "decoder",
    source: "The Decoder",
    sourceIcon: "TD",
    sourceKind: "news",
    weight: 1.15,
    load: async () => parseFeedXml(await fetchText("https://the-decoder.com/feed/", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "The Decoder", sourceIcon: "TD", sourceKind: "news", weight: 1.15
    }).slice(0, 10)
  },
  {
    id: "nvidia",
    source: "NVIDIA",
    sourceIcon: "NV",
    sourceKind: "lab",
    weight: 1.15,
    load: async () => parseFeedXml(await fetchText("https://blogs.nvidia.com/blog/category/generative-ai/feed/", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "NVIDIA", sourceIcon: "NV", sourceKind: "lab", weight: 1.15
    }).slice(0, 8)
  },
  {
    id: "simon",
    source: "Simon Willison",
    sourceIcon: "SW",
    sourceKind: "tips",
    weight: 1.2,
    load: async () => parseFeedXml(await fetchText("https://simonwillison.net/atom/everything/", { accept: "application/atom+xml, application/xml, text/xml" }), {
      source: "Simon Willison", sourceIcon: "SW", sourceKind: "tips", weight: 1.2
    }).filter((item) => looksAiRelated(`${item.title} ${item.summary}`)).slice(0, 12)
  },
  {
    id: "devto-prompts",
    source: "Dev.to Prompts",
    sourceIcon: "DEV",
    sourceKind: "tips",
    weight: 1.2,
    load: async () => parseDevtoArticles(await fetchJson("https://dev.to/api/articles?tag=promptengineering&per_page=15"), {
      source: "Dev.to Prompts", sourceIcon: "DEV", weight: 1.2
    }).filter((item) => looksAiRelated(`${item.title} ${item.summary}`)).slice(0, 12)
  },
  {
    id: "devto-llm",
    source: "Dev.to LLM",
    sourceIcon: "DEV",
    sourceKind: "tips",
    weight: 1.1,
    load: async () => parseDevtoArticles(await fetchJson("https://dev.to/api/articles?tag=llm&top=7"), {
      source: "Dev.to LLM", sourceIcon: "DEV", weight: 1.1
    }).filter((item) => looksAiRelated(`${item.title} ${item.summary}`)).slice(0, 10)
  },
  {
    id: "latent-space",
    source: "Latent Space",
    sourceIcon: "LS",
    sourceKind: "tips",
    weight: 1.15,
    load: async () => parseFeedXml(await fetchText("https://www.latent.space/feed", { accept: "application/rss+xml, application/xml, text/xml" }), {
      source: "Latent Space", sourceIcon: "LS", sourceKind: "tips", weight: 1.15
    }).filter((item) => looksAiRelated(`${item.title} ${item.summary}`)).slice(0, 10)
  },
  {
    id: "hn",
    source: "Hacker News",
    sourceIcon: "HN",
    sourceKind: "community",
    weight: 1.15,
    load: async () => {
      const queries = ["AI", "LLM", "Claude"];
      const pages = await Promise.allSettled(queries.map((query) => fetchJson(hnRecentUrl(query))));
      const hits = [];
      for (const page of pages) {
        if (page.status === "fulfilled") hits.push(...parseHnHits(page.value));
      }
      return hits;
    }
  },
  {
    id: "hf-papers",
    source: "Hugging Face Papers",
    sourceIcon: "HF",
    sourceKind: "paper",
    weight: 1.35,
    load: async () => parseDailyPapers(await fetchJson("https://huggingface.co/api/daily_papers")).slice(0, 16)
  },
  {
    id: "arxiv",
    source: "arXiv",
    sourceIcon: "arX",
    sourceKind: "paper",
    weight: 1.25,
    load: async () => parseArxivAtom(await fetchText(
      "https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.CL+OR+cat:cs.LG&sortBy=submittedDate&sortOrder=descending&max_results=16",
      { accept: "application/atom+xml, application/xml, text/xml" }
    )).slice(0, 16)
  },
  {
    id: "github",
    source: "GitHub",
    sourceIcon: "GH",
    sourceKind: "repo",
    weight: 1.2,
    load: async () => parseGithubRepos(await fetchJson(recentGithubQuery(), {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    })).slice(0, 15)
  }
];

async function collectLiveItems() {
  const settled = await Promise.allSettled(AI_FEED_SOURCES.map((source) => source.load()));
  const items = [];
  const errors = [];
  let sourcesActive = 0;
  settled.forEach((result, index) => {
    const source = AI_FEED_SOURCES[index];
    if (result.status === "fulfilled" && Array.isArray(result.value) && result.value.length) {
      sourcesActive += 1;
      items.push(...result.value.filter(isRecentEnough));
    } else {
      const reason = result.status === "rejected" ? (result.reason?.message || "failed") : "empty";
      errors.push({ source: source.source, reason });
    }
  });
  const ranked = markHotItems(capPerSource(rankItems(dedupeItems(items)), 6));
  return { items: ranked, sourcesActive, errors };
}

export async function getAiFeed({ category = "all", q = "", limit = 40, refresh = false } = {}) {
  const now = Date.now();
  if (!refresh && cache.payload && now - cache.at < CACHE_MS) {
    const filtered = filterFeed(cache.payload.items, { category, q, limit });
    return {
      ...cache.payload,
      items: filtered.map(publicItem),
      highlights: cache.payload.highlights,
      category: CATEGORIES.has(category) ? category : "all",
      query: String(q || ""),
      limit: Math.min(80, Math.max(1, Number(limit) || 40)),
      cached: true
    };
  }

  const live = await collectLiveItems();
  const highlights = pickHighlights(live.items);
  const payload = {
    ok: live.items.length > 0,
    items: live.items,
    highlights: highlights.map(publicItem),
    sourcesActive: live.sourcesActive,
    sourcesTried: AI_FEED_SOURCES.length,
    errors: live.errors,
    fetchedAt: new Date().toISOString(),
    cached: false
  };
  cache = { at: now, payload };
  const filtered = filterFeed(payload.items, { category, q, limit });
  return {
    ...payload,
    items: filtered.map(publicItem),
    category: CATEGORIES.has(category) ? category : "all",
    query: String(q || ""),
    limit: Math.min(80, Math.max(1, Number(limit) || 40))
  };
}

export function resetAiFeedCache() {
  cache = { at: 0, payload: null };
}
