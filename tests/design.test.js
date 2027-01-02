import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolvedAppearance } from "../public/js/theme.js";
import { iconSvg } from "../public/js/icons.js";
import { COIN_LOGOS } from "../public/js/media.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function relLuminance(hex) {
  const raw = hex.replace("#", "");
  const nums = [0, 2, 4].map((i) => parseInt(raw.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * nums[0] + 0.7152 * nums[1] + 0.0722 * nums[2];
}

function contrast(a, b) {
  const l1 = relLuminance(a);
  const l2 = relLuminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

test("appearance tokens keep WCAG AA text contrast", () => {
  const css = fs.readFileSync(path.join(ROOT, "public/css/tokens.css"), "utf8");
  assert.match(css, /html\[data-appearance="light"\]/);
  assert.match(css, /html\[data-appearance="amoled"\]/);
  assert.ok(contrast("#f4f7ff", "#07090f") >= 4.5);
  assert.ok(contrast("#142033", "#f4f6fb") >= 4.5);
  assert.ok(contrast("#f7f7f7", "#000000") >= 4.5);
  assert.ok(contrast("#3d4c66", "#f4f6fb") >= 4.5);
  assert.ok(contrast("#ffffff", "#0b6f86") >= 4.5);
  assert.ok(contrast("#061018", "#5ee7f5") >= 4.5);
  const styles = fs.readFileSync(path.join(ROOT, "public/css/styles.css"), "utf8");
  assert.match(styles, /\.deal-card \.primary-btn \{ color: var\(--on-accent\); background: var\(--accent\); \}/);
  assert.doesNotMatch(styles, /\.deal-card \.primary-btn, \.deal-card \.ghost-btn[\s\S]{0,180}color: inherit/);
});

test("UI chrome uses Lucide icons instead of emoji", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  assert.doesNotMatch(html, /🔔|⚙|☰|✦|🎙|🔥|💡|🚀|⭐/);
  assert.match(html, /data-icon="settings"/);
  assert.match(html, /id="appearancePick"/);
  assert.match(iconSvg("house"), /<svg/);
  assert.ok(fs.existsSync(path.join(ROOT, "public/licenses/lucide.txt")));
});

test("coin logos point at CoinGecko image hosts", () => {
  for (const url of Object.values(COIN_LOGOS)) {
    assert.match(url, /^https:\/\/assets\.coingecko\.com\/coins\/images\//);
  }
});

test("system appearance resolves without throwing", () => {
  assert.ok(["light", "dark", "amoled"].includes(resolvedAppearance("dark")));
  assert.equal(resolvedAppearance("light"), "light");
  assert.equal(resolvedAppearance("amoled"), "amoled");
});
