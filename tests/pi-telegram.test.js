import test from "node:test";
import assert from "node:assert/strict";
import {
  allowLiveUpdate,
  escapeTelegramHtml,
  formatPiTelegram,
  retryDelayMs,
  sanitizeBotToken,
  scoreBar,
  telegramCommand
} from "../public/js/pi-telegram.js";

test("formatter escapes life text and draws score bars only from real scores", () => {
  assert.equal(escapeTelegramHtml("A < B & C"), "A &lt; B &amp; C");
  assert.equal(scoreBar(null), "collecting");
  assert.equal(scoreBar(100), "▰▰▰▰▰▰▰▰▰▰ 100");
  const html = formatPiTelegram({
    title: "Morning brief",
    doing: "Home <recorded>",
    should: "Wind down at 22:45",
    scores: { sleep: 70, focus: null, movement: 40, balance: 55 },
    lines: ["Sleep 430 min"]
  });
  assert.match(html, /<b>Morning brief<\/b>/);
  assert.match(html, /Home &lt;recorded&gt;/);
  assert.match(html, /Focus collecting/);
  assert.match(html, /Sleep ▰▰▰▰▰▰▰▱▱▱ 70/);
  assert.doesNotMatch(html, /fake/i);
});

test("live updates wait 30 minutes and respect quiet hours unless important", () => {
  const now = 1_000_000;
  assert.equal(allowLiveUpdate({ now, lastAt: now - 10 * 60 * 1000 }).ok, false);
  assert.equal(allowLiveUpdate({ now, lastAt: now - 31 * 60 * 1000 }).ok, true);
  assert.equal(allowLiveUpdate({ now, quiet: true }).reason, "quiet");
  assert.equal(allowLiveUpdate({ now, quiet: true, important: true }).ok, true);
  assert.equal(allowLiveUpdate({ now, lastAt: now - 1000, important: true }).ok, true);
});

test("retry delay honors retry_after and otherwise backs off", () => {
  assert.equal(retryDelayMs(0, 7), 7000);
  assert.equal(retryDelayMs(0), 2000);
  assert.equal(retryDelayMs(3), 16000);
  assert.ok(retryDelayMs(12) <= 15 * 60 * 1000);
});

test("bot token and commands stay strict", () => {
  assert.equal(sanitizeBotToken("123456789:AAExampleTokenValue_123456"), "123456789:AAExampleTokenValue_123456");
  assert.equal(sanitizeBotToken("not-a-token"), "");
  assert.equal(telegramCommand("/now"), "now");
  assert.equal(telegramCommand("meri neend kaisi rahi"), "sleep");
  assert.equal(telegramCommand("hello"), "");
});
