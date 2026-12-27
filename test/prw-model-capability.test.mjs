import test from "node:test";
import assert from "node:assert/strict";
import { deriveModelScores, scoreProbeResults, buildCapabilityLedger } from "../lib/prw-model-capability.mjs";

function result(provider, model, task, over = {}) {
  return { provider, model, task, http_ok: true, status: 200, elapsed_s: 1, correct: false, exact_format: false, ...over };
}
function fullProbe() {
  const p = "openrouter", m = "fast/good:free";
  return {
    models: [[p, m], ["nvidia", "slow/model"]],
    results: [
      result(p, m, "reason_snail", { correct: true, exact_format: true }),
      result(p, m, "reason_coins", { correct: true, exact_format: true }),
      result(p, m, "format_json", { correct: true, exact_format: true }),
      result(p, m, "tool_weather", { correct: true, exact_format: true }),
      result("nvidia", "slow/model", "reason_snail", { correct: true, exact_format: true, elapsed_s: 20 }),
      result("nvidia", "slow/model", "reason_coins", { correct: true, exact_format: true, elapsed_s: 120 }),
      result("nvidia", "slow/model", "format_json", { correct: true, exact_format: true, elapsed_s: 10 }),
      { provider: "nvidia", model: "slow/model", task: "tool_weather", http_ok: false, error: "ReadTimeout" },
    ],
  };
}

test("deriveModelScores follows the fixed five-dimension formula", () => {
  const { scores, evidence } = deriveModelScores([
    result("p", "m", "reason_snail", { correct: true, exact_format: true, elapsed_s: 2 }),
    result("p", "m", "reason_coins", { correct: true, exact_format: true, elapsed_s: 4 }),
    result("p", "m", "format_json", { correct: true, exact_format: true, elapsed_s: 1 }),
    result("p", "m", "tool_weather", { correct: true, exact_format: true, elapsed_s: 3 }),
  ]);
  assert.deepEqual(scores, { direction: 100, feasibility: 100, engineering: 100, riskCost: 70, delivery: 100 });
  assert.equal(evidence.medianSuccessLatencySec, 2.5);
});

test("scoreProbeResults computes weighted score, L2/L3 flags and BLOCKED for insufficient successes", () => {
  const probe = fullProbe();
  const { scored, blocked } = scoreProbeResults(probe);
  const fast = scored.find(x => x.provider === "openrouter");
  assert.equal(fast.weighted, 97);
  assert.equal(fast.L2.pass, true);
  assert.equal(fast.L3.pass, true);
  const slow = scored.find(x => x.provider === "nvidia");
  assert.deepEqual(slow.scores, { direction: 100, feasibility: 75, engineering: 65, riskCost: 70, delivery: 75 });
  assert.equal(slow.weighted, 80.5);
  assert.equal(slow.L2.pass, false);
  assert.equal(blocked.length, 0);
  const failed = scoreProbeResults({ models: [["openrouter", "x"]], results: [1, 2, 3, 4].map(i => ({ provider: "openrouter", model: "x", task: "t" + i, http_ok: false, status: 429 })) });
  assert.equal(failed.scored.length, 0);
  assert.equal(failed.blocked.length, 1);
  assert.match(failed.blocked[0].reason, /429/);
});

test("Vercel Beam riskCost=60 and explicit risk overrides are honored", () => {
  const results = ["reason_snail", "reason_coins", "format_json", "tool_weather"].map(t => result("vercel-ai-gateway", "reflection/beam-contributor", t, { correct: true, exact_format: true }));
  const { scored } = scoreProbeResults({ models: [["vercel-ai-gateway", "reflection/beam-contributor"]], results });
  assert.equal(scored[0].scores.riskCost, 60);
  assert.equal(scored[0].weighted, 96);
  const over = scoreProbeResults({ models: [["vercel-ai-gateway", "reflection/beam-contributor"]], results }, { riskCostOverrides: { "vercel-ai-gateway/reflection/beam-contributor": 55 } });
  assert.equal(over.scored[0].scores.riskCost, 55);
});

test("buildCapabilityLedger accounts for every static eligible model as scored or BLOCKED", () => {
  const probe = fullProbe();
  const scan = { eligibleLargeFree: [{ provider: "openrouter", id: "fast/good:free" }, { provider: "nvidia", id: "slow/model" }, { provider: "nvidia", id: "missing/model" }] };
  const ledger = buildCapabilityLedger({ probe, scan, blockedReasons: { "nvidia/missing/model": "404 in smoke" } });
  assert.equal(ledger.scored.length, 2);
  assert.equal(ledger.blocked.length, 1);
  assert.equal(ledger.blocked[0].model, "missing/model");
  assert.equal(ledger.blocked[0].reason, "404 in smoke");
  assert.equal(ledger.weights.length, 5);
  assert.equal(ledger.passLines.L2, 85);
});
