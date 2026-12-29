import test from "node:test";
import assert from "node:assert/strict";
import {
  capPerSource,
  categorizeItem,
  dedupeItems,
  filterFeed,
  pickHighlights,
  makeSummary,
  markHotItems,
  parseArxivAtom,
  parseDailyPapers,
  parseDevtoArticles,
  parseFeedXml,
  parseGithubRepos,
  parseHnHits,
  rankItems,
  stripHtml
} from "../src/services/aiFeed.js";

const SAMPLE_RSS = `<?xml version="1.0"?>
<rss><channel>
  <item>
    <title><![CDATA[OpenAI launches a new reasoning model]]></title>
    <link>https://openai.com/index/new-reasoner?utm_source=rss</link>
    <description><![CDATA[<p>The lab released a new model today. It improves planning on long tasks. Extra sentence three. Extra sentence four.</p>]]></description>
    <pubDate>Sun, 27 Dec 2026 12:00:00 GMT</pubDate>
    <category>Research</category>
  </item>
  <item>
    <title>Broken item without a link</title>
    <description>Should be skipped</description>
  </item>
</channel></rss>`;

const SAMPLE_ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>Prompt workflow guide for Claude agents</title>
    <link href="https://simonwillison.net/2026/Dec/27/prompt-guide/"/>
    <summary>A practical guide to writing better agent prompts. Use a checklist before each run.</summary>
    <updated>2026-12-27T10:00:00Z</updated>
  </entry>
</feed>`;

test("RSS parser extracts real fields and skips incomplete items", () => {
  const items = parseFeedXml(SAMPLE_RSS, { source: "OpenAI", sourceIcon: "OA", sourceKind: "lab" });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "OpenAI launches a new reasoning model");
  assert.equal(items[0].url, "https://openai.com/index/new-reasoner");
  assert.match(items[0].summary, /lab released a new model/i);
  assert.equal(items[0].source, "OpenAI");
  assert.ok(items[0].publishedAt);
});

test("Atom parser reads href links and summaries", () => {
  const items = parseFeedXml(SAMPLE_ATOM, { source: "Simon Willison", sourceIcon: "SW", sourceKind: "tips" });
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://simonwillison.net/2026/Dec/27/prompt-guide");
  assert.match(items[0].title, /Prompt workflow/i);
});

test("malformed RSS returns an empty list instead of throwing", () => {
  assert.deepEqual(parseFeedXml(""), []);
  assert.deepEqual(parseFeedXml("<rss><channel><item><title>Broken"), []);
  assert.deepEqual(parseFeedXml("<not-xml>nope"), []);
  assert.deepEqual(parseFeedXml(null), []);
});

test("JSON parsers keep only real titled items", () => {
  const tips = parseDevtoArticles([
    { title: "A useful LLM prompt pattern", url: "https://dev.to/demo/prompt", description: "Try this workflow.", published_at: "2026-12-26T00:00:00Z", tag_list: ["llm"], public_reactions_count: 12 },
    { title: "", url: "https://dev.to/skip" }
  ]);
  assert.equal(tips.length, 1);
  assert.equal(tips[0].sourceKind, "tips");

  const hn = parseHnHits({
    hits: [
      { title: "Show HN: local LLM runner", url: "https://example.com/llm", created_at: "2026-12-27T00:00:00Z", points: 88, objectID: "1" },
      { title: "A cooking recipe", url: "https://example.com/soup", created_at: "2026-12-27T00:00:00Z", points: 10, objectID: "2" }
    ]
  });
  assert.equal(hn.length, 1);
  assert.equal(hn[0].source, "Hacker News");

  const papers = parseDailyPapers([
    { title: "Scaling laws for compact transformers", publishedAt: "2026-12-22T00:00:00Z", paper: { id: "2612.00001", summary: "We study scaling.", upvotes: 14 } }
  ]);
  assert.equal(papers[0].url, "https://huggingface.co/papers/2612.00001");
  assert.equal(papers[0].forcedCategory, "models");

  const repos = parseGithubRepos({
    items: [{ full_name: "acme/llm-kit", html_url: "https://github.com/acme/llm-kit", description: "Open source LLM toolkit", pushed_at: "2026-12-27T00:00:00Z", stargazers_count: 1200, topics: ["llm"] }]
  });
  assert.equal(repos[0].forcedCategory, "tools");
  assert.match(repos[0].title, /acme\/llm-kit/);
});

test("arXiv atom papers are categorized as models", () => {
  const xml = `<feed><entry><title>Agent memory paper</title><id>http://arxiv.org/abs/2612.11111</id><summary>A new method.</summary><published>2026-12-27T00:00:00Z</published></entry></feed>`;
  const items = parseArxivAtom(xml);
  assert.equal(items.length, 1);
  assert.equal(categorizeItem(items[0]), "models");
});

