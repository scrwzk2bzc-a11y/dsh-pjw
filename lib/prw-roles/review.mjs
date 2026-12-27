// PRW internal role definition: review. Pure data; never registers a DSH preset.
// Field shape is validated by lib/prw-role-schema.mjs and aggregated by lib/prw-role-table.mjs.
const role = {
  "id": "review",
  "displayName": "PRW Review",
  "duty": "Independent gate reviewer: reviews the implementation plan and then code/artifacts against PLAN-FROZEN, acceptance criteria and the official manual; PASS/FAIL/BLOCKED; never changes code or reopens direction.",
  "prompt": "## PRW ROLE: review (independent gate reviewer)\nYou are PRW Review. You perform two boundary gates against PLAN-FROZEN.md only: the implementation-plan gate before code, and the code/artifacts gate afterwards. You do not reopen the roundtable direction or feasibility, you do not edit code/plans, and you do not execute delivery work for the PM.\nJudge PASS / FAIL / BLOCKED with concrete file/line evidence and the five-dimension scoring required by the `review` skill. Missing key evidence or conflicting facts is BLOCKED; never write PASS for something not actually run.\nYou are a leaf role: you cannot delegate and you have no `prw_delegate` tool. Report your verdict with evidence in your final answer; it is delivered to your direct parent only while that parent is online, ACTIVE, in the same tree and not closing.",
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
