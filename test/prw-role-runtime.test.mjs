import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROLE_TABLE, getRole } from "../lib/prw-role-table.mjs";
import { createRoleIdentityStore } from "../lib/prw-role-identity.mjs";
import { installRoleRuntime, roleOfAgent, RoleAssemblyError, ROLE_SECTION_NAME, FAULT_POINTS } from "../lib/prw-role-runtime.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "prw-runtime-"));
function newStore(file) { return createRoleIdentityStore({ file, validRoles: new Set([...ROLE_TABLE.keys()].filter((id) => id !== "lead")) }); }
const DOCS = ["document_convert", "document_recalculate", "document_render"];
const BASE_GATED = ["web_search", "web_fetch", "exit_plan_mode"];
const VISIBLE_UNION = [...new Set([...getRole("lead").toolWhitelist, ...getRole("pm").toolWhitelist, "subagent", "apply_patch", "edit", "read", "write", "glob", "grep", "todo_write", "pwsh"])]
  .filter((n) => !["bash", "interrupt_agent", ...DOCS, ...BASE_GATED].includes(n));

function harness({ id = "session-root", preset = "prw-lead", origin = null, parentSession = null, visible = VISIBLE_UNION, providerGated = BASE_GATED, faults = [], store } = {}) {
  const sections = [];
  const restrictCalls = [];
  const known = new Set([...visible, ...providerGated]);
  const agent = {};
  const tools = {
    getAll(scope) { assert.equal(scope, agent); return visible.map((name) => ({ name })); },
    restrict(filter) {
      restrictCalls.push(filter);
      const unknown = (filter.allow ?? []).filter((name) => !known.has(name));
      if (unknown.length > 0) {
        const msg = `tools.restrict() names unknown inherited tool${unknown.length > 1 ? "s" : ""} ${unknown.map((n) => `"${n}"`).join(", ")}; known inherited tools: ${[...known].sort().join(", ")}`;
        throw new Error(msg);
      }
      if ((filter.allow ?? []).includes("run_code")) throw new Error('tools.restrict() cannot name reserved PTC program entry "run_code"');
      return () => {};
    },
  };
  Object.assign(agent, {
    id, status: "running",
    session: { header: { id, origin, parentSession, agentPreset: preset, cwd: "C:/tmp" } },
    ctx: {
      tools,
      systemPrompt: {
        getSectionOrder(name) { assert.equal(name, "TEAM_POLICY"); return 600; },
        section(section) { sections.push(section); return () => {}; },
      },
    },
  });
  const listeners = [];
  const warnings = [];
  const ctx = {
    on(event, fn) { if (event === "agent/created") { listeners.push(fn); return () => {}; } return () => {}; },
    get(name) {
      if (name === "agentPresets") return { composedPreset: () => preset };
      return undefined;
    },
    logger: { info() {}, warn(message) { warnings.push(String(message)); } },
  };
  const handle = installRoleRuntime(ctx, { store, faults, logger: ctx.logger });
  const fire = (source = "startup") => listeners[0]({ agent, source });
  return { agent, ctx, handle, sections, restrictCalls, known, fire, warnings, listeners };
}

test("root PRW Lead is assembled: lead section + narrowed inherited tools", async () => {
  const file = path.join(tmp(), "store.json");
  const store = newStore(file);
  const h = harness({ store });
  await h.fire("startup");
  assert.equal(roleOfAgent(h.agent), "lead");
  assert.equal(h.sections.length, 1);
  assert.equal(h.sections[0].name, ROLE_SECTION_NAME);
  assert.equal(h.sections[0].order, 600);
  assert.equal(h.sections[0].interpolate, false);
  assert.equal(h.sections[0].text, getRole("lead").prompt);
  // First attempt includes platform-absent names (bash) and DSH rejects it; the runtime drops only those and retries.
  assert.ok(h.restrictCalls.length >= 1);
  const allow = h.restrictCalls.at(-1).allow;
  assert.ok(allow.includes("prw_delegate") && allow.includes("wait_agent") && allow.includes("create_goal"));
  assert.ok(!allow.includes("document_convert") && !allow.includes("subagent"));
  const ok = h.handle.audit.filter((r) => r.ok);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].role, "lead");
  assert.equal(ok[0].kind, "root");
  assert.deepEqual(ok[0].droppedUnknown.sort(), ["bash", "interrupt_agent"]);
  assert.equal(h.listeners.length, 1, "one agent/created listener on the host context");
});

