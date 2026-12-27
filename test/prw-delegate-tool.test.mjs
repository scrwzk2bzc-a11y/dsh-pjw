import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROLE_TABLE } from "../lib/prw-role-table.mjs";
import { createRoleIdentityStore } from "../lib/prw-role-identity.mjs";
import { createDelegateTool, installRoleToolkit, PrwDelegationError, DELEGATE_TOOL_NAME } from "../lib/prw-delegate-tool.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "prw-delegate-"));
function setup({ start } = {}) {
  const file = path.join(tmp(), "store.json");
  const store = createRoleIdentityStore({ file, validRoles: new Set(ROLE_TABLE.keys()) });
  const calls = { start: [], registered: [], info: [], warn: [] };
  const ctx = {
    subagents: { async startActivation(spec) { calls.start.push({ spec, roleAtStart: store.lookup(spec.childId) }); if (start) return start(spec); return { childId: spec.childId, name: "agent-1", messageId: "m1", result: new Promise(() => {}), dispose: async () => {} }; } },
    tools: { register(def) { calls.registered.push(def); return () => { calls.disposed = true; }; } },
    logger: { info(m) { calls.info.push(String(m)); }, warn(m) { calls.warn.push(String(m)); } },
  };
  const agents = { lead: { id: "session-root" }, pm: { id: "session-pm" }, review: { id: "session-review" }, wh: { id: "session-wh" }, plain: { id: "session-plain" } };
  const roles = new Map([[agents.lead, "lead"], [agents.pm, "pm"], [agents.review, "review"], [agents.wh, "wh"]]);
  const roleOf = (agent) => roles.get(agent) ?? null;
  const { definition, audit } = createDelegateTool(ctx, { store, roleOf, logger: ctx.logger });
  const run = (agent, args = { role: "pm", task: "do the thing", label: "pm-one" }) => definition.execute(args, { agent, signal: new AbortController().signal });
  return { file, store, ctx, calls, agents, definition, audit, run };
}

test("tool schema is model-facing with role enumeration and wait/direct-parent guidance", () => {
  const { definition } = setup();
  assert.equal(definition.name, DELEGATE_TOOL_NAME);
  assert.equal(definition.name, "prw_delegate");
  assert.deepEqual(definition.parameters.required, ["role", "task"]);
  assert.deepEqual(definition.parameters.properties.role.enum, ["pm", "review", "wh"]);
  assert.equal(definition.parameters.additionalProperties, false);
  assert.match(definition.description, /wait_agent/);
  assert.match(definition.description, /direct parent/);
  assert.match(definition.description, /not upgraded|no guaranteed delivery/);
  const rendered = definition.output.render({}, { childId: "session-c", role: "pm", name: "agent-1", status: "started" });
  assert.ok(rendered[0].text.includes("session-c") && rendered[0].text.includes("prw_delegate") === false && rendered[0].text.includes("wait_agent"));
  assert.equal(typeof definition.execute, "function");
});

test("allowed delegations reserve identity BEFORE startActivation and never pass agentPreset/agentOptions/maxDepth", async () => {
  for (const [callerKey, args] of [["lead", { role: "pm", task: "plan it", label: "pm-one" }], ["pm", { role: "review", task: "review it", label: "rev" }], ["pm", { role: "wh", task: "run it" }]]) {
    const s = setup();
    const result = await s.run(s.agents[callerKey], args);
    assert.equal(s.calls.start.length, 1);
    const { spec, roleAtStart } = s.calls.start[0];
    assert.equal(result.status, "started");
    assert.equal(result.role, args.role);
    assert.equal(result.childId, spec.childId);
    assert.match(result.childId, /^session-/);
    assert.equal(roleAtStart.found, true, "durable record exists before the child is started");
    assert.equal(roleAtStart.role, args.role);
    assert.equal(roleAtStart.record.status, "reserved");
    assert.equal(roleAtStart.record.parentSessionId, s.agents[callerKey].id);
    assert.equal(spec.provider, "spawn");
    assert.equal(spec.delivery, "parent");
    assert.equal(spec.parent, s.agents[callerKey]);
    assert.equal("agentPreset" in spec, false);
    assert.equal("agentOptions" in spec, false);
    assert.equal("maxDepth" in spec, false);
    assert.deepEqual(spec.prompt, [{ type: "text", text: args.task }]);
    assert.equal(spec.label, args.label ?? `prw-${args.role}`);
    assert.equal(s.store.lookup(result.childId).record.status, "started");
    const ok = s.audit.find((r) => r.allowed && r.phase === "started");
    assert.equal(ok.callerRole, callerKey);
    assert.equal(ok.targetRole, args.role);
    assert.equal(ok.childId, result.childId);
    assert.equal(ok.modelPolicy.mode, "inherit");
    assert.equal(ok.modelPolicy.agentPresetPassed, false);
    assert.equal(ok.modelPolicy.agentOptionsPassed, false);
  }
});

