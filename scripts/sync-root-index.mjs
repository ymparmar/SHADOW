import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "public", "index.html");
const TARGET = path.join(ROOT, "index.html");

export function rewriteRootIndex(html) {
  return html.replace(/\b(href|src)="([^"]+)"/g, (match, attr, value) => {
    const ref = value.trim();
    if (!ref || ref.startsWith("#") || ref.startsWith("public/") || /^(https?:|data:|mailto:|javascript:)/i.test(ref)) {
      return match;
    }
    return `${attr}="public/${ref}"`;
  });
}

export function generatedRootIndex(sourceHtml = fs.readFileSync(SOURCE, "utf8")) {
  return rewriteRootIndex(sourceHtml);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const check = process.argv.includes("--check");
  const generated = generatedRootIndex();
  if (check) {
    const current = fs.readFileSync(TARGET, "utf8");
    if (current !== generated) {
      console.error("index.html differs from public/index.html. Run node scripts/sync-root-index.mjs");
      process.exit(1);
    }
    console.log("root index.html matches public/index.html");
  } else {
    fs.writeFileSync(TARGET, generated);
    console.log("wrote index.html from public/index.html");
  }
}