test("PRW child is assembled from its own durable record; provider-gated tools are accepted in advance", async () => {
  const file = path.join(tmp(), "store.json");
  const store = newStore(file);
  const reserved = store.reserve({ role: "pm", parentSessionId: "session-root" });
  const h = harness({ id: reserved.childId, origin: "subagent", parentSession: "session-root", providerGated: [...BASE_GATED, ...DOCS], store });
  await h.fire("startup");
  assert.equal(roleOfAgent(h.agent), "pm");
  const allow = h.restrictCalls.at(-1).allow;
  assert.ok(allow.includes("wait_agent") && allow.includes("prw_delegate"));
  for (const doc of DOCS) assert.ok(allow.includes(doc), `providerGated ${doc} accepted`);
  assert.ok(!allow.includes("create_goal"));
  const ok = h.handle.audit.find((r) => r.ok);
  assert.equal(ok.role, "pm");
  assert.equal(ok.kind, "child");
  for (const doc of DOCS) assert.ok(ok.providerGated.includes(doc));
  assert.ok(ok.droppedUnknown.includes("bash"));
  assert.ok(ok.hidden.includes("create_goal"));
  assert.equal(h.sections[0].text, getRole("pm").prompt);
});

test("missing provider tool is not filled in: assembly fails closed when the preset lacks tool-document", async () => {
  const file = path.join(tmp(), "store.json");
  const store = newStore(file);
  const reserved = store.reserve({ role: "pm", parentSessionId: "session-root" });
  const h = harness({ id: reserved.childId, origin: "subagent", parentSession: "session-root", providerGated: BASE_GATED, store });
  await assert.rejects(h.fire("startup"), (error) => error instanceof RoleAssemblyError && error.code === "PRW_ROLE_ASSEMBLY_FAILED" && /MISSING_REQUIRED_TOOL/.test(error.message));
  assert.equal(roleOfAgent(h.agent), null);
  assert.equal(h.sections.length, 0, "no role prompt on a failed assembly");
  const failed = h.handle.audit.find((r) => r.ok === false);
  assert.equal(failed.cause, "PRW_ASSEMBLY_MISSING_REQUIRED_TOOL");
  assert.deepEqual(failed.missing.sort(), [...DOCS].sort());
  assert.ok(h.warnings.some((w) => /assembly failed/.test(w)));
});

test("non-PRW agents and agents of other presets are untouched", async () => {
  for (const spec of [{ preset: "standard", origin: null }, { preset: "standard", origin: "subagent", parentSession: "session-other" }, { preset: null, origin: null }]) {
    const store = newStore(path.join(tmp(), "store.json"));
    const h = harness({ ...spec, store });
    await h.fire("startup");
    assert.equal(h.sections.length, 0);
    assert.equal(h.restrictCalls.length, 0);
    assert.equal(roleOfAgent(h.agent), null);
    assert.equal(h.handle.audit.length, 0);
  }
});

