import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getRole } from "../lib/prw-role-table.mjs";
import { planRoleAssembly, parseUnknownInheritedTools } from "../lib/prw-role-assembly.mjs";

const DOCS = ["document_convert", "document_recalculate", "document_render"];
const UNION = [...new Set([
  ...getRole("lead").toolWhitelist, ...getRole("pm").toolWhitelist, ...getRole("review").toolWhitelist, ...DOCS,
  "subagent", "apply_patch", "edit", "read", "write", "glob", "grep", "todo_write", "pwsh", "bash", "wait_agent", "prw_delegate", "create_goal",
])];

test("each role plan narrows the inherited surface without adding tools", () => {
  for (const id of ["lead", "pm", "review", "wh"]) {
    const role = getRole(id);
    const plan = planRoleAssembly(role, UNION);
    assert.equal(plan.ok, true, `${id}: ${plan.code} ${plan.reason}`);
    for (const name of plan.allow) assert.ok(UNION.includes(name), `${id} allow ${name} is inherited`);
    assert.ok(!plan.allow.includes("run_code"));
    assert.ok(!plan.allow.includes("subagent"));
    assert.equal(plan.promptSection, "prw-role");
    assert.equal(plan.prompt, role.prompt);
  }
});

test("PM keeps wait_agent and prw_delegate; Lead keeps prw_delegate; leaves get no prw_delegate", () => {
  const pm = planRoleAssembly(getRole("pm"), UNION);
  assert.ok(pm.allow.includes("wait_agent"));
  assert.ok(pm.allow.includes("prw_delegate"));
  assert.equal(pm.waitRequirement.required, true);
  assert.equal(pm.waitRequirement.tool, "wait_agent");
  for (const tool of DOCS) assert.ok(pm.allow.includes(tool));
  const lead = planRoleAssembly(getRole("lead"), UNION);
  assert.ok(lead.allow.includes("prw_delegate"));
  assert.ok(lead.allow.includes("wait_agent"));
  assert.ok(!lead.allow.includes("document_convert"));
  assert.ok(lead.hidden.includes("document_convert"));
  for (const id of ["review", "wh"]) {
    const leaf = planRoleAssembly(getRole(id), UNION);
    assert.equal(leaf.ok, true);
    assert.ok(!leaf.allow.includes("prw_delegate"));
    assert.ok(!leaf.allow.includes("wait_agent"));
    assert.ok(leaf.hidden.includes("prw_delegate"));
    assert.equal(leaf.waitRequirement.required, false);
    for (const tool of DOCS) assert.ok(leaf.allow.includes(tool));
  }
});

test("missing required inherited tools cannot be filled in by the whitelist", () => {
  const noDocs = UNION.filter((n) => !n.startsWith("document_"));
  const pm = planRoleAssembly(getRole("pm"), noDocs);
  assert.equal(pm.ok, false);
  assert.equal(pm.code, "PRW_ASSEMBLY_MISSING_REQUIRED_TOOL");
  assert.deepEqual(pm.missing, DOCS);
  const noDelegate = UNION.filter((n) => n !== "prw_delegate");
  const pm2 = planRoleAssembly(getRole("pm"), noDelegate);
  assert.equal(pm2.ok, false);
  assert.ok(["PRW_ASSEMBLY_MISSING_REQUIRED_TOOL", "PRW_ASSEMBLY_DELEGATE_TOOL_MISSING"].includes(pm2.code));
  const lead = planRoleAssembly(getRole("lead"), UNION.filter((n) => n !== "pwsh"));
  assert.equal(lead.ok, true, "pwsh is not in lead.requiredTools; platform shell absence is tolerated");
});

test("wait tool retention is enforced by assembly, not only by the schema", () => {
  const role = { ...getRole("pm"), requiredTools: getRole("pm").requiredTools.filter((n) => n !== "wait_agent") };
  const plan = planRoleAssembly(role, UNION.filter((n) => n !== "wait_agent"));
  assert.equal(plan.ok, false);
  assert.equal(plan.code, "PRW_ASSEMBLY_WAIT_TOOL_MISSING");
  const noRule = { ...getRole("lead"), waitRequirement: { required: true, tool: "wait_agent", rule: "  " } };
  assert.equal(planRoleAssembly(noRule, UNION).code, "PRW_ASSEMBLY_WAIT_RULE_MISSING");
});

test("invalid roles, empty surfaces, run_code whitelists and leaf delegates fail closed", () => {
  for (const role of [null, undefined, {}, { id: "x" }, { ...getRole("pm"), prompt: "" }]) {
    assert.equal(planRoleAssembly(role, UNION).ok, false);
  }
  assert.equal(planRoleAssembly(getRole("pm"), []).code, "PRW_ASSEMBLY_NO_INHERITED_TOOLS");
  assert.equal(planRoleAssembly(getRole("pm"), [1, null, ""]).code, "PRW_ASSEMBLY_NO_INHERITED_TOOLS");
  assert.equal(planRoleAssembly({ ...getRole("pm"), toolWhitelist: ["run_code", ...getRole("pm").toolWhitelist] }, UNION).code, "PRW_ASSEMBLY_INVALID_WHITELIST");
  assert.equal(planRoleAssembly({ ...getRole("wh"), allowedChildRoles: [], toolWhitelist: ["read", "prw_delegate"], requiredTools: ["read"] }, UNION).code, "PRW_ASSEMBLY_LEAF_HAS_DELEGATE_TOOL");
  assert.equal(planRoleAssembly({ ...getRole("pm"), toolWhitelist: ["never_inherited"], requiredTools: [] }, UNION).code, "PRW_ASSEMBLY_EMPTY_ALLOW", "a whitelist that matches nothing inherited cannot be assembled");
});

test("roles do not leak state into each other", () => {
  const lead = planRoleAssembly(getRole("lead"), UNION);
  const pm = planRoleAssembly(getRole("pm"), UNION);
  assert.notEqual(lead.allow, pm.allow);
  assert.ok(lead.allow.includes("create_goal") && !pm.allow.includes("create_goal"));
  assert.ok(pm.allow.includes("document_convert") && !lead.allow.includes("document_convert"));
  assert.equal(planRoleAssembly(getRole("pm"), UNION).allow.length, pm.allow.length);
});

test("parseUnknownInheritedTools reads the DSH restrict error names", () => {
  const message = 'tools.restrict() names unknown inherited tools "bash", "interrupt_agent"; known inherited tools: read, write';
  assert.deepEqual(parseUnknownInheritedTools(message), ["bash", "interrupt_agent"]);
  assert.deepEqual(parseUnknownInheritedTools('tools.restrict() names unknown inherited tool "bash"; known inherited tools: read'), ["bash"]);
  assert.deepEqual(parseUnknownInheritedTools("some other error"), []);
  assert.deepEqual(parseUnknownInheritedTools(null), []);
  const source = fs.readFileSync(new URL("../lib/prw-role-assembly.mjs", import.meta.url), "utf8");
  assert.ok(!/dsh-agent-preset|agentPresets/.test(source));
});
