import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateFeedbackInput, buildFeedbackReport, buildGitHubIssueUrl, truncateForIssue, GITHUB_ISSUES_URL } from "../lib/prw-feedback.mjs";
import { saveFeedback } from "../lib/prw-progress-api.mjs";

const valid = { type: "bug", title: "PRW sidebar broken", description: "It shows an error", steps: "Open sidebar", expected: "Progress shows", contact: "local user" };

test("feedback validation, GitHub destination and truncation", () => {
  assert.deepEqual(validateFeedbackInput(valid), []);
  assert.ok(validateFeedbackInput({ ...valid, type: "nope" }).some(x => /type/.test(x)));
  assert.ok(validateFeedbackInput({ ...valid, title: "" }).some(x => /title/.test(x)));
  assert.ok(validateFeedbackInput({ ...valid, description: "" }).some(x => /description/.test(x)));
  assert.equal(GITHUB_ISSUES_URL, "https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues");
  const url = buildGitHubIssueUrl("[PRW 反馈] test", "x".repeat(6000));
  assert.ok(url.startsWith("https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues/new?"));
  assert.ok(url.length < 20000);
  assert.match(decodeURIComponent(url), /完整反馈包/);
  assert.equal(truncateForIssue("short"), "short");
});

test("feedback report includes selected context, redacts secrets, and never auto-submits", () => {
  const rep = buildFeedbackReport({ ...valid, description: "token: secret-value", includeEnv: true, includeLogs: true, includeStatus: true }, {
    pluginVersion: "0.2.1",
    environment: { node: "24", clientUserAgent: "test-agent", token: "github_pat_SECRET" },
    projectStatus: { title: "Demo", percent: 50, freePrw: false },
    logs: [{ ts: "t", actor: "Lead", type: "issue", message: "password=hunter2" }],
  });
  assert.equal(rep.title, "[PRW 反馈] PRW sidebar broken");
  assert.match(rep.markdown, /## 环境/);
  assert.match(rep.markdown, /## 当前项目进度摘要/);
  assert.match(rep.markdown, /## 最近项目日志/);
  assert.ok(!rep.markdown.includes("secret-value"));
  assert.ok(!rep.markdown.includes("github_pat_SECRET"));
  assert.ok(!rep.markdown.includes("hunter2"));
  assert.match(rep.markdown, /生成\/保存不代表已提交/);
  const minimized = buildFeedbackReport({ ...valid, includeEnv: false, includeLogs: false, includeStatus: false }, {
    pluginVersion: "0.2.1", environment: { node: "24" }, projectStatus: { title: "Demo" }, logs: [{ message: "x" }],
  });
  assert.ok(!minimized.markdown.includes("## 环境"));
  assert.ok(!minimized.markdown.includes("## 最近项目日志"));
  assert.ok(!minimized.markdown.includes("## 当前项目进度摘要"));
});

test("saveFeedback writes local .dsh/feedback bundle and returns GitHub new-issue URL", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "prw-feedback-"));
  const tdir = path.join(ws, ".dsh", "tasks", "demo");
  fs.mkdirSync(tdir, { recursive: true });
  fs.writeFileSync(path.join(tdir, "status.json"), JSON.stringify({ title: "Demo", stage: "prw", percent: 42, blocks: [{ id: "A", state: "running", percent: 42 }], blockers: [] }), "utf8");
  fs.writeFileSync(path.join(tdir, "PROJECT-LOG.jsonl"), JSON.stringify({ ts: "2026-12-27T11:00:00+08:00", actor: "Lead", type: "issue", message: "token: secret-log-value" }) + "\n", "utf8");
  const res = saveFeedback(ws, { ...valid, projectId: "demo", sessionId: "s", client: { userAgent: "ua-test", language: "zh-CN" } }, { pluginVersion: "0.2.1", environment: { dshVersion: "0.3.0-rc.4", node: "24" } });
  assert.equal(res.ok, true);
  assert.match(res.file, /^\.dsh\/feedback\/feedback-\d{14}(?:-\d+)?\.md$/);
  assert.ok(fs.existsSync(path.join(ws, res.file)));
  assert.equal(fs.readFileSync(res.absolutePath, "utf8"), res.markdown);
  assert.match(res.markdown, /## 当前项目进度摘要/);
  assert.match(res.markdown, /"title": "Demo"/);
  assert.ok(!res.markdown.includes("secret-log-value"));
  assert.ok(res.issueUrl.startsWith("https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues/new?"));
  assert.ok(new URL(res.issueUrl).searchParams.get("title").includes("PRW 反馈"));
});
