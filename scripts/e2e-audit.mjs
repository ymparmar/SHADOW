import { chromium } from "playwright";

const BASE = process.env.SHADOW_URL || "http://127.0.0.1:3000";
const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 }
];

function fail(list, msg) {
  list.push(msg);
}

async function auditViewport(browser, vp) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  page.on("pageerror", (err) => fail(errors, `pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") fail(errors, `console: ${msg.text()}`);
  });

  await page.goto(BASE, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1500);

  const tap = await page.evaluate(() => getComputedStyle(document.body).webkitTapHighlightColor || getComputedStyle(document.documentElement).webkitTapHighlightColor);
  const starTap = await page.evaluate(() => {
    const btn = document.querySelector(".nav-btn");
    return btn ? getComputedStyle(btn).webkitTapHighlightColor : "";
  });
  if (!String(starTap).includes("0") && starTap !== "transparent" && starTap !== "rgba(0, 0, 0, 0)") {
    // Chromium may report transparent as rgba(0, 0, 0, 0)
    if (starTap && starTap !== "rgba(0, 0, 0, 0)") fail(errors, `tap highlight not transparent: ${starTap}`);
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) fail(errors, `horizontal overflow ${overflow}px`);

  const tabs = ["chat", "trade", "freeze", "money", "profile"];
  for (const tab of tabs) {
    await page.click(`.nav-btn[data-tab="${tab}"]`);
    await page.waitForTimeout(400);
    const active = await page.locator(`#tab-${tab}.active`).count();
    if (!active) fail(errors, `tab ${tab} did not activate`);
    const tabOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (tabOverflow > 1) fail(errors, `overflow on ${tab}: ${tabOverflow}px`);
  }

  await page.click('.nav-btn[data-tab="trade"]');
  await page.waitForTimeout(3500);
  const priceText = await page.locator("#coinList").innerText();
  if (!/\$|₹/.test(priceText) || /No prices yet/.test(priceText)) fail(errors, `live prices missing: ${priceText.slice(0, 80)}`);
  const chartMeta = await page.locator("#chartMeta").innerText();
  if (!/real candles|₹|\$/.test(chartMeta)) fail(errors, `chart not live: ${chartMeta}`);
  const coinTheme = await page.evaluate(() => {
    const row = document.querySelector(".coin-row");
    if (!row) return { missing: true };
    const style = getComputedStyle(row);
    const name = row.querySelector("strong");
    const price = row.querySelector(".coin-price");
    const badge = row.querySelector(".chg-badge");
    return {
      bg: style.backgroundColor,
      color: style.color,
      name: name ? getComputedStyle(name).color : "",
      price: price ? getComputedStyle(price).color : "",
      badgeBg: badge ? getComputedStyle(badge).backgroundColor : "",
      badgeColor: badge ? getComputedStyle(badge).color : ""
    };
  });
  if (coinTheme.missing) fail(errors, "coin rows missing");
  const bg = String(coinTheme.bg || "");
  if (!/rgba?\(\s*15,\s*19,\s*32/.test(bg) && !/rgb\(\s*15,\s*19,\s*32/.test(bg)) {
    fail(errors, `coin row background is not dark obsidian: ${bg}`);
  }
  if (!/rgb\(\s*255,\s*255,\s*255\s*\)/.test(String(coinTheme.name)) || !/rgb\(\s*255,\s*255,\s*255\s*\)/.test(String(coinTheme.price))) {
    fail(errors, `coin names/prices are not white: ${JSON.stringify(coinTheme)}`);
  }
  const candlePaint = await page.evaluate(() => {
    const canvas = document.querySelector("#priceChart");
    if (!canvas) return { green: 0, red: 0 };
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    const data = ctx.getImageData(0, 0, width, height).data;
    let green = 0;
    let red = 0;
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (g > 140 && r < 90 && b < 140) green += 1;
      if (r > 180 && g < 160 && b < 170) red += 1;
    }
    return { green, red };
  });
  if (candlePaint.green + candlePaint.red < 20) fail(errors, `candlesticks not painted: ${JSON.stringify(candlePaint)}`);
  const heartbeat = await page.locator("#botHeartbeat").innerText();
  if (!/LAST SCAN/i.test(heartbeat) || !/BOT STATUS/i.test(heartbeat)) fail(errors, `bot heartbeat missing: ${heartbeat}`);

  await page.click("#btnOpenStrategy");
  if (!(await page.locator("#strategySheet").isVisible())) fail(errors, "strategy sheet did not open");
  await page.click("#strategySheet [data-close-sheet]");

  await page.click("#btnOpenAlerts");
  if (!(await page.locator("#alertSheet").isVisible())) fail(errors, "alert sheet did not open");
  await page.click("#alertSheet [data-close-sheet]");

  const autoAlreadyOn = await page.locator("#autoTradeToggle.on").count();
  if (!autoAlreadyOn) await page.click("#autoTradeToggle");
  const autoOn = await page.locator("#autoTradeToggle.on").count();
  if (!autoOn) fail(errors, "auto-trade toggle did not turn on");
  await page.click("#autoTradeToggle");
  await page.click("#autoTradeToggle");

  await page.click('.nav-btn[data-tab="freeze"]');
  await page.click("#btnOpenFreezeSheet");
  if (!(await page.locator("#freezeSheet").isVisible())) fail(errors, "freeze sheet did not open");
  await page.fill("#freezeTitle", "Audit reminder");
  await page.click("#btnAddFreeze");
  await page.waitForTimeout(300);
  const freezeList = await page.locator("#freezeList").innerText();
  if (!/Audit reminder/.test(freezeList)) fail(errors, "freeze reminder not saved");

  await page.click('.nav-btn[data-tab="money"]');
  await page.click("#btnIncomeSheet");
  if (!(await page.locator("#cashSheet").isVisible())) fail(errors, "cash sheet did not open");
  await page.fill("#cashAmount", "250");
  await page.fill("#cashCategory", "Audit");
  await page.click("#btnAddCash");
  await page.waitForTimeout(200);
  const cash = await page.locator("#cashList").innerText();
  if (!/Audit/.test(cash)) fail(errors, "cashflow entry missing");
  const report = await page.locator("#monthReportStats").innerText();
  if (!/MONTH SPENT/i.test(report) || !/TX COUNT/i.test(report)) fail(errors, `monthly report missing: ${report}`);
  if (!(await page.locator("#btnEnableUpiTracker").count())) fail(errors, "Auto-UPI button missing");

  await page.click("#btnOpenUpiSheet");
  await page.fill("#upiId", "audit@upi");
  await page.fill("#upiAmount", "99");
  await page.click("#btnMakeUpi");
  const upi = await page.locator("#upiLinkBox").innerText();
  if (!/upi:\/\/pay/.test(upi)) fail(errors, "UPI link not generated");
  await page.click("#upiSheet [data-close-sheet]");

  await page.click("#btnTimerToggle");
  const timerLabel = await page.locator("#btnTimerToggle").innerText();
  if (!/Pause/.test(timerLabel)) fail(errors, "focus timer did not start");
  await page.click("#btnTimerToggle");

  await page.click('.nav-btn[data-tab="profile"]');
  await page.click("#btnTestAi");
  await page.waitForTimeout(400);
  const aiResult = await page.locator("#aiTestResult").innerText();
  if (!/key|Connection|failed|Add a free/i.test(aiResult)) fail(errors, `AI test button silent: ${aiResult}`);

  await page.click("#btnOpenExchangeSheet");
  if (!(await page.locator("#exchangeSheet").isVisible())) fail(errors, "exchange sheet did not open");
  await page.click("#exchangeSheet [data-close-sheet]");

  await page.click('.nav-btn[data-tab="chat"]');
  await page.fill("#chatInput", "hello");
  await page.click("#btnSend");
  await page.waitForTimeout(600);
  const chat = await page.locator("#messagesList").innerText();
  if (!/Profile → AI Engine|Add a free/i.test(chat)) fail(errors, `chat without key was not honest: ${chat.slice(0, 120)}`);

  const dead = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("button")];
    return buttons.filter((b) => !b.disabled && b.offsetParent !== null).length;
  });
  if (dead < 10) fail(errors, "too few visible buttons");

  await page.close();
  return { vp: vp.name, errors, tap, starTap };
}

const browser = await chromium.launch({ headless: true });
const results = [];
for (const vp of viewports) results.push(await auditViewport(browser, vp));
await browser.close();

let failed = false;
for (const result of results) {
  console.log(`\n== ${result.vp} == tap=${result.starTap}`);
  if (result.errors.length) {
    failed = true;
    for (const err of result.errors) console.log(" -", err);
  } else {
    console.log(" PASS");
  }
}
if (failed) process.exit(1);
console.log("\nE2E audit passed");