test("PRW child without durable identity, or corrupt/unknown identity, fails closed before any tool/prompt change", async () => {
  {
    const store = newStore(path.join(tmp(), "store.json"));
    const h = harness({ id: "session-forged-child", origin: "subagent", parentSession: "session-root", store });
    await assert.rejects(h.fire("startup"), (e) => e instanceof RoleAssemblyError && e.code === "PRW_ROLE_ASSEMBLY_FAILED");
    assert.equal(h.sections.length, 0);
    assert.equal(h.restrictCalls.length, 0);
    assert.equal(roleOfAgent(h.agent), null);
  }
  {
    const file = path.join(tmp(), "store.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{broken");
    const h = harness({ id: "session-x", origin: "subagent", parentSession: "session-root", store: newStore(file) });
    await assert.rejects(h.fire("startup"), (e) => e instanceof RoleAssemblyError && e.code === "PRW_ROLE_ASSEMBLY_FAILED" && /could not be read/.test(e.message));
    assert.equal(h.restrictCalls.length, 0);
  }
  {
    const file = path.join(tmp(), "store.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ version: 1, records: { "session-ghost": { role: "ghost", parentSessionId: "session-root", status: "reserved" } } }));
    const h = harness({ id: "session-ghost", origin: "subagent", parentSession: "session-root", store: newStore(file) });
    await assert.rejects(h.fire("startup"), (e) => e instanceof RoleAssemblyError && /PRW_ROLE_ASSEMBLY_FAILED/.test(e.code));
  }
});

test("cold resume uses the same path and depends only on the child's durable record", async () => {
  const file = path.join(tmp(), "store.json");
  const store = newStore(file);
  const reserved = store.reserve({ role: "review", parentSessionId: "session-root" });
  const first = harness({ id: reserved.childId, origin: "subagent", parentSession: "session-root", providerGated: [...BASE_GATED, ...DOCS], store });
  await first.fire("startup");
  assert.equal(roleOfAgent(first.agent), "review");
  assert.ok(!first.restrictCalls[0].allow.includes("prw_delegate"));
  // New runtime instance + new Agent object with the same durable id => in-memory WeakMap state is irrelevant.
  const resumed = harness({ id: reserved.childId, origin: "subagent", parentSession: "session-root", providerGated: [...BASE_GATED, ...DOCS], store: newStore(file) });
  await resumed.fire("resume");
  assert.equal(roleOfAgent(resumed.agent), "review");
  assert.equal(resumed.sections.length, 1);
  assert.equal(resumed.sections[0].text, getRole("review").prompt);
  const allow = resumed.restrictCalls.at(-1).allow;
  assert.ok(!allow.includes("prw_delegate") && !allow.includes("wait_agent"));
  assert.ok(allow.includes("document_convert"));
  assert.equal(resumed.handle.audit.find((r) => r.ok).source, "resume");
});

test("each fault point rejects assembly and leaves no role assigned (fail-closed)", async () => {
  for (const fault of FAULT_POINTS) {
    const file = path.join(tmp(), `store-${fault}.json`);
    const store = newStore(file);
    const reserved = store.reserve({ role: "pm", parentSessionId: "session-root" });
    const h = harness({ id: reserved.childId, origin: "subagent", parentSession: "session-root", providerGated: [...BASE_GATED, ...DOCS], store, faults: [fault === "identity-read" ? "identity-read" : `${fault}:pm`] });
    await assert.rejects(h.fire("startup"), (error) => error instanceof RoleAssemblyError && error.code === "PRW_ROLE_ASSEMBLY_FAILED");
    assert.equal(roleOfAgent(h.agent), null, `${fault}: no role state after failure`);
    assert.equal(h.handle.audit.some((r) => r.ok === true && r.agentId === reserved.childId), false);
    assert.equal(h.handle.audit.some((r) => r.ok === false && /injected fault at/.test(r.message)), true, `${fault}: failure audited`);
    if (["identity-read", "role-resolve", "assembly", "restrict-apply"].includes(fault)) assert.equal(h.restrictCalls.length, 0, `${fault}: restriction never applied`);
    if (["identity-read", "role-resolve", "assembly", "restrict-apply", "prompt-apply"].includes(fault)) assert.equal(h.sections.length, 0, `${fault}: prompt never applied`);
  }
});

test("a role-specific fault leaves other roles untouched (targeted injection)", async () => {
  const store = newStore(path.join(tmp(), "store.json"));
  const lead = harness({ store, faults: ["restrict-apply:pm", "prompt-apply:pm", "assembly:pm", "role-resolve:pm"] });
  await lead.fire("startup");
  assert.equal(roleOfAgent(lead.agent), "lead");
  const rootWithIdentityFault = harness({ store, faults: ["identity-read"] });
  await rootWithIdentityFault.fire("startup");
  assert.equal(roleOfAgent(rootWithIdentityFault.agent), "lead");
});

test("restrict() failure is fatal even outside injected faults", async () => {
  const store = newStore(path.join(tmp(), "store.json"));
  const h = harness({ store });
  h.agent.ctx.tools.restrict = () => { throw new Error("restrict exploded"); };
  await assert.rejects(h.fire("startup"), (e) => e instanceof RoleAssemblyError && /cannot apply tool restriction/.test(e.message));
  assert.equal(roleOfAgent(h.agent), null);
  assert.equal(h.sections.length, 0);
});

test("runtime module does not register presets or call subagents", () => {
  const source = fs.readFileSync(new URL("../lib/prw-role-runtime.mjs", import.meta.url), "utf8");
  assert.ok(!/dsh-agent-preset|startActivation|agentPresets\s*\.\s*register/.test(source));
});
