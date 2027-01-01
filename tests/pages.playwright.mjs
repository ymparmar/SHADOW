import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PREFIX = "/SHADOW";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json"
};

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === PREFIX) {
    res.writeHead(302, { Location: `${PREFIX}/` });
    res.end();
    return;
  }
  if (!url.pathname.startsWith(`${PREFIX}/`)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
    return;
  }
  const rel = decodeURIComponent(url.pathname.slice(PREFIX.length + 1)) || "index.html";
  const file = path.normalize(path.join(ROOT, rel === "" ? "index.html" : rel));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(file.endsWith(path.sep) ? path.join(file, "index.html") : file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}${PREFIX}/`;

const misses = [];
const cors = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on("response", (res) => {
  if (res.status() === 404) misses.push(`${res.status()} ${res.url()}`);
});
page.on("console", (msg) => {
  const text = msg.text();
  if (/CORS|Access-Control-Allow-Origin|blocked by CORS/i.test(text)) cors.push(text);
});
page.on("pageerror", (err) => misses.push(String(err)));

try {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3200);
  await page.click("#btnOpenPi");
  await page.waitForTimeout(400);
  assert(await page.locator("#btnEnableAuto").count() === 1, "Pages shell is missing Enable full auto mode");
  assert((await page.locator("#piAutoOnboard").innerText()).includes("FULL AUTO MODE"), "Pages shell is missing auto-mode onboarding");
  await page.click('[data-pi-seg="growth"]');
  await page.waitForTimeout(300);
  const visibleInputs = await page.locator("#tab-pi input, #tab-pi textarea, #tab-pi select").evaluateAll((nodes) =>
    nodes.filter((node) => node.offsetParent !== null && !node.closest("[hidden]")).map((node) => node.id || node.tagName)
  );
  assert(visibleInputs.length === 0, `P.I. main views still show inputs: ${visibleInputs.join(", ")}`);
  assert((await page.locator("#piHabitList").innerText()).includes("detected automatically"), "Habits empty state is still manual");
  await page.click('.nav-btn[data-tab="today"]');
  await page.click('.nav-btn[data-tab="trade"]');
  await page.waitForTimeout(3500);
  await page.click("#btnMoreNav");
  await page.waitForTimeout(400);
  const pulse = await page.locator("#pulseStrip").evaluate((node) => getComputedStyle(node).display);
  assert(pulse === "none", "More opened from Trade still shows the stats bar");
  await page.click('[data-more-tab="profile"]');
  await page.waitForTimeout(800);
  assert(misses.length === 0, `Pages 404s: ${misses.join(" | ")}`);
  assert(cors.length === 0, `Pages CORS errors: ${cors.join(" | ")}`);
  console.log("pages ok");
} finally {
  await browser.close();
  server.close();
}
