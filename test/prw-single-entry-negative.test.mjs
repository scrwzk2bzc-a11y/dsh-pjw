// QA-NEGATIVE: Host authorization before child creation, isolation control, and fail-closed at five assembly faults.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootProduction, qaBase, roleOfView, lastDecisionText } from "./fixtures/prw-single-entry/lifecycle/harness/qa.mjs";

test("Host authorization denies forbidden delegations before any child/reserve; a preset-free control Agent stays untouched", async () => {
  const task = "QA-AUTHZ: attempt forbidden delegations, then delegate one legitimate PM and report.";
  const script = ({ body }) => {
    const msgs = body.messages ?? [];
    const sys = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
    const n = msgs.filter((m) => m.role === "tool").length;
    if (sys.includes("PRW ROLE: lead")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "wh", task: "skipping PM must be denied", label: "illegal-skip" } }] };
      if (n === 1) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "pm", task: "QA-PM-AUTHZ: try forbidden targets then finish.", label: "legal-pm" } }] };
      if (n === 2) return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: 60000 } }] };
      return { content: "QA-LEAD-AUTHZ-DONE" };
    }
    if (sys.includes("PRW ROLE: pm")) {
      if (n === 0) return { toolCalls: [
        { name: "prw_delegate", arguments: { role: "pm", task: "self", label: "illegal-self" } },
        { name: "prw_delegate", arguments: { role: "hacker", task: "unknown", label: "illegal-unknown" } },
        { name: "prw_delegate", arguments: { role: "lead", task: "root", label: "illegal-root" } },
      ] };
      return { content: "QA-PM-AUTHZ-DONE" };
    }
    if (sys.includes("PRW ROLE: wh")) return { content: "UNEXPECTED-WH" };
    return { content: "PLAIN-OK" };
  };
  const r = await bootProduction({ group: "negative", name: "authz-1", scenario: { mode: "run", task, cwd: qaBase("negative", "authz-1"), timeoutMs: 100000, plainTask: "Reply PLAIN-OK only." }, script, timeoutMs: 160000 });
  const ev = r.evidence ?? {}; const timeline = ev.timeline ?? [];
  const toolMsgs = (arr) => arr.flatMap((v) => (v.messages ?? []).filter((m) => m.role === "tool").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")));
  const lead = r.views.filter((v) => roleOfView(v) === "lead"); const pm = r.views.filter((v) => roleOfView(v) === "pm"); const plain = r.views.filter((v) => roleOfView(v) === "other" && !/Create a concise title/.test(v.system));
  const denied = [...new Set([...toolMsgs(lead), ...toolMsgs(pm)].filter((t) => t.includes("PRW delegation denied")))];
  const created = timeline.filter((e) => e.type === "agent/created" && e.agent?.header?.origin === "subagent");
  const starts = timeline.filter((e) => e.type === "subagent/start");
  const store = (() => { try { return JSON.parse(fs.readFileSync(path.join(r.iso.home, "prw", "role-identities.json"), "utf8")); } catch { return { records: {} }; } })();
  const audit = (ev.roleState ?? []).filter((x) => x.ok);
  const plainDesc = ev.plain?.describe ?? null;
  const a = {
    exitZero: r.result.code === 0,
    deniedCount: denied.length,
    denies: {
      leadSkip: denied.some((t) => /lead may delegate only to \[pm\], not wh/.test(t)),
      pmSelf: denied.some((t) => /pm cannot delegate to itself/.test(t)),
      pmUnknown: denied.some((t) => /target role "hacker" is not a known PRW role/.test(t)),
      pmRoot: denied.some((t) => /pm cannot delegate to lead/.test(t)),
    },
    allowedSeen: toolMsgs(lead).some((t) => t.includes("PRW delegated to role pm") && t.includes("status=started")),
    onlyOneChild: created.length === 1 && starts.length === 1 && starts[0]?.info?.provider === "spawn",
    storeCount: Object.keys(store.records ?? {}).length,
    auditRoles: audit.map((x) => x.role).sort(),
    whNeverRan: !r.views.some((v) => roleOfView(v) === "wh"),
    plainTools: plain[0]?.tools ?? [],
    plainNoPrwTool: !(plain[0]?.tools ?? []).includes("prw_delegate"),
    plainNoRolePrompt: plain.length > 0 && !/PRW ROLE:/.test(plain[0].system),
    plainNotAudited: Boolean(plainDesc) && !audit.some((x) => x.agentId === plainDesc.id) && !Object.prototype.hasOwnProperty.call(store.records ?? {}, plainDesc.id),
    plainGotAnswer: r.mock.requests.some((e) => e.decision?.content === "PLAIN-OK"),
    rootFinal: lastDecisionText(r.mock, r.views, "lead"), pmFinal: lastDecisionText(r.mock, r.views, "pm"),
  };
  a.ok = a.exitZero && a.deniedCount === 4 && Object.values(a.denies).every(Boolean) && a.allowedSeen && a.onlyOneChild && a.storeCount === 1 && a.auditRoles.join(",") === "lead,pm" && a.whNeverRan && a.plainNoPrwTool && a.plainNoRolePrompt && a.plainNotAudited && a.plainGotAnswer && a.rootFinal === "QA-LEAD-AUTHZ-DONE" && a.pmFinal === "QA-PM-AUTHZ-DONE";
  fs.writeFileSync(path.join(r.base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), assertion: a, denies: denied, store }, null, 2));
  await r.mock.close();
  assert.equal(r.result.code, 0, `stderr=${r.meta.stderrTail.slice(-500)}`);
  assert.equal(a.ok, true, JSON.stringify(a));
});

