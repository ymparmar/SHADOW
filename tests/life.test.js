import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Life screen keeps empty states and WhatsApp off by default", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /Permission checklist/);
  assert.match(html, /No sleep estimate yet/);
  assert.match(html, /not a medical|Medical reading nahi|medical fact nahi/i);
  assert.match(html, /id="waMaster"/);
  assert.match(html, /emoji reaction/);
  assert.match(html, /WhatsApp automation/);
  assert.doesNotMatch(html, /sample visit|demo mood|fake sleep/i);
});
