import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function localRefs(html) {
  const refs = [];
  const re = /\b(?:href|src)=["']([^"']+)["']/gi;
  let match;
  while ((match = re.exec(html))) {
    const value = match[1].trim();
    if (!value || value.startsWith("#") || /^(https?:|data:|mailto:|javascript:)/i.test(value)) continue;
    refs.push(value.split("?")[0].split("#")[0]);
  }
  return refs;
}

function missingAssets(htmlPath, baseDir) {
  const html = fs.readFileSync(htmlPath, "utf8");
  return localRefs(html).filter((ref) => !fs.existsSync(path.resolve(baseDir, ref)));
}

test("root index.html local assets resolve from the repository root", () => {
  const missing = missingAssets(path.join(ROOT, "index.html"), ROOT);
  assert.equal(missing.length, 0, `root index.html missing assets: ${missing.join(", ")}`);
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /href="public\/css\/styles\.css"/);
  assert.match(html, /src="public\/js\/app\.js"/);
  assert.match(html, /src="public\/icons\/icon-192\.png"/);
});

test("root index.html is generated from public/index.html", async () => {
  const { generatedRootIndex } = await import("../scripts/sync-root-index.mjs");
  const generated = generatedRootIndex();
  const root = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.equal(root, generated);
  assert.match(root, /id="btnEnableAuto"/);
  assert.match(root, /Habits are detected automatically after 3 days/);
});

test("public index.html local assets resolve from the public folder", () => {
  const missing = missingAssets(path.join(ROOT, "public/index.html"), path.join(ROOT, "public"));
  assert.equal(missing.length, 0, `public/index.html missing assets: ${missing.join(", ")}`);
});
