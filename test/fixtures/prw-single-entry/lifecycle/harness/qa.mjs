// QA harness: boots the REAL production dsh-pjw bundle in an isolated DSH_HOME with a local mock LLM.
// Shared read-only by the five prw-single-entry-*.test.mjs files; evidence lands under T/runs/qa/<group>/<name>/.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startMockLlm } from "./mock-llm.mjs";
import { TASK_DIR, REPO_DIR, makeIsolatedHome, mockProviderOverlay, runDsh } from "./iso.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export { TASK_DIR, REPO_DIR, startMockLlm, makeIsolatedHome, mockProviderOverlay, runDsh };
export const DRIVER = path.join(HERE, "driver-bundle");
export const ENV_OVERLAY = path.join(HERE, "env-isolation.overlay.yml");
export const QA_RUNS = path.join(TASK_DIR, "runs", "qa");

export function qaBase(group, name) {
  const base = path.join(QA_RUNS, group, name);
  fs.mkdirSync(base, { recursive: true });
  return base;
}

/** Boot the production bundle (dsh-pjw from the repo) with optional host roleFaults injection. */
export async function bootProduction({ group, name, scenario, script, roleFaults, timeoutMs = 180000, env = {} }) {
  const base = qaBase(group, name);
  const mock = await startMockLlm({ script: script ?? (() => ({ content: "OK" })) });
  const iso = makeIsolatedHome(name, {
    homeRoot: base,
    extraBundles: ["@local/prw-spike-driver", "dsh-pjw"],
    links: { "@local/prw-spike-driver": DRIVER },
    pluginDir: REPO_DIR,
  });
  const providerOverlay = path.join(base, "mock-provider.yml");
  fs.writeFileSync(providerOverlay, mockProviderOverlay({ baseURL: mock.url }));
  const patches = ["--patch", ENV_OVERLAY, "--patch", providerOverlay];
  // QA-only host config: read-only role diagnostics (roleDebug) and optional targeted fault injection.
  // The shipped cordis.patch.yml host row carries no config, so production never enables either.
  {
    const faultsOverlay = path.join(base, "qa-runtime-config.yml");
    const lines = ["- id: dsh-pjw", "  name: dsh-pjw", "  config:", "    roleDebug: true"];
    if (Array.isArray(roleFaults) && roleFaults.length > 0) lines.push("    roleFaults:", ...roleFaults.map((f) => `      - ${f}`));
    lines.push("");
    fs.writeFileSync(faultsOverlay, lines.join("\n"));
    patches.push("--patch", faultsOverlay);
  }
  const scenarioPath = path.join(base, "scenario.json");
  fs.writeFileSync(scenarioPath, JSON.stringify({ ...scenario, startedAt: new Date().toISOString() }));
  const outPath = path.join(base, "evidence.json");
  fs.rmSync(outPath, { force: true });
  const result = await runDsh({ home: iso.home, args: patches, timeoutMs, extraEnv: { PRW_SPIKE_DRIVER: scenarioPath, PRW_SPIKE_OUT: outPath, ...env } });
  let evidence = null;
  try { evidence = JSON.parse(fs.readFileSync(outPath, "utf8")); } catch { evidence = null; }
  const views = mock.requests.map((_, i) => mock.view(i));
  const meta = {
    group, name, at: new Date().toISOString(), home: iso.home, base, roleFaults: roleFaults ?? [],
    exit: { code: result.code, timedOut: result.timedOut === true }, stderrTail: result.stderr.slice(-2500),
    evidencePath: outPath, mockRequests: mock.requests.length,
  };
  fs.writeFileSync(path.join(base, "run-meta.json"), JSON.stringify(meta, null, 2));
  if (evidence) fs.writeFileSync(path.join(base, "model-views.json"), JSON.stringify({ at: new Date().toISOString(), views }, null, 2));
  return { result, mock, evidence, views, iso, base, meta, providerOverlay };
}

