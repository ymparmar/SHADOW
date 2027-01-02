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
const threadMisses = [];
page.on("response", (res) => {
  if (res.status() === 404 && /\/api\/threads\//.test(res.url())) threadMisses.push(res.url());
});

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
await page.waitForTimeout(2400);
assert(await page.locator("#bootWake").evaluate((node) => node.hidden && getComputedStyle(node).display === "none"), "boot sequence stayed on screen");
assert(await page.locator("#bootWake").evaluate((node) => getComputedStyle(node).pointerEvents === "none"), "boot sequence still blocks taps");

async function assertNavPinned(label) {
  const metrics = await page.evaluate(() => {
    const nav = document.querySelector(".bottom-nav").getBoundingClientRect();
    const active = [...document.querySelectorAll(".nav-btn.active")].map((btn) => btn.dataset.tab || btn.id);
    return {
      bottom: nav.bottom,
      top: nav.top,
      height: window.innerHeight,
      active
    };
  });
  assert(Math.abs(metrics.bottom - metrics.height) <= 1, `${label}: nav bottom ${metrics.bottom} != viewport ${metrics.height}`);
  assert(metrics.active.length === 1, `${label}: expected one active tab, saw ${metrics.active.join(",")}`);
}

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
  await assertNavPinned(tab);
}

async function assertPersonaPillsVisible(label) {
  const report = await page.evaluate(() => {
    const bar = document.querySelector("#personaBar");
    const panel = document.querySelector("#chatPanel");
    const nav = document.querySelector(".bottom-nav");
    const barBox = bar.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    const navBox = nav.getBoundingClientRect();
    return [...document.querySelectorAll(".persona-pill")].map((btn) => {
      const box = btn.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const topHit = document.elementFromPoint(cx, box.top + 2);
      const bottomHit = document.elementFromPoint(cx, box.bottom - 2);
      return {
        text: btn.textContent.trim(),
        height: box.height,
        width: box.width,
        inBar: box.top >= barBox.top - 0.5 && box.bottom <= barBox.bottom + 0.5 && box.left >= barBox.left - 0.5 && box.right <= Math.min(barBox.right, window.innerWidth) + 0.5,
        inPanel: box.top >= panelBox.top - 0.5 && box.bottom <= panelBox.bottom + 0.5,
        aboveNav: box.bottom <= navBox.top + 0.5,
        inViewport: box.top >= -0.5 && box.bottom <= window.innerHeight + 0.5 && box.left >= -0.5 && box.right <= window.innerWidth + 0.5,
        topHittable: topHit === btn || btn.contains(topHit),
        bottomHittable: bottomHit === btn || btn.contains(bottomHit),
        clipBar: +(box.bottom - barBox.bottom).toFixed(2)
      };
    });
  });
  assert(report.length === 4, `${label}: expected 4 Chat mode buttons, saw ${report.length}`);
  for (const pill of report) {
    assert(pill.width >= 40 && pill.height >= 40, `${label}: ${pill.text} is too small (${pill.width}x${pill.height})`);
    assert(pill.inBar, `${label}: ${pill.text} is clipped by the mode bar (${pill.clipBar}px)`);
    assert(pill.inPanel && pill.aboveNav && pill.inViewport, `${label}: ${pill.text} is not fully on screen`);
    assert(pill.topHittable && pill.bottomHittable, `${label}: ${pill.text} edges are covered or clipped`);
  }
}

await page.click('.nav-btn[data-tab="chat"]');
await page.waitForTimeout(250);
await assertPersonaPillsVisible("390x844");
for (const [width, height] of [[360, 800], [360, 844], [430, 844], [430, 932]]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(200);
  await page.click('.nav-btn[data-tab="chat"]');
  await page.waitForTimeout(200);
  await assertPersonaPillsVisible(`${width}x${height}`);
}
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);

async function assertNewsMetaStacked(label) {
  const open = await page.locator("#moreSheet:not([hidden])").count();
  if (!open) await page.click("#btnMoreNav");
  await page.waitForSelector("#moreSheet:not([hidden])");
  await page.click('[data-more-tab="news"]');
  await page.waitForTimeout(1200);
  const layout = await page.evaluate(() => {
    const card = document.querySelector("#newsDigestList .news-card");
    if (!card) return { missing: true };
    const meta = card.querySelector("small");
    const title = card.querySelector("strong");
    if (!meta || !title) return { missing: true };
    const metaBox = meta.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    return {
      missing: false,
      stacked: titleBox.top >= metaBox.bottom - 0.5,
      metaDisplay: getComputedStyle(meta).display,
      titleDisplay: getComputedStyle(title).display
    };
  });
  assert(!layout.missing, `${label}: news card meta or headline missing`);
  assert(layout.stacked, `${label}: headline starts on the same line as the source and time`);
  assert(layout.metaDisplay === "block" && layout.titleDisplay === "block", `${label}: news meta and headline are not block lines`);
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932]]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(200);
  await assertNewsMetaStacked(`${width}x${height}`);
}
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);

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

