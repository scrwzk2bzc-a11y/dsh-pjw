// QA-NESTED-WAIT: V2b/U9 on the REAL production single preset + role runtime + prw_delegate, isolated DSH_HOME, mock LLM.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootProduction, nestedScript, nestedAssertions, TASK_DIR } from "./fixtures/prw-single-entry/lifecycle/harness/qa.mjs";

const task = "NESTED-QA: delegate to PM and report the final nested result.";
const runCase = async (mode, name, whDelayMs = 0) => {
  const r = await bootProduction({
    group: "nested-wait", name,
    scenario: { mode: "run", task, cwd: path.join(TASK_DIR, "runs", "qa", "nested-wait", name), timeoutMs: 140000 },
    script: nestedScript({ mode, whDelayMs }),
    timeoutMs: 180000,
  });
  const a = nestedAssertions({ evidence: r.evidence, views: r.views, mock: r.mock, mode });
  a.exitZero = r.result.code === 0 && r.result.timedOut !== true;
  a.ok = a.ok && a.exitZero;
  fs.writeFileSync(path.join(r.base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), mode, assertion: a }, null, 2));
  await r.mock.close();
  return { r, a };
};

test("V2b/U9 positive fast: PM keeps wait_agent in flight; WH notice is consumed by PM and PM final reaches Lead", async () => {
  const { r, a } = await runCase("fast", "fast-1", 0);
  assert.equal(r.result.code, 0, `exit=${r.result.code} stderr=${r.meta.stderrTail.slice(-500)}`);
  assert.notEqual(r.result.timedOut, true, "process must exit on its own, not be killed by timeout");
  assert.equal(a.settled, true);
  assert.equal(a.pmIsRealSubagent, true, JSON.stringify(a.roleAuditOk));
  assert.equal(a.whIsRealSubagent, true);
  assert.equal(a.pmRolePromptFirst && a.whRolePromptFirst, true);
  assert.equal(a.pmWaitAgentAvailable && a.pmDelegateAvailable, true);
  assert.equal(a.whCannotDelegate && a.whMasked, true);
  assert.equal(a.pmDelegateCalls, 1);
  assert.ok(a.pmWaitCalls >= 1);
  assert.equal(a.pmOnlineActiveAtWhEnd, true, `status=${a.pmStatusBeforeWhEnd} whEnd=${a.whEndAt} pmDisposed=${a.pmDisposedAt}`);
  assert.equal(a.pmNotReleasedEarly, true);
  assert.equal(a.noticeInPm, true);
  assert.equal(a.noticeInLead, true);
  assert.equal(a.finalTexts.lead, "LEAD-FINAL: nested done");
  assert.equal(a.finalTexts.pm, "PM-FINAL: WH done");
  assert.equal(a.ok, true);
});

test("V2b/U9 positive timeout rewait: wait_agent returns timedOut:true before WH settles; PM waits again and still receives the notice", async () => {
  const { r, a } = await runCase("timeout", "timeout-1", 11500);
  assert.equal(r.result.code, 0, `exit=${r.result.code} stderr=${r.meta.stderrTail.slice(-500)}`);
  assert.notEqual(r.result.timedOut, true, "process must exit on its own, not be killed by timeout");
  assert.equal(a.settled, true);
  assert.equal(a.pmIsRealSubagent && a.whIsRealSubagent, true);
  assert.equal(a.pmWaitAgentAvailable && a.pmDelegateAvailable && a.whCannotDelegate, true);
  assert.equal(a.pmDelegateCalls, 1);
  assert.ok(a.pmWaitCalls >= 2, `PM called wait_agent ${a.pmWaitCalls} times`);
  assert.equal(a.pmWaitTimeoutObserved, true, "first wait returned timedOut:true");
  assert.equal(a.pmWaitedAfterTimeout, true);
  assert.equal(a.pmOnlineActiveAtWhEnd, true, `status=${a.pmStatusBeforeWhEnd} whEnd=${a.whEndAt} pmDisposed=${a.pmDisposedAt}`);
  assert.equal(a.noticeInPm && a.noticeInLead, true);
  assert.equal(a.finalTexts.lead, "LEAD-FINAL: nested done");
  assert.equal(a.finalTexts.pm, "PM-FINAL: WH done");
  assert.equal(a.ok, true);
});
