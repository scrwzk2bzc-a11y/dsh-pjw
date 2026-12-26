import test from "node:test";
import assert from "node:assert/strict";
import { REVIEW_DIMENSIONS, PASS_LINES, weightedScore, evaluateReview } from "../lib/prw-review.mjs";

const base = { direction: 90, feasibility: 88, engineering: 86, riskCost: 85, delivery: 88 };

test("original five weights sum to 100 and L2/L3 lines are 85/90", () => {
  assert.equal(REVIEW_DIMENSIONS.reduce((s, d) => s + d.weight, 0), 100);
  assert.deepEqual(PASS_LINES, { L2: 85, L3: 90 });
});

test("weighted score matches original rubric: 88.0", () => {
  assert.equal(weightedScore(base), 88);
});

test("L2 passes at 88, L3 at 88 fails", () => {
  assert.equal(evaluateReview({ level: "L2", scores: base }).pass, true);
  const l3 = evaluateReview({ level: "L3", scores: base });
  assert.equal(l3.pass, false);
  assert.ok(l3.reasons.includes("score<90"));
});

test("direction or feasibility below 75 fails even with high total", () => {
  const lowDirection = { ...base, direction: 74 };
  const r = evaluateReview({ level: "L2", scores: lowDirection });
  assert.equal(r.pass, false);
  assert.ok(r.reasons.includes("direction<75"));
  const lowFeasible = { ...base, feasibility: 74 };
  assert.ok(evaluateReview({ level: "L2", scores: lowFeasible }).reasons.includes("feasibility<75"));
});

test("true blocker cannot be offset by high score", () => {
  const perfect = { direction: 100, feasibility: 100, engineering: 100, riskCost: 100, delivery: 100 };
  const r = evaluateReview({ level: "L2", scores: perfect, blockers: { trueBlockers: 1 } });
  assert.equal(r.pass, false);
  assert.equal(r.score, 70);
  assert.ok(r.reasons.includes("true-blockers:1"));
});

test("fatal zeroes score; minor deductions apply 5 per complete 3", () => {
  const perfect = { direction: 100, feasibility: 100, engineering: 100, riskCost: 100, delivery: 100 };
  const fatal = evaluateReview({ level: "L2", scores: perfect, blockers: { fatal: true } });
  assert.equal(fatal.score, 0);
  assert.equal(fatal.pass, false);
  assert.equal(evaluateReview({ level: "L2", scores: perfect, blockers: { minorCount: 2 } }).score, 100);
  assert.equal(evaluateReview({ level: "L2", scores: perfect, blockers: { minorCount: 3 } }).score, 95);
});

test("importantOther caps deduction at 10 per dimension", () => {
  const perfect = { direction: 100, feasibility: 100, engineering: 100, riskCost: 100, delivery: 100 };
  const r = evaluateReview({ level: "L2", scores: perfect, blockers: { importantOther: { engineering: 2, riskCost: 1 } } });
  assert.equal(r.score, 80);
});