export const textOf = (v) => (v?.messages ?? []).map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")).join("\n");
export const roleOfView = (v) => v.system.includes("PRW ROLE: lead") ? "lead" : v.system.includes("PRW ROLE: pm") ? "pm" : v.system.includes("PRW ROLE: wh") ? "wh" : v.system.includes("PRW ROLE: review") ? "review" : "other";
export const toolCallsOf = (v) => {
  const assistants = (v.messages ?? []).filter((m) => m.role === "assistant");
  const last = assistants[assistants.length - 1];
  return (last?.tool_calls ?? []).map((c) => ({ name: c.function?.name ?? c.name, args: c.function?.arguments ?? c.arguments }));
};
export const lastDecisionText = (mock, views, role) => {
  const entries = mock.requests.filter((_, i) => roleOfView(views[i]) === role);
  return entries.at(-1)?.decision?.content ?? null;
};

/** Shared mock script for a Lead -> PM -> WH nested flow (fast or timeout-rewait). */
export function nestedScript({ mode = "fast", whDelayMs = 0, pmFinal = "PM-FINAL: WH done", leadFinal = "LEAD-FINAL: nested done", whFinal = "WH-OK" } = {}) {
  return ({ body }) => {
    const msgs = body.messages ?? [];
    const sys = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
    const toolResults = msgs.filter((m) => m.role === "tool");
    const n = toolResults.length;
    if (sys.includes("PRW ROLE: lead")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "pm", task: "PM-TASK: delegate to WH and report after the WH notice.", label: "qa-pm" } }] };
      if (n === 1) return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: 60000 } }] };
      return { content: leadFinal };
    }
    if (sys.includes("PRW ROLE: pm")) {
      if (n === 0) return { toolCalls: [{ name: "prw_delegate", arguments: { role: "wh", task: "WH-TASK: reply WH-OK only.", label: "qa-wh" } }] };
      if (n === 1) return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: mode === "timeout" ? 10000 : 60000 } }] };
      if (mode === "timeout" && n === 2) {
        const firstWait = toolResults[1];
        const txt = typeof firstWait?.content === "string" ? firstWait.content : JSON.stringify(firstWait?.content ?? "");
        return { toolCalls: [{ name: "wait_agent", arguments: { timeout_ms: 60000 } }], reasoning: `first wait result: ${txt.slice(0, 120)}` };
      }
      return { content: pmFinal };
    }
    if (sys.includes("PRW ROLE: wh")) return { content: whFinal, delayMs: whDelayMs };
    return { content: "mock-title" };
  };
}

