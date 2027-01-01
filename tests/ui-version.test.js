import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CURRENT = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function stringLiterals(source) {
  const found = [];
  for (let i = 0; i < source.length; i += 1) {
    const quote = source[i];
    if (quote !== '"' && quote !== "'" && quote !== "`") continue;
    let value = "";
    i += 1;
    while (i < source.length) {
      const ch = source[i];
      if (ch === "\\") {
        value += source[i + 1] || "";
        i += 2;
        continue;
      }
      if (ch === quote) break;
      value += ch;
      i += 1;
    }
    found.push(value);
  }
  return found;
}

function isInternalString(value) {
  return /https?:\/\//i.test(value)
    || /^shadow[_-]/i.test(value)
    || /(?:^|\/)api\/v\d/i.test(value)
    || /\/v\d+(?:beta)?\//i.test(value);
}

function staleVersions(value) {
  const hits = [];
  const re = /\bv\d+(?:\.\d+){0,2}\b|\bSHADOW\s+v?\d+(?:\.\d+){0,2}\b/gi;
  let match;
  while ((match = re.exec(value))) {
    const token = match[0].replace(/^SHADOW\s+/i, "").replace(/^v/i, "");
    if (token !== CURRENT) hits.push(match[0]);
  }
  return hits;
}

test("user-facing UI mentions only the current SHADOW version", () => {
  const files = [
    path.join(ROOT, "public/index.html"),
    path.join(ROOT, "index.html"),
    path.join(ROOT, "public/manifest.json"),
    path.join(ROOT, "manifest.json"),
    ...walk(path.join(ROOT, "public/js")).filter((file) => file.endsWith(".js"))
  ];
  const problems = [];
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    if (file.endsWith(".html") || file.endsWith(".json")) {
      for (const hit of staleVersions(source)) problems.push(`${rel}: ${hit}`);
      continue;
    }
    for (const literal of stringLiterals(source)) {
      if (isInternalString(literal)) continue;
      for (const hit of staleVersions(literal)) problems.push(`${rel}: ${hit} in ${JSON.stringify(literal).slice(0, 120)}`);
    }
  }
  assert.equal(problems.length, 0, `stale user-facing versions:\n${problems.join("\n")}`);
});