const faultCases = [
  ["identity-read", ["identity-read"]],
  ["role-resolve", ["role-resolve:pm"]],
  ["assembly", ["assembly:pm"]],
  ["restrict-apply", ["restrict-apply:pm"]],
  ["prompt-apply", ["prompt-apply:pm"]],
];
for (const [id, faults] of faultCases) {
  test(`fail-closed at ${id}: PM child makes zero model requests, no subagent start, Lead observes the failure`, async () => {
    const script = ({ body }) => {
      const msgs = body.messages ?? [];
      const sys = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      const n = msgs.filter((m) => m.role === "tool").length;
      if (sys.includes("PRW ROLE: lead")) {
        if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "pm", task: "QA-PM must never run under injected fault.", label: "will-fail" } }] };
        return { content: "QA-LEAD-SAWS-FAILCLOSED" };
      }
      if (sys.includes("PRW ROLE: pm")) return { content: "PM-SHOULD-NOT-RUN" };
      return { content: "mock-title" };
    };
    const r = await bootProduction({ group: "negative", name: `failclosed-${id}-1`, scenario: { mode: "run", task: "FAILCLOSED-QA: delegate to PM and report whether creation was refused.", cwd: qaBase("negative", `failclosed-${id}-1`), timeoutMs: 60000 }, script, roleFaults: faults, timeoutMs: 120000 });
    const ev = r.evidence ?? {}; const timeline = ev.timeline ?? [];
    const lead = r.views.filter((v) => roleOfView(v) === "lead");
    const pm = r.views.filter((v) => roleOfView(v) === "pm");
    const toolMsgs = lead.flatMap((v) => (v.messages ?? []).filter((m) => m.role === "tool").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")));
    const store = (() => { try { return JSON.parse(fs.readFileSync(path.join(r.iso.home, "prw", "role-identities.json"), "utf8")); } catch { return { records: {} }; } })();
    const audit = ev.roleState ?? [];
    const failed = audit.filter((x) => x.ok === false);
    const pmStore = Object.values(store.records ?? {})[0] ?? null;
    const a = {
      exitZero: r.result.code === 0,
      childModelRequests: pm.length,
      allRequests: r.views.length,
      leadObservedFailure: toolMsgs.some((t) => /PRW role assembly failed|PRW_ROLE_ASSEMBLY_FAILED/.test(t)),
      toolErrorExcerpt: toolMsgs.find((t) => /failed/.test(t))?.slice(0, 220) ?? null,
      subagentStarts: timeline.filter((e) => e.type === "subagent/start").length,
      storeRecord: pmStore,
      auditFailedObserved: failed.length >= 1,
      auditFailure: failed.map((x) => ({ agentId: x.agentId, message: x.message?.slice(0, 160) })),
      rootFinal: r.mock.requests.map((e) => e.decision?.content).filter(Boolean).at(-1) ?? null,
    };
    a.ok = a.exitZero && a.childModelRequests === 0 && a.leadObservedFailure && a.subagentStarts === 0 && pmStore?.status === "failed" && a.auditFailedObserved && a.rootFinal === "QA-LEAD-SAWS-FAILCLOSED";
    fs.writeFileSync(path.join(r.base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), assertion: a, roleState: audit, store }, null, 2));
    await r.mock.close();
    assert.equal(r.result.code, 0, `stderr=${r.meta.stderrTail.slice(-500)}`);
    assert.equal(a.ok, true, JSON.stringify(a));
  });
}
