import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("automatic P.I. UI shows confidence and research notes exist", () => {
  const pi = fs.readFileSync(new URL("../public/js/pi.js", import.meta.url), "utf8");
  const research = fs.readFileSync(new URL("../docs/pi-auto-research.md", import.meta.url), "utf8");
  assert.match(pi, /confidence/);
  assert.match(pi, /Health Connect/);
  assert.match(research, /SleepSegmentEvent/);
  assert.match(research, /https:\/\/developers.google.com\/location-context\/sleep/);
  assert.match(research, /StudentLife/);
  assert.match(research, /DBSCAN/);
});
