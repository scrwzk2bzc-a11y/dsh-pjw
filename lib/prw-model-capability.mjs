// Provisional model-capability ledger using the Review five-dimension weights.
// This is a small-sample capability probe score, not a PRW Review PASS.
import { evaluateReview, REVIEW_DIMENSIONS, PASS_LINES } from "./prw-review.mjs";

export const CAPABILITY_SCORING = Object.freeze({
  status: "provisional-small-sample",
  tasks: ["reason_snail", "reason_coins", "format_json", "tool_weather"],
  weights: REVIEW_DIMENSIONS,
  passLines: PASS_LINES,
  anchors: {
    direction: "50 + 25 * correct reasoning answers (2 reasoning tasks)",
    feasibility: "50 + 25 * passed feasibility tasks (strict JSON + tool call, 2 tasks)",
    engineering: "100 - latency penalties on median successful latency (>5s -10, >30s -10, >90s -15) - 25 per failed/timed-out task; floor 0",
    riskCost: "70 = free verified, privacy/retention not fully verified; 60 = explicit contributor training term; overrides accepted",
    delivery: "25 * tasks completed to exact requested format (4 tasks)",
  },
  minimumSuccessesForScore: 3,
  note: "A provisional capability-ledger score from the four-task probe; it is not a formal Review verdict or complete role certification.",
});

export const DEFAULT_RISK_COST = 70;
export const TRAINING_RISK_COST = 60;

function modelKey(provider, model) { return `${provider}/${model}`; }

/** Compute five raw dimensions and L2/L3 reference results for one model probe. */
export function deriveModelScores(results, { riskCost = DEFAULT_RISK_COST } = {}) {
  const rs = Array.isArray(results) ? results : [];
  const success = rs.filter(r => r.http_ok === true && r.status === 200);
  const byTask = Object.fromEntries(rs.map(r => [r.task, r]));
  const reasonPass = rs.filter(r => String(r.task).startsWith("reason_") && r.correct === true).length;
  const feasiblePass = ["format_json", "tool_weather"].filter(t => byTask[t]?.correct === true).length;
  const exactPass = rs.filter(r => r.exact_format === true).length;
  const lat = success.map(r => Number(r.elapsed_s)).filter(Number.isFinite).sort((a, b) => a - b);
  const median = !lat.length ? Infinity : (lat.length % 2 ? lat[(lat.length - 1) / 2] : (lat[lat.length / 2 - 1] + lat[lat.length / 2]) / 2);
  const failures = rs.length - success.length;
  let engineering = 100;
  if (median > 5) engineering -= 10;
  if (median > 30) engineering -= 10;
  if (median > 90) engineering -= 15;
  engineering -= 25 * failures;
  engineering = Math.max(0, engineering);
  const scores = {
    direction: 50 + 25 * reasonPass,
    feasibility: 50 + 25 * feasiblePass,
    engineering,
    riskCost,
    delivery: 25 * exactPass,
  };
  return { scores, evidence: { tasksSuccess: success.length, tasksTotal: rs.length, failures, medianSuccessLatencySec: Number.isFinite(median) ? Number(median.toFixed(2)) : null, reasonPass, feasiblePass, exactPass } };
}

/** Score a probe JSON (models + 4 tasks x each model results). */
export function scoreProbeResults(probe, { riskCostOverrides = {}, blockedReasons = {} } = {}) {
  const models = Array.isArray(probe?.models)
    ? probe.models.map(x => Array.isArray(x) ? { provider: x[0], model: x[1] } : x)
    : [...new Set((probe?.results ?? []).map(r => JSON.stringify([r.provider, r.model])))].map(s => { const [provider, model] = JSON.parse(s); return { provider, model }; });
  const scored = [], blocked = [];
  for (const m of models) {
    const rs = (probe?.results ?? []).filter(r => r.provider === m.provider && r.model === m.model);
    const success = rs.filter(r => r.http_ok === true && r.status === 200);
    if (success.length < CAPABILITY_SCORING.minimumSuccessesForScore) {
      const reasons = [];
      if (rs.some(r => r.status === 429)) reasons.push("HTTP 429 rate limit on current requests");
      if (rs.some(r => /ReadTimeout/i.test(r.error || ""))) reasons.push("request timeout");
      blocked.push({ provider: m.provider, model: m.model, status: "BLOCKED", reason: reasons.join("; ") || `fewer than ${CAPABILITY_SCORING.minimumSuccessesForScore} successful tasks`, sample: rs.map(r => ({ task: r.task, status: r.status ?? null, http_ok: r.http_ok === true, error: r.error ?? null })) });
      continue;
    }
    const key = modelKey(m.provider, m.model);
    const risk = Object.prototype.hasOwnProperty.call(riskCostOverrides, key) ? Number(riskCostOverrides[key]) : (m.provider === "vercel-ai-gateway" && /beam-contributor/i.test(m.model) ? TRAINING_RISK_COST : DEFAULT_RISK_COST);
    const { scores, evidence } = deriveModelScores(rs, { riskCost: risk });
    const l2 = evaluateReview({ level: "L2", scores });
    const l3 = evaluateReview({ level: "L3", scores });
    scored.push({
      provider: m.provider, model: m.model, scores, weighted: l2.weighted, score: l2.score,
      L2: { threshold: l2.threshold, pass: l2.pass, reasons: l2.reasons },
      L3: { threshold: l3.threshold, pass: l3.pass, reasons: l3.reasons },
      evidence: { ...evidence, testDetails: rs.map(r => ({ task: r.task, http: r.status ?? null, success: r.http_ok === true, correct: r.correct === true, exact_format: r.exact_format === true, elapsed_s: r.elapsed_s ?? null, finish_reason: r.finish_reason ?? null, error: r.error ?? null })) },
    });
  }
  return { scored, blocked };
}

/** Merge probe scores with the static free-model report; every eligible model is either scored or explicitly BLOCKED. */
export function buildCapabilityLedger({ probe, scan, riskCostOverrides = {}, blockedReasons = {} } = {}) {
  const { scored, blocked } = scoreProbeResults(probe, { riskCostOverrides, blockedReasons });
  const seen = new Set([...scored, ...blocked].map(x => modelKey(x.provider, x.model)));
  const blockedList = Array.isArray(blocked) ? blocked : [];
  for (const c of scan?.eligibleLargeFree ?? []) {
    const k = modelKey(c.provider, c.id);
    if (seen.has(k)) continue;
    const reason = blockedReasons[k] ?? c.blockedReason ?? "not in current probe / no current successful smoke; not scored";
    blockedList.push({ provider: c.provider, model: c.id, status: "BLOCKED", reason });
  }
  return {
    schema: "prw-model-capability-ledger/1",
    date: probe?.date ?? new Date().toISOString().slice(0, 10),
    status: CAPABILITY_SCORING.status,
    note: CAPABILITY_SCORING.note,
    method: CAPABILITY_SCORING,
    weights: REVIEW_DIMENSIONS,
    passLines: PASS_LINES,
    scored, blocked: blockedList,
    pending: "BLOCKED candidates cannot be scored until a current probe/free smoke passes; re-run the probe when they recover.",
  };
}
