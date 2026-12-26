// Deterministic checks for the roundtable Task-Split seat output.
// Supports nested task trees: parallel / pulse / serial at every level.
export const SPLIT_MODES = Object.freeze(["parallel", "pulse", "serial"]);

function nonEmptyString(v) { return typeof v === "string" && v.trim().length > 0; }
function normScope(s) { return s.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase(); }
function hasOverlap(a, b) { return a.some(x => b.some(y => x === y || x.startsWith(y + "/") || y.startsWith(x + "/"))); }

/**
 * Validate a task-split tree. The Task-Split seat must:
 *  - prefer parallel when safe; serial/pulse require modeReason
 *  - cap every leaf's estimatedScale by the verified freeModelMaxScale
 *  - keep parallel siblings' write scopes disjoint
 *  - declare dependencies globally and never mark a dependent node parallel
 */
export function validateTaskSplit(plan) {
  const errors = [];
  const ids = new Set();
  if (!plan || typeof plan !== "object") return { ok: false, errors: ["plan must be an object"] };
  if (plan.seat !== "task-split") errors.push("seat must be 'task-split'");
  if (!Number.isFinite(plan.freeModelMaxScale) || plan.freeModelMaxScale <= 0) errors.push("freeModelMaxScale must be a positive number");
  if (!nonEmptyString(plan.freeModelScaleEvidence)) errors.push("freeModelScaleEvidence is required (snapshot/ledger/verified trial reference)");
  else if (/^(todo|tbd|unknown|none)$/i.test(plan.freeModelScaleEvidence.trim())) errors.push("freeModelScaleEvidence cannot be placeholder");
  if (plan.maxParallel !== undefined && (!Number.isInteger(plan.maxParallel) || plan.maxParallel <= 0)) errors.push("maxParallel must be a positive integer when given");
  if (!Array.isArray(plan.blocks) || plan.blocks.length === 0) {
    errors.push("blocks must be a non-empty array");
    return { ok: false, errors };
  }

  const allNodes = [];
  const effectiveScopes = new Map();

  function walk(node, path, siblings) {
    if (!node || typeof node !== "object") { errors.push(`${path} must be an object`); return []; }
    if (!nonEmptyString(node.id)) errors.push(`${path}.id required`);
    else if (ids.has(node.id)) errors.push(`duplicate block id: ${node.id}`);
    else ids.add(node.id);
    if (!nonEmptyString(node.objective)) errors.push(`${path}.objective required`);
    if (!SPLIT_MODES.includes(node.mode)) errors.push(`${path}.mode must be parallel|pulse|serial`);
    if (node.mode !== "parallel" && !nonEmptyString(node.modeReason)) errors.push(`${path}.modeReason is required for ${node.mode} (why parallel is not possible)`);
    if (!Array.isArray(node.dependsOn)) errors.push(`${path}.dependsOn must be an array`);
    else if (node.mode === "parallel" && node.dependsOn.length > 0) errors.push(`${path}.mode=parallel cannot depend on another block`);
    allNodes.push({ node, path });
    siblings.push({ node, path });

    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    if (hasChildren) {
      const childSibling = [];
      for (let i = 0; i < node.children.length; i++) walk(node.children[i], `${path}.children[${i}]`, childSibling);
      for (const child of childSibling) effectiveScopes.set(child.node.id, effectiveScopes.get(child.node.id) ?? []);
      // For a parallel parent, direct children must not share write scopes.
      if (node.mode === "parallel") {
        for (let i = 0; i < childSibling.length; i++) for (let j = i + 1; j < childSibling.length; j++) {
          const a = childSibling[i].node.id, b = childSibling[j].node.id;
          if (hasOverlap(effectiveScopes.get(a) ?? [], effectiveScopes.get(b) ?? [])) errors.push(`parallel children ${a} and ${b} have overlapping writeScope`);
        }
      }
    } else {
      if (!nonEmptyString(node.output)) errors.push(`${path}.output required for a leaf`);
      if (!nonEmptyString(node.verify)) errors.push(`${path}.verify required for a leaf`);
      if (!Array.isArray(node.writeScope) || node.writeScope.length === 0 || !node.writeScope.every(nonEmptyString)) errors.push(`${path}.writeScope must be a non-empty string array`);
      if (!Number.isFinite(node.estimatedScale) || node.estimatedScale <= 0) errors.push(`${path}.estimatedScale must be positive`);
      else if (Number.isFinite(plan.freeModelMaxScale) && node.estimatedScale > plan.freeModelMaxScale) errors.push(`${path}.estimatedScale ${node.estimatedScale} exceeds freeModelMaxScale ${plan.freeModelMaxScale}`);
    }
    const leafScopes = hasChildren ? node.children.flatMap(c => effectiveScopes.get(c.id) ?? []) : (Array.isArray(node.writeScope) ? node.writeScope.filter(nonEmptyString).map(normScope) : []);
    effectiveScopes.set(node.id, leafScopes);
    return leafScopes;
  }

  const top = [];
  for (let i = 0; i < plan.blocks.length; i++) walk(plan.blocks[i], `blocks[${i}]`, top);
  // A parallel top-level set must also have disjoint effective write scopes.
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
    const a = top[i].node.id, b = top[j].node.id;
    if (top[i].node.mode === "parallel" && top[j].node.mode === "parallel" && hasOverlap(effectiveScopes.get(a) ?? [], effectiveScopes.get(b) ?? [])) errors.push(`parallel blocks ${a} and ${b} have overlapping writeScope`);
  }
  for (const { node, path } of allNodes) {
    for (const dep of (Array.isArray(node.dependsOn) ? node.dependsOn : [])) {
      if (dep === node.id) errors.push(`${path}: ${node.id} depends on itself`);
      else if (!ids.has(dep)) errors.push(`${path}: ${node.id} depends on unknown ${dep}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function countLeafTasks(plan) {
  let n = 0;
  const visit = (node) => Array.isArray(node.children) && node.children.length ? node.children.forEach(visit) : n++;
  (plan?.blocks ?? []).forEach(visit);
  return n;
}
