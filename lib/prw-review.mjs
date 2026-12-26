// Deterministic Review scoring from the original five-dimension rules.
export const REVIEW_DIMENSIONS = Object.freeze([
  { id: "direction", label: "方向正确性", weight: 30, min: 75 },
  { id: "feasibility", label: "可行性", weight: 30, min: 75 },
  { id: "engineering", label: "工程可控性", weight: 15 },
  { id: "riskCost", label: "风险与成本", weight: 10 },
  { id: "delivery", label: "交付完整性", weight: 15 },
]);

export const PASS_LINES = Object.freeze({ L2: 85, L3: 90 });

function assertInteger(value, name) {
  if (!Number.isInteger(value) || value < 0) throw new TypeError(`${name} must be a non-negative integer`);
}

export function weightedScore(scores) {
  let total = 0;
  for (const dim of REVIEW_DIMENSIONS) {
    const value = Number(scores?.[dim.id]);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new TypeError(`score ${dim.id} must be between 0 and 100`);
    }
    total += value * dim.weight / 100;
  }
  return Math.round(total * 100) / 100;
}

/**
 * @param {{level?: 'L2'|'L3', scores: Record<string, number>, blockers?: {
 *   fatal?: boolean, trueBlockers?: number, importantSecurity?: number,
 *   importantOther?: Record<string, number>|number, minorCount?: number
 * }}} input
 */
export function evaluateReview(input) {
  const level = input?.level ?? "L2";
  if (!(level in PASS_LINES)) throw new TypeError("level must be L2 or L3");
  const threshold = PASS_LINES[level];
  const scores = input?.scores ?? {};
  const b = input?.blockers ?? {};
  const fatal = b.fatal === true;
  const trueBlockers = b.trueBlockers ?? 0;
  const importantSecurity = b.importantSecurity ?? 0;
  const minorCount = b.minorCount ?? 0;
  for (const [name, value] of Object.entries({ trueBlockers, importantSecurity, minorCount })) assertInteger(value, name);

  let weighted = weightedScore(scores);
  let deductions = 0;
  if (fatal) {
    weighted = 0;
  } else {
    deductions += trueBlockers * 30 + importantSecurity * 10 + Math.floor(minorCount / 3) * 5;
    if (typeof b.importantOther === "number") {
      assertInteger(b.importantOther, "importantOther");
      deductions += Math.min(10, b.importantOther * 10);
    } else if (b.importantOther && typeof b.importantOther === "object") {
      for (const [dim, count] of Object.entries(b.importantOther)) {
        assertInteger(count, `importantOther.${dim}`);
        deductions += Math.min(10, count * 10);
      }
    }
  }

  const score = Math.max(0, Math.round((weighted - deductions) * 100) / 100);
  const reasons = [];
  if (fatal) reasons.push("fatal");
  if (trueBlockers > 0) reasons.push(`true-blockers:${trueBlockers}`);
  const direction = Number(scores.direction);
  const feasibility = Number(scores.feasibility);
  if (!(direction >= 75)) reasons.push("direction<75");
  if (!(feasibility >= 75)) reasons.push("feasibility<75");
  if (score < threshold) reasons.push(`score<${threshold}`);

  return { level, threshold, weighted, deductions, score, pass: reasons.length === 0, reasons };
}
