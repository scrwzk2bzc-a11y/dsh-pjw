import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendLog, readLog, readStatus, summarize, renderProgressHtml, redactSecrets, validateStatus } from "../lib/prw-progress.mjs";

const validStatus = {
  title: "PRW first project",
  stage: "prw",
  percent: 40,
  current: "building progress module",
  next: "write tests",
  updated: "2026-12-26T20:00:00+08:00",
  blocks: [
    { id: "A", state: "done", percent: 100, owner: "PM" },
    { id: "B", state: "running", percent: 30, owner: "PM" },
  ],
  blockers: [],
};
function tempDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "prw-progress-"));
  fs.writeFileSync(path.join(d, "status.json"), JSON.stringify(validStatus), "utf8");
  return d;
}

test("redactSecrets hides common credentials before logging", () => {
  const s = redactSecrets("Authorization: Bearer abc.def password=hunter2 github_pat_abc123 token: secret");
  assert.ok(!s.includes("hunter2"));
  assert.ok(!s.includes("abc.def"));
  assert.ok(!s.includes("github_pat_abc123"));
});

test("appendLog appends JSONL with +08:00 timestamp and redacts", () => {
  const d = tempDir();
  const a = appendLog(d, { actor: "Lead", type: "stage", message: "token: secret123", evidence: "docs/" });
  const b = appendLog(d, { actor: "PM", type: "task", message: "task started" });
  assert.match(a.ts, /\+08:00$/);
  assert.match(b.ts, /\+08:00$/);
  assert.equal(a.message, "token: [REDACTED]");
  const log = readLog(d);
  assert.equal(log.length, 2);
  assert.equal(log[0].actor, "Lead");
  assert.equal(log[1].type, "task");
});

test("invalid log type is rejected; existing log not overwritten", () => {
  const d = tempDir();
  appendLog(d, { actor: "Lead", type: "project", message: "start" });
  assert.throws(() => appendLog(d, { actor: "Lead", type: "nope", message: "x" }), /type must be/);
  assert.equal(readLog(d).length, 1);
});

test("status validation and summary counts", () => {
  const d = tempDir();
  assert.deepEqual(validateStatus(validStatus), []);
  appendLog(d, { actor: "Lead", type: "decision", message: "choose plan" });
  appendLog(d, { actor: "Review", type: "review", message: "score 88", data: { score: 88 } });
  const s = summarize(d);
  assert.equal(s.stage, "prw");
  assert.equal(s.percent, 40);
  assert.equal(s.logCount, 2);
  assert.equal(s.countsByType.review, 1);
  assert.equal(s.latestLog.type, "review");
  assert.equal(readStatus(d).title, "PRW first project");
});

test("renderProgressHtml escapes values and shows logs/progress", () => {
  const html = renderProgressHtml({ ...validStatus, title: "<script>alert(1)</script>" }, [{ ts: "t", actor: "Lead", type: "stage", message: "<b>x</b>" }]);
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("width:40%"));
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
});
