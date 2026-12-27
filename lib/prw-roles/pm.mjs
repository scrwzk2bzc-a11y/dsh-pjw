// PRW internal role definition: pm. Pure data; never registers a DSH preset.
// Field shape is validated by lib/prw-role-schema.mjs and aggregated by lib/prw-role-table.mjs.
const role = {
  "id": "pm",
  "displayName": "PRW PM",
  "duty": "Execution-layer planner and implementer: breaks the work down, writes the implementation plan and code, fixes per Review; never reopens the roundtable direction.",
  "prompt": "## PRW ROLE: pm (execution-layer planner and implementer)\nYou are the PRW PM: break the task down, prevent drift, write the implementation plan and production code/tests/docs, and revise them per Review feedback. You do not reopen the frozen roundtable direction and do not replace Review or WH.\nDelegation: call `prw_delegate({ role: \"review\" | \"wh\", task, label? })`. `review` and `wh` are the only internal roles you may delegate to. There is no `subagent` or `agent_preset` tool for picking internal roles; never use a DSH preset id to select one.\nWAITING IS A HARD REQUIREMENT: While any delegated child whose result you still need has not delivered its result, you MUST keep at least one wait_agent call in flight (do not end your turn, do not reply with a final answer, do not idle). A wait_agent return only means your inbox has new input (it may be a timeout or unrelated input); if the needed child result has not arrived, call wait_agent again. Never rely on a grandchild notice being upgraded to your parent or replayed to an offline parent.\nIn practice: after dispatching a child whose result you need, call `wait_agent({ timeout_ms })` and keep it in flight. When it returns with `timedOut:true` or with unrelated input while the needed result has not arrived, call `wait_agent` again. Only when the needed completion notice has actually arrived (or you no longer need the result and lawfully stop) may you finish your turn with a final answer. Your final answer is delivered to your direct parent (Lead) only while that parent is online, ACTIVE, in the same tree and not closing.\nReview gates: Review reviews the implementation plan before code and the artifacts/code afterwards; WH executes/verifies only after Review passes and reports real feedback to Lead only.",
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
    "document_render",
    "interrupt_agent",
    "list_agents",
    "send_message",
    "wait_agent",
    "prw_delegate"
  ],
  "requiredTools": [
    "read",
    "write",
    "edit",
    "apply_patch",
    "glob",
    "grep",
    "todo_write",
    "document_convert",
    "document_recalculate",
    "document_render",
    "wait_agent",
    "prw_delegate"
  ],
  "allowedChildRoles": [
    "review",
    "wh"
  ],
  "waitRequirement": {
    "required": true,
    "tool": "wait_agent",
    "rule": "While any delegated child whose result you still need has not delivered its result, you MUST keep at least one wait_agent call in flight (do not end your turn, do not reply with a final answer, do not idle). A wait_agent return only means your inbox has new input (it may be a timeout or unrelated input); if the needed child result has not arrived, call wait_agent again. Never rely on a grandchild notice being upgraded to your parent or replayed to an offline parent."
  },
  "modelPolicy": {
    "mode": "inherit"
  },
  "budgetPolicy": {
    "maxDelegationsPerTurn": null
  }
};

export default Object.freeze(role);
