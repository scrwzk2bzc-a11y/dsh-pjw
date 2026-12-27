// QA-ENFORCEMENT: role prompt/mask first round, N1 provider-gated document tools, hidden-call rejection, cold restart
// on the REAL production single preset + role runtime + prw_delegate (isolated DSH_HOME, mock LLM).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  bootProduction, startMockLlm, makeIsolatedHome, mockProviderOverlay, runDsh, DRIVER, ENV_OVERLAY, REPO_DIR, qaBase,
  roleOfView, textOf,
} from "./fixtures/prw-single-entry/lifecycle/harness/qa.mjs";

test("masked inherited tools: schema hidden, raw direct calls rejected before execution, leaf cannot create children", async () => {
  const task = "QA-MASK: Lead->PM->WH; WH tries hidden prw_delegate and create_goal raw calls.";
  const script = ({ body }) => {
    const msgs = body.messages ?? [];
    const sys = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
    const n = msgs.filter((m) => m.role === "tool").length;
    if (sys.includes("PRW ROLE: lead")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "pm", task: "QA-PM-MASK: delegate WH and wait.", label: "qa-pm-mask" } }] };
      if (n === 1) return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: 60000 } }] };
      return { content: "QA-LEAD-MASK-DONE" };
    }
    if (sys.includes("PRW ROLE: pm")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "wh", task: "QA-WH-MASK: try hidden calls then report.", label: "qa-wh-mask" } }] };
      if (n === 1) return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: 60000 } }] };
      return { content: "QA-PM-MASK-DONE" };
    }
    if (sys.includes("PRW ROLE: wh")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "wh", task: "hidden call must fail", label: "illegal-raw" } }] };
      if (n === 1) return { toolCalls: [{ name: "create_goal", arguments: { goal: "hidden lead-only tool" } }] };
      return { content: "QA-WH-MASK-DONE" };
    }
    return { content: "mock-title" };
  };
  const r = await bootProduction({ group: "enforcement", name: "mask-direct-1", scenario: { mode: "run", task, cwd: qaBase("enforcement", "mask-direct-1"), timeoutMs: 100000 }, script, timeoutMs: 160000 });
  const ev = r.evidence ?? {};
  const pm = r.views.filter((v) => roleOfView(v) === "pm");
  const wh = r.views.filter((v) => roleOfView(v) === "wh");
  const lead = r.views.filter((v) => roleOfView(v) === "lead");
  const toolMsgs = (arr) => arr.flatMap((v) => (v.messages ?? []).filter((m) => m.role === "tool").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")));
  const whTools = toolMsgs(wh); const leadTools = toolMsgs(lead);
  const timeline = ev.timeline ?? [];
  const starts = timeline.filter((e) => e.type === "subagent/start");
  const audit = (ev.roleState ?? []).filter((x) => x.ok);
  const pmAudit = audit.find((x) => x.role === "pm");
  const a = {
    exitZero: r.result.code === 0 && r.result.timedOut !== true,
    settled: ev.settled === true,
    whRolePrompt: wh[0]?.system.includes("PRW ROLE: wh") ?? false,
    whTools: wh[0]?.tools ?? [],
    whHidesDelegate: !(wh[0]?.tools ?? []).includes("prw_delegate"),
    whHidesGoal: !(wh[0]?.tools ?? []).includes("create_goal"),
    whRawDelegateRejected: whTools.some((t) => /unknown tool "prw_delegate"/.test(t)),
    whRawGoalRejected: whTools.some((t) => /unknown tool "create_goal"/.test(t)),
    pmHidesGoal: !(pm[0]?.tools ?? []).includes("create_goal"),
    pmHasWait: (pm[0]?.tools ?? []).includes("wait_agent") && (pm[0]?.tools ?? []).includes("prw_delegate"),
    pmDocumentGated: ["document_convert", "document_recalculate", "document_render"].every((t) => (pmAudit?.providerGated ?? []).includes(t)),
    pmDroppedUnknown: pmAudit?.droppedUnknown ?? [],
    leadHasDelegateAndWait: (lead[0]?.tools ?? []).includes("prw_delegate") && (lead[0]?.tools ?? []).includes("wait_agent"),
    leadDocHidden: !(lead[0]?.tools ?? []).includes("document_convert"),
    onlyTwoChildren: starts.length === 2 && audit.filter((x) => x.kind === "child").length === 2,
    whStillCompletedAfterRejections: lastRoleText(r, wh) === "QA-WH-MASK-DONE",
    leadDone: r.mock.requests.some((e) => e.decision?.content === "QA-LEAD-MASK-DONE"),
    toolErrorExcerpts: whTools.filter((t) => /unknown tool/.test(t)).slice(0, 2),
  };
  a.ok = a.exitZero && a.settled && a.whRolePrompt && a.whHidesDelegate && a.whHidesGoal && a.whRawDelegateRejected && a.whRawGoalRejected && a.pmHidesGoal && a.pmHasWait && a.pmDocumentGated && a.leadHasDelegateAndWait && a.leadDocHidden && a.onlyTwoChildren && a.whStillCompletedAfterRejections && a.leadDone;
  fs.writeFileSync(path.join(r.base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), assertion: a, pmAudit }, null, 2));
  await r.mock.close();
  assert.equal(r.result.code, 0, `stderr=${r.meta.stderrTail.slice(-500)}`);
  assert.equal(a.ok, true, JSON.stringify({ ...a, whTools: undefined }));
});