await page.fill("#commandInput", "meri neend kaisi rahi is hafte");
await page.click("#commandForm .primary-btn");
await page.waitForTimeout(500);
const todayReply = page.locator("#todayReply");
assert(await todayReply.isVisible(), "Today command did not show a visible reply");
assert((await todayReply.innerText()).trim().length > 12, "Today reply card was empty");
await page.click("#btnTodayReplyClose");

const moreItems = ["saved", "games", "learn", "news", "calendar", "important", "jobs", "reminders", "notes", "deals", "freeze", "money", "pi", "me", "profile"];
for (const tab of moreItems) {
  const open = await page.locator("#moreSheet:not([hidden])").count();
  if (!open) await page.click("#btnMoreNav");
  await page.waitForSelector("#moreSheet:not([hidden])");
  await page.click(`[data-more-tab="${tab}"]`);
  await page.waitForTimeout(250);
  const active = await page.locator(`#tab-${tab}.active`).count();
  assert(active === 1, `More item ${tab} did not open`);
  await assertOnlyTab(tab);
  await assertNavPinned(`more:${tab}`);
  assert(await page.locator("#moreSheet").evaluate((node) => node.hidden), "More sheet stayed open over the tab");
}

await page.click('.nav-btn[data-tab="today"]');
await page.fill("#commandInput", "add reminder to call Rahul at 6 pm");
await page.click("#commandForm .primary-btn");
await page.waitForTimeout(400);
await assertOnlyTab("reminders");
await assertNavPinned("after reminder command");
assert((await page.locator(".nav-btn.active").getAttribute("id")) === "btnMoreNav", "reminder command should leave only More active");

await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(2400);
await assertNavPinned("after reload");

for (const tab of ["today", "learn", "chat", "trade"]) {
  await page.click("#btnMoreNav");
  await page.waitForSelector("#moreSheet:not([hidden])");
  const stacked = await page.evaluate(() => {
    const nav = document.querySelector(".bottom-nav").getBoundingClientRect();
    const sheet = document.querySelector("#moreSheet").getBoundingClientRect();
    return { sheetBottom: sheet.bottom, navTop: nav.top, navBottom: nav.bottom, height: window.innerHeight };
  });
  assert(stacked.sheetBottom <= stacked.navTop + 1, "More page overlaps the bottom nav");
  assert(Math.abs(stacked.navBottom - stacked.height) <= 1, "nav left the viewport while More was open");
  if (tab === "trade" || tab === "today") {
    const pulse = await page.locator("#pulseStrip").evaluate((node) => getComputedStyle(node).display);
    assert(pulse === "none", `pulse strip stayed visible while More was open from ${tab}`);
  }
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await page.waitForTimeout(200);
  assert(await page.locator("#moreSheet").evaluate((node) => node.hidden), `More stayed open after tapping ${tab}`);
  await assertOnlyTab(tab);
  await assertNavPinned(`more-close:${tab}`);
}

await page.click('.nav-btn[data-tab="today"]');
await page.click("#btnOpenPi");
await page.waitForTimeout(250);
await assertOnlyTab("pi");
assert((await page.locator("#piCards").innerText()).includes("no insight yet"), "P.I. empty state missing");
await page.click('[data-pi-seg="analysis"]');
assert((await page.locator("#piAnalysisBody").innerText()).includes("Not enough data yet"), "analysis empty state missing");
await page.click('[data-pi-seg="growth"]');
assert((await page.locator("#piGrowth").innerText()).includes("Personal Growth") || (await page.locator("#piGrowthSetup").count()) === 1, "growth setup missing");

await page.click("#btnMoreNav");
await page.click('[data-more-tab="me"]');
await page.waitForTimeout(300);
assert(await page.locator("#lifePermissionList .deal-card").count() === 7, "permission checklist is incomplete");
assert((await page.locator("#lifePermissionList").innerText()).includes("Health Connect"), "Health Connect permission row missing");
assert(await page.locator("#lifeWhatsApp").count() === 1, "WhatsApp auto-reply settings missing");
assert(await page.locator("#waMaster").evaluate((node) => !node.classList.contains("on")), "WhatsApp master switch should start off");
assert((await page.locator("#lifeUsage").innerText()).includes("No usage yet"), "usage empty state missing");
await page.click("#btnMoreNav");
await page.click('[data-more-tab="profile"]');
await page.waitForTimeout(300);
assert(threadMisses.length === 0, `thread 404s: ${threadMisses.join(" | ")}`);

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

const ignored = errors.filter((text) => !/favicon|404|Failed to load resource|net::ERR|github|Report Only|Content Security Policy/i.test(text));
assert(ignored.length === 0, `console errors: ${ignored.slice(0, 5).join(" | ")}`);

await browser.close();
console.log("smoke ok");
