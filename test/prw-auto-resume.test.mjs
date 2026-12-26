import test from "node:test";
import assert from "node:assert/strict";
import { isTimeoutFailure, createResumeLimiter, autoResumePrompt } from "../lib/prw-auto-resume.mjs";
import { installAutoResume } from "../index.js";

test("timeout classification catches request timeout errors only", () => {
  assert.equal(isTimeoutFailure("request timed out"), true);
  assert.equal(isTimeoutFailure({ message: "request timed out" }), true);
  assert.equal(isTimeoutFailure({ code: "ETIMEDOUT" }), true);
  assert.equal(isTimeoutFailure({ error: { message: "响应超时" } }), true);
  assert.equal(isTimeoutFailure({ message: "invalid api key" }), false);
  assert.equal(isTimeoutFailure({ status: 429, message: "rate limited" }), false);
  assert.equal(isTimeoutFailure(null), false);
});

test("resume limiter allows 3 per agent per 10 minutes then blocks; resets after window", () => {
  let t = 0;
  const lim = createResumeLimiter({ now: () => t });
  assert.equal(lim.allow("a"), true);
  assert.equal(lim.allow("a"), true);
  assert.equal(lim.allow("a"), true);
  assert.equal(lim.allow("a"), false);
  assert.equal(lim.allow("b"), true);
  t = 10 * 60 * 1000 + 1;
  assert.equal(lim.allow("a"), true);
  lim.reset("a");
  assert.equal(lim.count("a"), 0);
});

test("agent/error timeout triggers immediate followup after idle, capped and ignores non-timeout", async () => {
  const handlers = {};
  const ctx = {
    on(name, fn) { handlers[name] = fn; },
    effect(fn) { return fn(); },
  };
  installAutoResume(ctx);
  const calls = [];
  const agent = { id: "a", whenIdle: async () => {}, followup(msg) { calls.push(msg); } };
  handlers["agent/error"]({ agent, turn: 1, step: 1, error: { message: "request timed out" } });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(calls.length, 1);
  assert.match(calls[0].content[0].text, /PRW 自动拉起/);
  assert.equal(calls[0].source.kind, "prw-auto-resume");
  handlers["agent/error"]({ agent, turn: 2, step: 1, error: { code: "ETIMEDOUT" } });
  await new Promise(r => setTimeout(r, 0));
  handlers["agent/error"]({ agent, turn: 3, step: 1, error: { message: "timeout" } });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(calls.length, 3);
  handlers["agent/error"]({ agent, turn: 4, step: 1, error: { message: "timeout" } });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(calls.length, 3);
  handlers["agent/error"]({ agent, turn: 5, step: 1, error: { message: "invalid api key" } });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(calls.length, 3);
});