function lastRoleText(r, viewsForRole) {
  const idxs = r.views.map((v, i) => roleOfView(v) === roleOfView(viewsForRole[0]) ? i : -1).filter((i) => i >= 0);
  return r.mock.requests[idxs.at(-1)]?.decision?.content ?? null;
}

test("P6/U2 cold restart on the production bundle: a fresh process resumes the same root and cold-resumes the same PM child with role prompt + mask before its first request", async () => {
  const group = "enforcement"; const name = "cold-1"; const base = qaBase(group, name);
  const mock = await startMockLlm({
    script({ body }) {
      const msgs = body.messages ?? [];
      const sys = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      const joined = msgs.map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")).join("\n");
      const n = msgs.filter((m) => m.role === "tool").length;
      if (sys.includes("PRW ROLE: pm")) return { content: joined.includes("QA-COLD-MSG") ? "QA-PM-COLD-2" : "QA-PM-COLD-1" };
      if (sys.includes("PRW ROLE: lead")) {
        if (joined.includes("QA-PM-COLD-2")) return { content: "QA-LEAD-BOOT2-DONE" };
        if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "pm", task: "QA-PM-COLD-TASK: reply QA-PM-COLD-1 only.", label: "qa-pm-cold" } }] };
        if (n === 1) return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: 60000 } }] };
        return { content: "QA-LEAD-BOOT1-DONE" };
      }
      return { content: "mock-title" };
    },
  });
  const iso = makeIsolatedHome(name, { homeRoot: base, extraBundles: ["@local/prw-spike-driver", "dsh-pjw"], links: { "@local/prw-spike-driver": DRIVER }, pluginDir: REPO_DIR });
  const providerOverlay = path.join(base, "mock-provider.yml");
  fs.writeFileSync(providerOverlay, mockProviderOverlay({ baseURL: mock.url }));
  const runtimeConfig = path.join(base, "qa-runtime-config.yml");
  fs.writeFileSync(runtimeConfig, ["- id: dsh-pjw", "  name: dsh-pjw", "  config:", "    roleDebug: true", ""].join("\n"));
  const commonArgs = ["--patch", ENV_OVERLAY, "--patch", providerOverlay, "--patch", runtimeConfig];
  const scenario1 = path.join(base, "scenario-boot1.json"); const out1 = path.join(base, "evidence1.json");
  fs.writeFileSync(scenario1, JSON.stringify({ mode: "run", task: "COLD-BOOT1: delegate to PM and report.", cwd: base, timeoutMs: 90000 }));
  const r1 = await runDsh({ home: iso.home, args: commonArgs, extraEnv: { PRW_SPIKE_DRIVER: scenario1, PRW_SPIKE_OUT: out1 }, timeoutMs: 140000 });
  const ev1 = fs.existsSync(out1) ? JSON.parse(fs.readFileSync(out1, "utf8")) : {};
  const store1 = JSON.parse(fs.readFileSync(path.join(iso.home, "prw", "role-identities.json"), "utf8"));
  const childId = Object.keys(store1.records)[0]; const rootId = ev1.sessionId;
  const reqAfter1 = mock.requests.length;
  const scenario2 = path.join(base, "scenario-boot2.json"); const out2 = path.join(base, "evidence2.json");
  fs.writeFileSync(scenario2, JSON.stringify({ mode: "cold-child", sessionId: rootId, preset: "prw-lead", cwd: base, messages: [{ childId, text: "QA-COLD-MSG: reply QA-PM-COLD-2 only." }], timeoutMs: 90000 }));
  const r2 = await runDsh({ home: iso.home, args: commonArgs, extraEnv: { PRW_SPIKE_DRIVER: scenario2, PRW_SPIKE_OUT: out2 }, timeoutMs: 140000 });
  const ev2 = fs.existsSync(out2) ? JSON.parse(fs.readFileSync(out2, "utf8")) : {};
  const views2 = mock.requests.slice(reqAfter1).map((_, i) => mock.view(reqAfter1 + i));
  const pm2 = views2.find((v) => roleOfView(v) === "pm");
  const lead2 = views2.filter((v) => roleOfView(v) === "lead");
  const audit2 = (ev2.roleState ?? []).filter((x) => x.ok);
  const a = {
    boot1ExitZero: r1.code === 0, boot2ExitZero: r2.code === 0,
    boot1Final: mock.requests.slice(0, reqAfter1).map((e) => e.decision?.content).filter(Boolean).at(-1) ?? null,
    sameRootSession: ev2.sessionId === rootId, childId,
    boot2PmRequest: Boolean(pm2),
    boot2PmRolePrompt: pm2?.system.includes("PRW ROLE: pm") ?? false,
    boot2PmTools: pm2?.tools ?? [],
    boot2PmWait: (pm2?.tools ?? []).includes("wait_agent") && (pm2?.tools ?? []).includes("prw_delegate"),
    boot2PmMasked: ["create_goal", "ask_user_question", "plugin_manager", "present", "cordis_inspect"].every((t) => !(pm2?.tools ?? []).includes(t)),
    boot2PmAuditResume: audit2.some((x) => x.role === "pm" && x.source === "resume" && x.agentId === childId),
    boot2LeadAuditResume: audit2.some((x) => x.role === "lead" && x.source === "resume"),
    boot2FreshAuditCount: audit2.length,
    boot2LeadSawPmNotice: lead2.some((v) => textOf(v).includes("QA-PM-COLD-2") && /Background subagent/.test(textOf(v))),
    boot2Final: mock.requests.slice(reqAfter1).map((e) => e.decision?.content).filter(Boolean).at(-1) ?? null,
    boot2LeadPrompt: lead2[0]?.system.includes("PRW ROLE: lead") ?? false,
    boot2Timeline: (ev2.timeline ?? []).filter((e) => !["tools/change", "session/event"].includes(e.type)).map((e) => e.type).slice(0, 25),
  };
  a.ok = a.boot1ExitZero && a.boot2ExitZero && a.sameRootSession && a.boot2PmRolePrompt && a.boot2PmWait && a.boot2PmMasked && a.boot2PmAuditResume && a.boot2LeadAuditResume && a.boot2FreshAuditCount === 2 && a.boot2LeadSawPmNotice && a.boot2Final === "QA-LEAD-BOOT2-DONE" && a.boot2LeadPrompt && a.boot1Final === "QA-LEAD-BOOT1-DONE";
  fs.writeFileSync(path.join(base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), assertion: a, audit2 }, null, 2));
  await mock.close();
  assert.equal(r1.code, 0); assert.equal(r2.code, 0, `boot2 stderr=${r2.stderr.slice(-800)}`);
  assert.equal(a.ok, true, JSON.stringify({ ...a, boot2PmTools: a.boot2PmTools.length, boot2Timeline: undefined }));
});
