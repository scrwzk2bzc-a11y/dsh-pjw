import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_TABLE, ROLE_IDS } from "../lib/prw-role-table.mjs";
import { authorizeDelegation, resolveModelPolicy, delegationAuditRecord, DELEGATE_ERRORS } from "../lib/prw-delegate-policy.mjs";

const allow = (callerRole, targetRole) => authorizeDelegation({ table: ROLE_TABLE, callerRole, targetRole });

test("all allowed edges pass with a stable code", () => {
  for (const [a, b] of [["lead", "pm"], ["pm", "review"], ["pm", "wh"]]) {
    const r = allow(a, b);
    assert.equal(r.allowed, true, `${a}->${b}`);
    assert.equal(r.code, "PRW_DELEGATE_ALLOWED");
    assert.equal(r.callerRole, a);
    assert.equal(r.targetRole, b);
    assert.match(r.reason, new RegExp(`${a} -> ${b}`));
  }
});

test("table-driven denial matrix covers every other pair", () => {
  const allowed = new Set(["lead->pm", "pm->review", "pm->wh"]);
  for (const a of ROLE_IDS) {
    for (const b of ROLE_IDS) {
      if (allowed.has(`${a}->${b}`)) continue;
      const r = allow(a, b);
      assert.equal(r.allowed, false, `${a}->${b} must be denied`);
      assert.ok(["PRW_DELEGATE_SELF", "PRW_DELEGATE_FORBIDDEN_TARGET", "PRW_DELEGATE_LEAF_CANNOT_DELEGATE"].includes(r.code), `${a}->${b} code=${r.code}`);
      assert.ok(r.reason.length > 0);
    }
  }
  assert.equal(allow("wh", "wh").code, DELEGATE_ERRORS.SELF);
  assert.equal(allow("wh", "review").code, DELEGATE_ERRORS.FORBIDDEN);
  assert.equal(allow("review", "wh").code, DELEGATE_ERRORS.FORBIDDEN);
  assert.equal(allow("lead", "wh").code, DELEGATE_ERRORS.FORBIDDEN);
  assert.equal(allow("lead", "lead").code, DELEGATE_ERRORS.SELF);
  assert.equal(allow("pm", "lead").code, DELEGATE_ERRORS.FORBIDDEN);
});

test("unknown target/caller and forged roles are denied", () => {
  for (const target of ["hacker", "prw-pm", "toString", "", null, undefined, 7]) {
    const r = allow("lead", target);
    assert.equal(r.allowed, false);
    assert.equal(r.code, DELEGATE_ERRORS.UNKNOWN_TARGET);
  }
  for (const caller of ["hacker", "prw-lead", "", null, undefined]) {
    const r = allow(caller, "pm");
    assert.equal(r.allowed, false);
    assert.equal(r.code, DELEGATE_ERRORS.NO_CALLER_ROLE);
  }
  assert.equal(authorizeDelegation({ table: ROLE_TABLE, callerRole: "lead", targetRole: "pm" }).allowed, true);
  assert.equal(authorizeDelegation({ table: new Map(), callerRole: "lead", targetRole: "pm" }).allowed, false);
  assert.equal(authorizeDelegation({ callerRole: "lead", targetRole: "pm" }).allowed, false);
});

test("model/budget policy is recorded as inherit without hardcoded model names", () => {
  const policy = resolveModelPolicy({ table: ROLE_TABLE, targetRole: "wh" });
  assert.equal(policy.mode, "inherit");
  assert.equal(policy.provider, null);
  assert.equal(policy.model, null);
  assert.equal(policy.reasoningEffort, null);
  assert.equal(policy.agentOptionsPassed, false);
  assert.equal(policy.agentPresetPassed, false);
  assert.deepEqual(policy.budget, { maxDelegationsPerTurn: null });
  assert.equal(policy.targetRole, "wh");
  assert.equal(resolveModelPolicy({ table: ROLE_TABLE, targetRole: "ghost" }).mode, "invalid");
  const record = delegationAuditRecord({ decision: allow("lead", "pm"), callerSessionId: "session-root", targetRole: "pm", modelPolicy: policy, childId: "session-child" });
  assert.equal(record.allowed, true);
  assert.equal(record.callerRole, "lead");
  assert.equal(record.targetRole, "pm");
  assert.equal(record.childId, "session-child");
  assert.equal(record.modelPolicy.mode, "inherit");
  assert.ok(record.at);
});

test("policy module is pure: no I/O or DSH imports", async () => {
  const fs = await import("node:fs");
  const source = fs.readFileSync(new URL("../lib/prw-delegate-policy.mjs", import.meta.url), "utf8");
  assert.ok(!/from\s+["']|require\(|fs\.|fetch\(|process\./.test(source));
  assert.equal(resolveModelPolicy({ table: ROLE_TABLE, targetRole: "review" }).mode, "inherit");
});