test("categorization maps tips, models, tools, and breaking news", () => {
  assert.equal(categorizeItem({ title: "A prompt engineering workflow guide", summary: "How to write better prompts", sourceKind: "tips" }), "tips");
  assert.equal(categorizeItem({ title: "Claude Sonnet model release", summary: "New weights are public", source: "OpenAI" }), "models");
  assert.equal(categorizeItem({ title: "New open-source MCP SDK on GitHub", summary: "A CLI toolkit", sourceKind: "news" }), "tools");
  assert.equal(categorizeItem({ title: "Hackers are reportedly using stolen chips", summary: "A supply-chain report", sourceKind: "news" }), "breaking");
  assert.equal(categorizeItem({ title: "Regulator opens inquiry into AI lab", summary: "Officials announced a review", source: "The Verge" }), "breaking");
  assert.equal(categorizeItem({ title: "Researchers tweak training prompts to plant backdoors", summary: "A security investigation", sourceKind: "news" }), "breaking");
});

test("source caps and highlights keep the mixed feed from collapsing into one source", () => {
  const items = [
    { id: "1", source: "GitHub", category: "tools", title: "a" },
    { id: "2", source: "GitHub", category: "tools", title: "b" },
    { id: "3", source: "GitHub", category: "tools", title: "c" },
    { id: "4", source: "OpenAI", category: "breaking", title: "d" },
    { id: "5", source: "DeepMind", category: "models", title: "e" }
  ];
  assert.equal(capPerSource(items, 2).filter((item) => item.source === "GitHub").length, 2);
  const highlights = pickHighlights(items);
  assert.equal(highlights.length, 3);
  assert.equal(new Set(highlights.map((item) => item.source)).size, 3);
});

test("deduplication collapses the same URL and near-identical titles", () => {
  const ranked = rankItems([
    { title: "OpenAI launches a new reasoning model", url: "https://openai.com/index/new-reasoner?utm_source=a", summary: "One", source: "OpenAI", publishedAt: "2026-12-27T12:00:00Z", weight: 1.5 },
    { title: "OpenAI launches a new reasoning model", url: "https://openai.com/index/new-reasoner", summary: "Two", source: "TechCrunch", publishedAt: "2026-12-27T13:00:00Z", weight: 1.1 },
    { title: "Different story about chips", url: "https://example.com/chips", summary: "Chips", source: "Ars Technica", publishedAt: "2026-12-26T12:00:00Z", weight: 1 }
  ]);
  const unique = dedupeItems(ranked);
  assert.equal(unique.length, 2);
});

test("search, category filters, and limits work on ranked items", () => {
  const items = markHotItems(rankItems([
    { title: "Prompt guide for RAG", url: "https://example.com/rag", summary: "A workflow tutorial", source: "Dev.to", sourceKind: "tips", publishedAt: new Date().toISOString(), tags: ["rag"] },
    { title: "New Gemini model card", url: "https://example.com/gemini", summary: "Google released Gemini weights", source: "Google AI", publishedAt: new Date().toISOString() },
    { title: "GitHub LLM toolkit", url: "https://github.com/acme/tool", summary: "Open source SDK", source: "GitHub", sourceKind: "repo", forcedCategory: "tools", publishedAt: new Date().toISOString() }
  ]));
  assert.equal(filterFeed(items, { category: "tips" }).every((item) => item.category === "tips"), true);
  assert.equal(filterFeed(items, { q: "gemini" }).length, 1);
  assert.equal(filterFeed(items, { limit: 1 }).length, 1);
  assert.ok(items.some((item) => item.isHot));
});

test("summaries strip HTML and stay within a few sentences", () => {
  const summary = makeSummary("<p>First sentence is useful.</p><p>Second sentence adds context.</p><p>Third sentence closes it.</p><p>Fourth should drop.</p>");
  assert.equal(stripHtml("<b>Hello</b> world"), "Hello world");
  assert.match(summary, /First sentence/);
  assert.doesNotMatch(summary, /Fourth should drop/);
});
