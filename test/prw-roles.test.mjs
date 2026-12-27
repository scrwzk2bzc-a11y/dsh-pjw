import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROLE_TABLE, ROLE_IDS, getRole, listRoles, canDelegate, getWaitRequirement, validateRoleTable } from "../lib/prw-role-table.mjs";
import { validateRole } from "../lib/prw-role-schema.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const lib = path.join(here, "../lib");

test("four unique role definitions aggregate into one validated table", () => {
  assert.deepEqual(listRoles(), ["lead", "pm", "review", "wh"]);
  assert.deepEqual([...ROLE_TABLE.keys()], ROLE_IDS);
  assert.equal(validateRoleTable([...ROLE_TABLE.values()]).ok, true);
  for (const id of ROLE_IDS) {
    assert.equal(validateRole(getRole(id)).ok, true, id);
    assert.ok(getRole(id).prompt.startsWith(`## PRW ROLE: ${id}`));
    assert.ok(getRole(id).prompt.includes("direct parent"), `${id} prompt states the notice boundary`);
  }
});

test("unknown roles fail closed and lookups are stable", () => {
  for (const id of [undefined, null, "", "hacker", "Lead", "prw-pm", "toString", "__proto__"]) {
    assert.equal(getRole(id), undefined, String(id));
    assert.equal(canDelegate("lead", id), false);
    assert.equal(getWaitRequirement(id), null);
  }
  assert.equal(getRole("pm"), getRole("pm"));
});

test("allowed delegation edges are exactly Lead→PM and PM→Review/WH", () => {
  const allowed = [];
  for (const a of ROLE_IDS) for (const b of ROLE_IDS) if (canDelegate(a, b)) allowed.push(`${a}->${b}`);
  assert.deepEqual(allowed.sort(), ["lead->pm", "pm->review", "pm->wh"]);
  assert.deepEqual(getRole("lead").allowedChildRoles, ["pm"]);
  assert.deepEqual(getRole("pm").allowedChildRoles, ["review", "wh"]);
  assert.deepEqual(getRole("review").allowedChildRoles, []);
  assert.deepEqual(getRole("wh").allowedChildRoles, []);
});

test("role definitions come from files and preserve each role's original tools (N1)", () => {
  const documents = ["document_convert", "document_recalculate", "document_render"];
  for (const id of ["pm", "review", "wh"]) {
    for (const tool of documents) {
      assert.ok(getRole(id).toolWhitelist.includes(tool), `${id} whitelists ${tool}`);
      assert.ok(getRole(id).requiredTools.includes(tool), `${id} requires ${tool}`);
    }
  }
  for (const tool of ["read", "write", "edit", "apply_patch", "read_image", "glob", "grep", "pwsh", "bash", "job_output", "job_kill", "job_list", "todo_write", "web_search", "web_fetch", "skill"]) {
    assert.ok(getRole("pm").toolWhitelist.includes(tool), `pm keeps ${tool}`);
    assert.ok(getRole("review").toolWhitelist.includes(tool), `review keeps ${tool}`);
    assert.ok(getRole("wh").toolWhitelist.includes(tool), `wh keeps ${tool}`);
  }
  for (const tool of ["schedule_create", "schedule_edit", "schedule_list", "schedule_view", "create_goal", "get_goal", "update_goal", "cordis_inspect", "present", "plugin_manager", "ask_user_question", "exit_plan_mode", "wait_agent", "send_message", "list_agents"]) {
    assert.ok(getRole("lead").toolWhitelist.includes(tool), `lead keeps ${tool}`);
  }
  assert.ok(getRole("lead").toolWhitelist.includes("prw_delegate"));
  assert.ok(!getRole("lead").toolWhitelist.includes("document_convert"), "Lead keeps its old tool surface by role design");
  for (const id of ROLE_IDS) assert.ok(!getRole(id).toolWhitelist.includes("subagent"), `${id} does not keep the old subagent tool`);
});

test("PM/Lead carry the waiting hard requirement and keep wait_agent; leaves cannot delegate", () => {
  for (const id of ["lead", "pm"]) {
    const wait = getWaitRequirement(id);
    assert.equal(wait.required, true);
    assert.equal(wait.tool, "wait_agent");
    assert.match(wait.rule, /wait_agent/);
    assert.match(wait.rule, /timeout|unrelated input/i);
    assert.ok(getRole(id).toolWhitelist.includes("wait_agent"));
    assert.ok(getRole(id).toolWhitelist.includes("prw_delegate"));
    assert.match(getRole(id).prompt, /wait_agent/);
    assert.match(getRole(id).prompt, /timeout or unrelated input|timedOut/i);
    assert.match(getRole(id).prompt, /call `wait_agent` again|keep at least one `wait_agent` call in flight/i);
    if (id === "pm") assert.ok(getRole(id).prompt.includes(wait.rule), "PM prompt embeds the full hard rule verbatim");
  }
  for (const id of ["review", "wh"]) {
    assert.equal(getWaitRequirement(id).required, false);
    assert.ok(!getRole(id).toolWhitelist.includes("prw_delegate"));
    assert.ok(!getRole(id).toolWhitelist.includes("wait_agent"));
  }
});

test("model/budget fields come from role files and stay 'inherit'", () => {
  for (const id of ROLE_IDS) {
    const role = getRole(id);
    assert.equal(role.modelPolicy.mode, "inherit");
    assert.equal(role.modelPolicy.model, undefined);
    assert.equal(role.budgetPolicy.maxDelegationsPerTurn, null);
  }
  assert.ok(Object.isFrozen(getRole("pm")));
});

test("role modules and registry never import a DSH preset registration API", () => {
  const files = [path.join(lib, "prw-role-table.mjs"), ...ROLE_IDS.map((id) => path.join(lib, "prw-roles", `${id}.mjs`))];
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    assert.ok(!/dsh-agent-preset|agentPresets\s*\.\s*register|dsh-agent-preset-registry/.test(source), file);
    assert.ok(!/import\s+[^;]*@deepseek-ai/.test(source), `${file} has no DSH import`);
  }
});
