import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function workflowCommitScript() {
  const yaml = fs.readFileSync(path.join(ROOT, ".github/workflows/learn-refresh.yml"), "utf8");
  const match = yaml.match(/- name: Commit refreshed snapshot\n\s+run: \|\n([\s\S]*?)(?=\n\S|$)/);
  assert.ok(match, "workflow commit step is missing");
  return match[1]
    .split("\n")
    .map((line) => line.replace(/^ {10}/, ""))
    .join("\n")
    .trim();
}

function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

test("learn refresh commit step stages only the two snapshot files", () => {
  const script = workflowCommitScript();
  assert.match(script, /git add -f -- data\/learn-snapshot\.json public\/data\/learn-snapshot\.json/);
  assert.doesNotMatch(script, /git add data\/learn-snapshot\.json/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadow-learn-commit-"));
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), "shadow-learn-remote-"));
  try {
    git(remote, ["init", "--bare"]);
    git(dir, ["init", "-b", "main"]);
    git(dir, ["config", "user.name", "test"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    fs.copyFileSync(path.join(ROOT, ".gitignore"), path.join(dir, ".gitignore"));
    fs.mkdirSync(path.join(dir, "data"));
    fs.mkdirSync(path.join(dir, "public", "data"), { recursive: true });
    fs.writeFileSync(path.join(dir, "data", "learn-snapshot.json"), "{\"generatedAt\":\"old\"}\n");
    fs.writeFileSync(path.join(dir, "public", "data", "learn-snapshot.json"), "{\"generatedAt\":\"old\"}\n");
    fs.writeFileSync(path.join(dir, "data", "store.json"), "{\"secret\":true}\n");
    git(dir, ["add", ".gitignore"]);
    git(dir, ["commit", "-m", "seed"]);
    git(dir, ["remote", "add", "origin", remote]);
    git(dir, ["push", "-u", "origin", "main"]);

    fs.writeFileSync(path.join(dir, "data", "learn-snapshot.json"), "{\"generatedAt\":\"new\"}\n");
    fs.writeFileSync(path.join(dir, "public", "data", "learn-snapshot.json"), "{\"generatedAt\":\"new\"}\n");
    fs.writeFileSync(path.join(dir, "data", "store.json"), "{\"secret\":false}\n");

    execFileSync("bash", ["-lc", script], { cwd: dir, encoding: "utf8" });

    const committed = git(dir, ["show", "--pretty=", "--name-only", "HEAD"]).split("\n").filter(Boolean).sort();
    assert.deepEqual(committed, ["data/learn-snapshot.json", "public/data/learn-snapshot.json"]);
    assert.equal(git(dir, ["check-ignore", "data/store.json"]), "data/store.json");
    assert.equal(git(dir, ["ls-files", "data/store.json"]), "");
    const pushed = git(remote, ["show", "--pretty=", "--name-only", "main"]).split("\n").filter(Boolean).sort();
    assert.deepEqual(pushed, ["data/learn-snapshot.json", "public/data/learn-snapshot.json"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(remote, { recursive: true, force: true });
  }
});