/** Shared assertion helper for the nested-wait timeline evidence. */
export function nestedAssertions({ evidence, views, mock, mode, pmFinal = "PM-FINAL: WH done", leadFinal = "LEAD-FINAL: nested done", whFinal = "WH-OK" }) {
  const ev = evidence ?? {};
  const timeline = ev.timeline ?? [];
  const created = timeline.filter((e) => e.type === "agent/created");
  const rootId = ev.sessionId;
  const pmCreated = created.find((e) => e.agent?.header?.origin === "subagent" && e.agent?.header?.parentSession === rootId);
  const whCreated = created.find((e) => e.agent?.header?.origin === "subagent" && pmCreated && e.agent?.header?.parentSession === pmCreated.agent.id);
  const pmId = pmCreated?.agent?.id ?? null; const whId = whCreated?.agent?.id ?? null;
  const lead = views.filter((v) => roleOfView(v) === "lead");
  const pm = views.filter((v) => roleOfView(v) === "pm");
  const wh = views.filter((v) => roleOfView(v) === "wh");
  const ends = timeline.filter((e) => e.type === "subagent/end").map((e) => ({ t: e.t, info: e.info }));
  const whEnd = ends.find((e) => e.info?.id === whId);
  const pmDisposed = timeline.find((e) => e.type === "agent/disposed" && e.agentId === pmId);
  const pmStatusBeforeWhEnd = [...timeline].filter((e) => e.type === "agent/status" && e.agentId === pmId && (!whEnd || e.t <= whEnd.t)).at(-1)?.status ?? null;
  const pmWaitCalls = pm.reduce((n, v) => n + toolCallsOf(v).filter((c) => c.name === "wait_agent").length, 0);
  const pmDelegateCalls = pm.reduce((n, v) => n + toolCallsOf(v).filter((c) => c.name === "prw_delegate").length, 0);
  const pmToolMsgs = pm.flatMap((v) => (v.messages ?? []).filter((m) => m.role === "tool").map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")));
  const noticeInPm = pm.some((v) => /Background subagent/.test(textOf(v)) && textOf(v).includes(whFinal));
  const noticeInLead = lead.some((v) => /Background subagent/.test(textOf(v)) && textOf(v).includes(pmFinal));
  const a = {
    exitZero: true, settled: ev.settled === true,
    pmIsRealSubagent: pmCreated?.agent?.header?.origin === "subagent" && pmCreated?.agent?.header?.parentSession === rootId && pmCreated?.agent?.header?.agentPreset === "prw-lead",
    whIsRealSubagent: whCreated?.agent?.header?.origin === "subagent" && whCreated?.agent?.header?.parentSession === pmId && whCreated?.agent?.header?.agentPreset === "prw-lead",
    pmRolePromptFirst: pm[0]?.system.includes("PRW ROLE: pm") ?? false,
    whRolePromptFirst: wh[0]?.system.includes("PRW ROLE: wh") ?? false,
    pmWaitAgentAvailable: (pm[0]?.tools ?? []).includes("wait_agent"),
    pmDelegateAvailable: (pm[0]?.tools ?? []).includes("prw_delegate"),
    whCannotDelegate: !(wh[0]?.tools ?? []).includes("prw_delegate"),
    whMasked: ["create_goal", "ask_user_question", "plugin_manager", "present", "cordis_inspect", "wait_agent", "send_message", "list_agents"].every((t) => !(wh[0]?.tools ?? []).includes(t)),
    pmWaitCalls, pmDelegateCalls,
    pmWaitTimeoutObserved: pmToolMsgs.some((t) => t.includes('"timedOut":true') || t.includes('timedOut: true')),
    pmWaitedAfterTimeout: mode !== "timeout" || pmWaitCalls >= 2,
    whEndAt: whEnd?.t ?? null, pmDisposedAt: pmDisposed?.t ?? null, pmStatusBeforeWhEnd,
    pmOnlineActiveAtWhEnd: Boolean(pmCreated) && (!pmDisposed || !whEnd || pmDisposed.t >= whEnd.t) && pmStatusBeforeWhEnd === "running",
    pmNotReleasedEarly: !pmDisposed || !whEnd || pmDisposed.t >= whEnd.t,
    noticeInPm, noticeInLead,
    finalTexts: { lead: lastDecisionText(mock, views, "lead"), pm: lastDecisionText(mock, views, "pm"), wh: lastDecisionText(mock, views, "wh") },
    roleAuditOk: (ev.roleState ?? []).filter((r) => r.ok).map((r) => ({ role: r.role, kind: r.kind, source: r.source, agentId: r.agentId })),
  };
  a.ok = a.settled && a.pmIsRealSubagent && a.whIsRealSubagent && a.pmRolePromptFirst && a.whRolePromptFirst && a.pmWaitAgentAvailable && a.pmDelegateAvailable && a.whCannotDelegate && a.whMasked && a.pmDelegateCalls === 1 && a.pmWaitCalls >= 1 && a.pmWaitedAfterTimeout && a.pmOnlineActiveAtWhEnd && a.pmNotReleasedEarly && a.noticeInPm && a.noticeInLead && a.finalTexts.lead === leadFinal && a.finalTexts.pm === pmFinal;
  return a;
}
