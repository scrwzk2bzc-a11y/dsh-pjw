// QA-LIFECYCLE: V2a on the REAL production single preset + PRW role runtime + prw_delegate (isolated DSH_HOME, mock LLM).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootProduction, textOf, roleOfView, TASK_DIR } from "./fixtures/prw-single-entry/lifecycle/harness/qa.mjs";

test("V2a production: Lead -> one PM child is a DSH-managed local subagent with role prompt/mask before its first request", async () => {
  const task = "QA-V2A: delegate one PM child and report its result.";
  const script = ({ body }) => {
    const msgs = body.messages ?? [];
    const sys = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
    const n = msgs.filter((m) => m.role === "tool").length;
    if (sys.includes("PRW ROLE: lead")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "pm", task: "QA-PM-TASK: reply QA-PM-OK only.", label: "qa-pm-lifecycle" } }] };
      return { content: "QA-LEAD-FINAL" };
    }
    if (sys.includes("PRW ROLE: pm")) return { content: "QA-PM-OK" };
    return { content: "mock-title" };
  };
  const r = await bootProduction({ group: "lifecycle", name: "v2a-1", scenario: { mode: "run", task, cwd: path.join(TASK_DIR, "runs", "qa", "lifecycle", "v2a-1"), timeoutMs: 100000 }, script, timeoutMs: 160000 });
  const ev = r.evidence ?? {};
  const timeline = ev.timeline ?? [];
  const lead = r.views.filter((v) => roleOfView(v) === "lead");
  const pm = r.views.filter((v) => roleOfView(v) === "pm");
  const created = timeline.filter((e) => e.type === "agent/created");
  const pmCreated = created.find((e) => e.agent?.header?.origin === "subagent");
  const starts = timeline.filter((e) => e.type === "subagent/start");
  const store = (() => { try { return JSON.parse(fs.readFileSync(path.join(r.iso.home, "prw", "role-identities.json"), "utf8")); } catch { return { records: {} }; } })();
  const childId = pmCreated?.agent?.id ?? null;
  const toolMsgs = lead.flatMap((v) => (v.messages ?? []).filter((m) => m.role === "tool").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")));
  const audit = (ev.roleState ?? []).filter((x) => x.ok);
  const pmAudit = audit.find((x) => x.role === "pm");
  const docs = ["document_convert", "document_recalculate", "document_render"];
  const a = {
    exitZero: r.result.code === 0 && r.result.timedOut !== true,
    settled: ev.settled === true,
    leadRolePrompt: lead[0]?.system.includes("PRW ROLE: lead") ?? false,
    leadHasDelegate: (lead[0]?.tools ?? []).includes("prw_delegate"),
    leadNoOldSubagent: !(lead[0]?.tools ?? []).includes("subagent"),
    pmRolePrompt: pm[0]?.system.includes("PRW ROLE: pm") ?? false,
    pmTools: pm[0]?.tools ?? [],
    pmWaitAgent: (pm[0]?.tools ?? []).includes("wait_agent"),
    pmDelegate: (pm[0]?.tools ?? []).includes("prw_delegate"),
    pmMaskedLeadOnly: ["create_goal", "ask_user_question", "plugin_manager", "present", "cordis_inspect"].every((t) => !(pm[0]?.tools ?? []).includes(t)),
    pmDocumentProvisioned: docs.every((t) => (pmAudit?.providerGated ?? []).includes(t) || (pm[0]?.tools ?? []).includes(t)),
    childHeader: pmCreated?.agent?.header ?? null,
    childIsSubagent: pmCreated?.agent?.header?.origin === "subagent" && pmCreated?.agent?.header?.parentSession === ev.sessionId && pmCreated?.agent?.header?.agentPreset === "prw-lead",
    subagentStart: starts[0]?.info ?? null,
    storeRecord: childId ? store.records?.[childId] : null,
    reservedBeforeStart: childId && store.records?.[childId]?.createdAt && starts[0] ? Date.parse(store.records[childId].createdAt) <= starts[0].t : false,
    toolResultHasChildId: toolMsgs.some((t) => t.includes(childId ?? "___") && t.includes("status=started")),
    noticeConsumedByLead: lead.some((v) => /Background subagent/.test(textOf(v)) && /QA-PM-OK/.test(textOf(v))),
    auditRoles: audit.map((x) => ({ agentId: x.agentId, role: x.role, kind: x.kind })),
    rootTail: (ev.rootTail ?? []).filter((e) => e.type === "assistant/message").map((e) => e.data?.text?.slice(0, 80)),
  };
  a.ok = a.exitZero && a.settled && a.leadRolePrompt && a.leadHasDelegate && a.leadNoOldSubagent && a.pmRolePrompt && a.pmWaitAgent && a.pmDelegate && a.pmMaskedLeadOnly && a.pmDocumentProvisioned && a.childIsSubagent && a.subagentStart?.provider === "spawn" && a.subagentStart?.local === true && a.reservedBeforeStart && a.toolResultHasChildId && a.noticeConsumedByLead && audit.some((x) => x.role === "pm") && audit.some((x) => x.role === "lead");
  fs.writeFileSync(path.join(r.base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), assertion: a }, null, 2));
  await r.mock.close();
  assert.equal(r.result.code, 0, `stderr=${r.meta.stderrTail.slice(-500)}`);
  assert.equal(a.ok, true, JSON.stringify({ ...a, rootTail: undefined }));
});
