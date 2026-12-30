import { chromium } from "playwright";

const BASE = process.env.SHADOW_URL || "http://127.0.0.1:3000";
const errors = [];

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on("pageerror", (err) => errors.push(String(err)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
if (await page.locator("#bootWake:not([hidden])").count()) {
  await page.click("#bootWake");
}

const tabs = ["today", "learn", "chat", "trade"];
for (const tab of tabs) {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await page.waitForTimeout(200);
  const active = await page.locator(`#tab-${tab}.active`).count();
  assert(active === 1, `tab ${tab} did not open`);
}

const moreItems = ["saved", "games", "learn", "news", "calendar", "deals", "freeze", "money", "me", "profile"];
for (const tab of moreItems) {
  const open = await page.locator("#moreSheet:not([hidden])").count();
  if (!open) await page.click("#btnMoreNav");
  await page.waitForSelector("#moreSheet:not([hidden])");
  await page.click(`[data-more-tab="${tab}"]`);
  await page.waitForTimeout(250);
  const active = await page.locator(`#tab-${tab}.active`).count();
  assert(active === 1, `More item ${tab} did not open`);
}

for (const theme of ["light", "dark", "amoled"]) {
  await page.evaluate((value) => {
    localStorage.setItem("shadow_appearance_v80", value);
    document.documentElement.setAttribute("data-appearance", value);
  }, theme);
  const close = page.locator("#btnSettings");
  const box = await close.boundingBox();
  assert(box && box.width >= 24 && box.height >= 24, `settings control too small in ${theme}`);
  const color = await close.evaluate((node) => getComputedStyle(node).color);
  assert(color && color !== "rgba(0, 0, 0, 0)", `settings control has no color in ${theme}`);
}

await page.click('.nav-btn[data-tab="learn"]');
await page.click('[data-learn-open="books"]');
await page.waitForTimeout(1500);
const first = page.locator("[data-book-id]").first();
if (await first.count()) {
  const id = await first.getAttribute("data-book-id");
  const title = await first.locator("strong").innerText();
  await first.click();
  await page.waitForTimeout(300);
  const opened = await page.locator("#bookDetail h2").innerText();
  assert(opened === title, `opened ${opened} after tapping ${title} (${id})`);
  await page.evaluate(() => window.ShadowBack());
}

await page.click('.nav-btn[data-tab="learn"]');
await page.click('[data-learn-open="videos"]');
await page.waitForTimeout(2000);
const play = page.locator("[data-video-play]").first();
if (await play.count()) {
  const id = await play.getAttribute("data-video-play");
  const title = await play.locator("xpath=ancestor::article").locator("strong").innerText();
  await play.click();
  await page.waitForTimeout(300);
  const frameTitle = await page.locator("#videoStage iframe").getAttribute("title");
  assert(frameTitle === title, `video player opened ${frameTitle}, expected ${title} (${id})`);
}

const back = await page.evaluate(() => window.ShadowBack());
assert(back === true, "Back should close the video overlay");

const ignored = errors.filter((text) => !/favicon|404|Failed to load resource|net::ERR|github/i.test(text));
assert(ignored.length === 0, `console errors: ${ignored.slice(0, 5).join(" | ")}`);

await browser.close();
console.log("smoke ok");