test("every forbidden caller/target is denied before reserve or startActivation", async () => {
  const cases = [
    ["lead", { role: "wh", task: "x" }, "PRW_DELEGATE_FORBIDDEN_TARGET"],
    ["pm", { role: "pm", task: "x" }, "PRW_DELEGATE_SELF"],
    ["pm", { role: "hacker", task: "x" }, "PRW_DELEGATE_UNKNOWN_TARGET_ROLE"],
    ["pm", { role: "lead", task: "x" }, "PRW_DELEGATE_FORBIDDEN_TARGET"],
    ["pm", { role: "pm", task: "x" }, "PRW_DELEGATE_SELF"],
    ["wh", { role: "review", task: "x" }, "PRW_DELEGATE_FORBIDDEN_TARGET"],
    ["review", { role: "wh", task: "x" }, "PRW_DELEGATE_FORBIDDEN_TARGET"],
    ["wh", { role: "wh", task: "x" }, "PRW_DELEGATE_SELF"],
    ["plain", { role: "pm", task: "x" }, "PRW_DELEGATE_UNKNOWN_CALLER_ROLE"],
    [null, { role: "pm", task: "x" }, "PRW_DELEGATE_UNKNOWN_CALLER_ROLE"],
  ];
  for (const [callerKey, args, expected] of cases) {
    const s = setup();
    await assert.rejects(s.run(callerKey ? s.agents[callerKey] : undefined, args), (error) => error instanceof PrwDelegationError && error.code === expected, `${callerKey}->${args.role}`);
    assert.equal(s.calls.start.length, 0, `${callerKey}->${args.role}: no child started`);
    assert.equal(Object.keys(s.store.dump().records).length, 0, `${callerKey}->${args.role}: nothing reserved`);
    assert.equal(fs.existsSync(s.file), false, `${callerKey}->${args.role}: store not written`);
    const denial = s.audit.at(-1);
    assert.equal(denial.allowed, false);
    assert.equal(denial.code, expected);
    assert.ok(denial.callerRole !== undefined && denial.targetRole !== undefined && denial.reason);
  }
  const s = setup();
  await assert.rejects(s.definition.execute({ role: "pm", task: "x" }, { signal: new AbortController().signal }), (error) => error.code === "PRW_DELEGATE_UNKNOWN_CALLER_ROLE");
  assert.equal(s.calls.start.length, 0);
});

test("bad task/label are rejected before any reservation or start", async () => {
  const s = setup();
  for (const args of [{ role: "pm", task: "   " }, { role: "pm", task: "" }, { role: "pm" }, { role: "pm", task: 7 }, { role: "pm", task: "ok", label: "x".repeat(130) }]) {
    await assert.rejects(s.run(s.agents.lead, args));
  }
  assert.equal(s.calls.start.length, 0);
  assert.equal(fs.existsSync(s.file), false);
});

test("startActivation failure marks the reserved identity failed and propagates the real error", async () => {
  const crash = Object.assign(new Error("capacity reached"), { code: "ACTIVATION_LIMIT_REACHED" });
  const s = setup({ start: async () => { throw crash; } });
  await assert.rejects(s.run(s.agents.lead), (error) => error === crash);
  assert.equal(s.calls.start.length, 1);
  const records = Object.values(s.store.dump().records);
  assert.equal(records.length, 1);
  assert.equal(records[0].role, "pm");
  assert.equal(records[0].status, "failed");
  assert.match(records[0].failure, /ACTIVATION_LIMIT_REACHED/);
  assert.ok(s.audit.some((r) => r.allowed && r.phase === "start" && r.code === "ACTIVATION_LIMIT_REACHED"));
});

test("installRoleToolkit registers in the preset-scope context and returns a disposer", () => {
  const s = setup();
  const handle = installRoleToolkit(s.ctx, { store: s.store, roleOf: (agent) => agent === s.agents.lead ? "lead" : null, logger: s.ctx.logger });
  assert.equal(s.calls.registered.length, 1);
  assert.equal(s.calls.registered[0].name, "prw_delegate");
  assert.equal(s.calls.registered[0], handle.definition);
  handle.dispose();
  assert.equal(s.calls.disposed, true);
  assert.equal(handle.audit.length, 0);
});
