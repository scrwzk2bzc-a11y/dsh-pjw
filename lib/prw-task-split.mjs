// Deterministic checks for the roundtable Task-Split seat output.
export const SPLIT_MODES = Object.freeze(["parallel", "pulse", "serial"]);

function nonEmptyString(v) { return typeof v === "string" && v.trim().length > 0; }
function orderedScopes(block) {
  if (!Array.isArray(block.writeScope) || block.writeScope.length === 0 || !block.writeScope.every(nonEmptyString)) return null;
  return block.writeScope.map(s => s.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase());
}
function overlaps(a, b) {
  return a.some(x => b.some(y => x === y || x.startsWith(y + "/") || y.startsWith(x + "/")));
}

/**
 * Validate a task-split plan from the Task-Split seat.
 * Scale rule: every block's estimatedScale must not exceed the verified
 * maximum scale of the free model for that role/task type (freeModelMaxScale).
 */
export function validateTaskSplit(plan) {
  const errors = [];
  if (!plan || typeof plan !== "object") return { ok: false, errors: ["plan must be an object"] };
  if (plan.seat !== "task-split") errors.push("seat must be 'task-split'");
  if (!Number.isFinite(plan.freeModelMaxScale) || plan.freeModelMaxScale <= 0) errors.push("freeModelMaxScale must be a positive number");
  if (!nonEmptyString(plan.freeModelScaleEvidence)) errors.push("freeModelScaleEvidence is required (snapshot/ledger/verified trial reference)");
  if (plan.freeModelScaleEvidence && /^(todo|tbd|unknown|none)$/i.test(plan.freeModelScaleEvidence.trim())) errors.push("freeModelScaleEvidence cannot be placeholder");
  if (!Array.isArray(plan.blocks) || plan.blocks.length === 0) {
    errors.push("blocks must be a non-empty array");
    return { ok: false, errors };
  }
  const ids = new Set();
  const normalized = [];
  plan.blocks.forEach((b, i) => {
    const name = `blocks[${i}]`;
    if (!b || typeof b !== "object") { errors.push(`${name} must be an object`); return; }
    if (!nonEmptyString(b.id)) errors.push(`${name}.id required`);
    else if (ids.has(b.id)) errors.push(`duplicate block id: ${b.id}`);
    else ids.add(b.id);
    if (!nonEmptyString(b.objective)) errors.push(`${name}.objective required`);
    if (!nonEmptyString(b.output)) errors.push(`${name}.output required`);
    if (!nonEmptyString(b.verify)) errors.push(`${name}.verify required`);
    if (!SPLIT_MODES.includes(b.mode)) errors.push(`${name}.mode must be parallel|pulse|serial`);
    if (!Number.isFinite(b.estimatedScale) || b.estimatedScale <= 0) errors.push(`${name}.estimatedScale must be positive`);
    else if (Number.isFinite(plan.freeModelMaxScale) && b.estimatedScale > plan.freeModelMaxScale) errors.push(`${name}.estimatedScale ${b.estimatedScale} exceeds freeModelMaxScale ${plan.freeModelMaxScale}`);
    if (!Array.isArray(b.dependsOn)) errors.push(`${name}.dependsOn must be an array`);
    const scopes = orderedScopes(b);
    if (!scopes) errors.push(`${name}.writeScope must be a non-empty string array`);
    if (b.mode === "parallel" && Array.isArray(b.dependsOn) && b.dependsOn.length > 0) errors.push(`${name}.mode=parallel cannot depend on another block`);
    normalized.push({ ...b, scopes });
  });
  for (const b of plan.blocks) {
    for (const dep of (Array.isArray(b.dependsOn) ? b.dependsOn : [])) {
      if (dep === b.id) errors.push(`block ${b.id} depends on itself`);
      else if (!ids.has(dep)) errors.push(`block ${b.id} depends on unknown ${dep}`);
    }
  }
  for (let i = 0; i < normalized.length; i++) {
    for (let j = i + 1; j < normalized.length; j++) {
      const a = normalized[i], b = normalized[j];
      if (a.mode === "parallel" && b.mode === "parallel" && a.scopes && b.scopes && overlaps(a.scopes, b.scopes)) {
        errors.push(`parallel blocks ${a.id} and ${b.id} have overlapping writeScope`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}
