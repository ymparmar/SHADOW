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
await page.waitForTimeout(2400);
assert(await page.locator("#bootWake").evaluate((node) => node.hidden && getComputedStyle(node).display === "none"), "boot sequence stayed on screen");
assert(await page.locator("#bootWake").evaluate((node) => getComputedStyle(node).pointerEvents === "none"), "boot sequence still blocks taps");

async function assertOnlyTab(tab) {
  const state = await page.evaluate((name) => {
    const panels = [...document.querySelectorAll(".tab-panel")];
    const visible = panels.filter((panel) => getComputedStyle(panel).display !== "none").map((panel) => panel.dataset.tab);
    const stage = document.querySelector(".stage-wrap").getBoundingClientRect();
    const panel = document.querySelector(`#tab-${name}`);
    const box = panel.getBoundingClientRect();
    return {
      visible,
      covers: box.top < stage.bottom && box.height > 40 && getComputedStyle(panel).display !== "none"
    };
  }, tab);
  assert(state.visible.length === 1 && state.visible[0] === tab, `expected only ${tab}, saw ${state.visible.join(",")}`);
  assert(state.covers, `${tab} content is not on screen`);
  const pulse = await page.locator("#pulseStrip").evaluate((node) => getComputedStyle(node).display);
  const pulseAllowed = tab === "today" || tab === "trade";
  assert(pulseAllowed ? pulse !== "none" : pulse === "none", `pulse strip visibility wrong on ${tab}`);
  assert(await page.locator("#updateBanner").evaluate((node) => node.hidden || getComputedStyle(node).display === "none"), "update banner is covering the tab");
}

const tabs = ["today", "learn", "chat", "trade"];
for (const tab of tabs) {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await page.waitForTimeout(200);
  const active = await page.locator(`#tab-${tab}.active`).count();
  assert(active === 1, `tab ${tab} did not open`);
  await assertOnlyTab(tab);
}

await page.click('.nav-btn[data-tab="today"]');
const commandFit = await page.evaluate(() => {
  const input = document.querySelector("#commandInput");
  const go = document.querySelector("#commandForm .primary-btn");
  const ir = input.getBoundingClientRect();
  const gr = go.getBoundingClientRect();
  return { overlap: ir.right > gr.left + 0.5, placeholder: input.placeholder, width: ir.width };
});
assert(!commandFit.overlap, "command placeholder runs under the Go button");
assert(commandFit.placeholder.length <= 18, "command placeholder is too long for the phone field");

const moreItems = ["saved", "games", "learn", "news", "calendar", "important", "reminders", "notes", "deals", "freeze", "money", "me", "profile"];
for (const tab of moreItems) {
  const open = await page.locator("#moreSheet:not([hidden])").count();
  if (!open) await page.click("#btnMoreNav");
  await page.waitForSelector("#moreSheet:not([hidden])");
  await page.click(`[data-more-tab="${tab}"]`);
  await page.waitForTimeout(250);
  const active = await page.locator(`#tab-${tab}.active`).count();
  assert(active === 1, `More item ${tab} did not open`);
  await assertOnlyTab(tab);
  assert(await page.locator("#moreSheet").evaluate((node) => node.hidden), "More sheet stayed open over the tab");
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
