import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateRole, validateRoleTable, ROLE_FIELDS, WAIT_TOOL, DELEGATE_TOOL, MODEL_POLICY_MODES } from "../lib/prw-role-schema.mjs";

const base = (id, overrides = {}) => ({
  id, displayName: id.toUpperCase(), duty: "dutiful", prompt: `## PRW ROLE: ${id}\ntext`,
  toolWhitelist: ["read", "wait_agent", "prw_delegate"], requiredTools: ["read"],
  allowedChildRoles: ["pm"], waitRequirement: { required: true, tool: WAIT_TOOL, rule: "keep waiting" },
  modelPolicy: { mode: "inherit" }, budgetPolicy: { maxDelegationsPerTurn: null }, ...overrides,
});
const leaf = (id, overrides = {}) => base(id, { allowedChildRoles: [], waitRequirement: { required: false }, toolWhitelist: ["read", "document_convert"], ...overrides });
const table = () => [base("lead"), base("pm", { allowedChildRoles: ["review", "wh"] }), leaf("review"), leaf("wh")];

test("schema module exports the frozen vocabulary", () => {
  assert.deepEqual([...MODEL_POLICY_MODES], ["inherit"]);
  assert.equal(WAIT_TOOL, "wait_agent");
  assert.equal(DELEGATE_TOOL, "prw_delegate");
  assert.ok(ROLE_FIELDS.includes("toolWhitelist") && ROLE_FIELDS.includes("waitRequirement"));
  const source = fs.readFileSync(new URL("../lib/prw-role-schema.mjs", import.meta.url), "utf8");
  assert.ok(!/from\s+["']@deepseek-ai\/dsh-agent-preset/.test(source));
});

test("valid records and the four-role graph pass", () => {
  for (const role of table()) assert.deepEqual(validateRole(role), { ok: true, errors: [] });
  assert.equal(validateRoleTable(table()).ok, true);
});

test("missing fields and malformed values are rejected", () => {
  const noDuty = base("pm"); delete noDuty.duty;
  assert.equal(validateRole(noDuty).ok, false);
  assert.equal(validateRole(base("PM_bad")).ok, false);
  assert.equal(validateRole(base("pm", { toolWhitelist: ["read", "read", "wait_agent", "prw_delegate"] })).ok, false);
  assert.equal(validateRole(base("pm", { toolWhitelist: ["read", "wait_agent", "prw_delegate", "run_code"] })).ok, false);
  assert.equal(validateRole(base("pm", { requiredTools: ["missing_tool"] })).ok, false);
  assert.equal(validateRole(base("pm", { prompt: "  " })).ok, false);
});

test("illegal model and budget policies are rejected", () => {
  for (const mode of ["fixed", "override", "", null, 7]) assert.equal(validateRole(base("pm", { modelPolicy: { mode } })).ok, false, `mode=${mode}`);
  assert.equal(validateRole(base("pm", { modelPolicy: { mode: "inherit", model: "hardcoded" } })).ok, false);
  for (const v of [0, -1, 1.5, "3", undefined]) assert.equal(validateRole(base("pm", { budgetPolicy: { maxDelegationsPerTurn: v } })).ok, false, `budget=${v}`);
  assert.equal(validateRole(base("pm", { budgetPolicy: { maxDelegationsPerTurn: 2 } })).ok, true);
});

test("delegating roles must keep the wait hard requirement and wait_agent; leaves must not delegate", () => {
  const noWait = base("pm", { waitRequirement: { required: false } });
  assert.equal(validateRole(noWait).ok, false);
  const noRule = base("pm", { waitRequirement: { required: true, tool: WAIT_TOOL, rule: " " } });
  assert.equal(validateRole(noRule).ok, false);
  const wrongTool = base("pm", { waitRequirement: { required: true, tool: "sleep", rule: "wait" } });
  assert.equal(validateRole(wrongTool).ok, false);
  const droppedWait = base("pm", { toolWhitelist: ["read", "prw_delegate"] });
  assert.equal(validateRole(droppedWait).ok, false);
  const noDelegate = base("pm", { toolWhitelist: ["read", "wait_agent"] });
  assert.equal(validateRole(noDelegate).ok, false);
  assert.equal(validateRole(leaf("wh", { toolWhitelist: ["read", "prw_delegate"] })).ok, false);
  assert.equal(validateRole(leaf("wh", { waitRequirement: { required: true, tool: WAIT_TOOL, rule: "wait" } })).ok, false);
});

test("table validation: duplicates, unknown child, self, cycles, multiple roots", () => {
  assert.equal(validateRoleTable([]).ok, false);
  assert.equal(validateRoleTable([base("lead"), base("lead")]).ok, false);
  assert.equal(validateRoleTable([base("lead", { allowedChildRoles: ["ghost"] })]).ok, false);
  assert.equal(validateRoleTable([base("lead", { allowedChildRoles: ["lead"] })]).ok, false);
  const cyclic = [base("lead", { allowedChildRoles: ["pm"] }), base("pm", { allowedChildRoles: ["lead"] })];
  const result = validateRoleTable(cyclic);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /cycle/.test(e)));
  const twoRoots = [leaf("lead", { toolWhitelist: ["read"] }), base("pm", { allowedChildRoles: ["wh"] }), leaf("wh")];
  assert.equal(validateRoleTable(twoRoots).ok, false);
  const unreachable = [base("lead"), base("pm", { allowedChildRoles: [] , toolWhitelist: ["read"] }), leaf("wh")];
  assert.equal(validateRoleTable(unreachable).ok, false);
});
