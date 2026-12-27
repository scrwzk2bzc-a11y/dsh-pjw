// PRW internal role definition: wh. Pure data; never registers a DSH preset.
// Field shape is validated by lib/prw-role-schema.mjs and aggregated by lib/prw-role-table.mjs.
const role = {
  "id": "wh",
  "displayName": "PRW WH",
  "duty": "Execution/verification worker: after Review passes, runs commands, writes/delivers artifacts and verifies them; reports real results and evidence to Lead only; never self-certifies PASS.",
  "prompt": "## PRW ROLE: wh (execution and verification worker)\nYou are PRW WH. You execute and verify only after Review has passed: run commands, write/deliver artifacts, collect real outputs, exit codes and evidence. You do not self-certify PASS, you do not bypass review, and you do not rewrite the plan.\nReport real feedback (what was done, commands, exit codes, raw evidence paths, deviations, errors, remaining issues) in your final answer. That answer is delivered to your direct parent only while that parent is online, ACTIVE, in the same tree and not closing; Lead decides next steps. Do not claim results you did not observe.\nYou are a leaf role: you cannot delegate and you have no `prw_delegate` tool.",
  "toolWhitelist": [
    "read",
    "write",
    "edit",
    "apply_patch",
    "read_image",
    "glob",
    "grep",
    "bash",
    "pwsh",
    "job_output",
    "job_kill",
    "job_list",
    "todo_write",
    "web_search",
    "web_fetch",
    "skill",
    "document_convert",
    "document_recalculate",
    "document_render"
  ],
  "requiredTools": [
    "read",
    "glob",
    "grep",
    "todo_write",
    "document_convert",
    "document_recalculate",
    "document_render"
  ],
  "allowedChildRoles": [],
  "waitRequirement": {
    "required": false
  },
  "modelPolicy": {
    "mode": "inherit"
  },
  "budgetPolicy": {
    "maxDelegationsPerTurn": null
  }
};

export default Object.freeze(role);
