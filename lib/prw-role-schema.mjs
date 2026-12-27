// Pure PRW role schema validation. No DSH imports, no file/network side effects, never registers a preset.

export const ROLE_FIELDS = Object.freeze([
  "id", "displayName", "duty", "prompt", "toolWhitelist", "requiredTools",
  "allowedChildRoles", "waitRequirement", "modelPolicy", "budgetPolicy",
]);
export const WAIT_TOOL = "wait_agent";
export const DELEGATE_TOOL = "prw_delegate";
export const MODEL_POLICY_MODES = Object.freeze(["inherit"]);
const ID_RE = /^[a-z][a-z0-9-]*$/;

const isNonEmptyString = (value) => typeof value === "string" && value.trim().length > 0;
const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0);

function validateModelPolicy(policy, errors, where) {
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) { errors.push(`${where}: modelPolicy must be an object`); return; }
  if (!MODEL_POLICY_MODES.includes(policy.mode)) errors.push(`${where}: illegal modelPolicy.mode ${JSON.stringify(policy.mode)} (allowed: ${MODEL_POLICY_MODES.join(", ")})`);
  if (policy.provider !== undefined || policy.model !== undefined) errors.push(`${where}: modelPolicy must not hardcode provider/model names in the role record`);
}

function validateBudgetPolicy(policy, errors, where) {
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) { errors.push(`${where}: budgetPolicy must be an object`); return; }
  const v = policy.maxDelegationsPerTurn;
  if (v !== null && !(Number.isSafeInteger(v) && v > 0)) errors.push(`${where}: budgetPolicy.maxDelegationsPerTurn must be null or a positive safe integer`);
}

/** Validate one role record shape (child-role existence/graph checks are table-level). @returns {{ok:boolean,errors:string[]}} */
export function validateRole(role) {
  const errors = [];
  const where = role && typeof role === "object" && typeof role.id === "string" ? `role ${role.id}` : "role";
  if (!role || typeof role !== "object" || Array.isArray(role)) return { ok: false, errors: ["role must be an object"] };
  for (const field of ROLE_FIELDS) {
    if (role[field] === undefined) errors.push(`${where}: missing field ${field}`);
  }
  if (!isNonEmptyString(role.id) || !ID_RE.test(role.id)) errors.push(`${where}: id must match ${ID_RE}`);
  if (!isNonEmptyString(role.displayName)) errors.push(`${where}: displayName must be a non-empty string`);
  if (!isNonEmptyString(role.duty)) errors.push(`${where}: duty must be a non-empty string`);
  if (!isNonEmptyString(role.prompt)) errors.push(`${where}: prompt must be a non-empty string`);
  if (!isStringArray(role.toolWhitelist) || role.toolWhitelist.length === 0) errors.push(`${where}: toolWhitelist must be a non-empty string array`);
  else {
    if (new Set(role.toolWhitelist).size !== role.toolWhitelist.length) errors.push(`${where}: toolWhitelist must not contain duplicates`);
    if (role.toolWhitelist.includes("run_code")) errors.push(`${where}: toolWhitelist must not name the PTC transport run_code`);
  }
  if (!Array.isArray(role.requiredTools) || !role.requiredTools.every((item) => typeof item === "string" && item.length > 0)) errors.push(`${where}: requiredTools must be a string array`);
  else if (Array.isArray(role.toolWhitelist) && role.requiredTools.some((name) => !role.toolWhitelist.includes(name))) errors.push(`${where}: requiredTools must be a subset of toolWhitelist`);
  if (!Array.isArray(role.allowedChildRoles) || !role.allowedChildRoles.every((item) => typeof item === "string" && item.length > 0)) errors.push(`${where}: allowedChildRoles must be a string array`);
  else if (new Set(role.allowedChildRoles).size !== role.allowedChildRoles.length) errors.push(`${where}: allowedChildRoles must not contain duplicates`);
  validateModelPolicy(role.modelPolicy, errors, where);
  validateBudgetPolicy(role.budgetPolicy, errors, where);

  const wait = role.waitRequirement;
  if (!wait || typeof wait !== "object" || Array.isArray(wait) || typeof wait.required !== "boolean") {
    errors.push(`${where}: waitRequirement must be an object with boolean required`);
  } else {
    const delegating = Array.isArray(role.allowedChildRoles) && role.allowedChildRoles.length > 0;
    if (delegating) {
      if (wait.required !== true) errors.push(`${where}: delegating role must require in-flight waiting (waitRequirement.required=true)`);
      if (wait.tool !== WAIT_TOOL) errors.push(`${where}: delegating role waitRequirement.tool must be ${WAIT_TOOL}`);
      if (!isNonEmptyString(wait.rule)) errors.push(`${where}: delegating role must state a non-empty waitRequirement.rule`);
      if (Array.isArray(role.toolWhitelist) && !role.toolWhitelist.includes(WAIT_TOOL)) errors.push(`${where}: delegating role toolWhitelist must retain ${WAIT_TOOL}`);
      if (Array.isArray(role.toolWhitelist) && !role.toolWhitelist.includes(DELEGATE_TOOL)) errors.push(`${where}: delegating role toolWhitelist must include ${DELEGATE_TOOL}`);
    } else {
      if (wait.required !== false) errors.push(`${where}: leaf role must set waitRequirement.required=false`);
      if (Array.isArray(role.toolWhitelist) && role.toolWhitelist.includes(DELEGATE_TOOL)) errors.push(`${where}: leaf role must not whitelist ${DELEGATE_TOOL}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Validate the whole table: unique ids, allowed child roles exist, no self-delegation, no cycles,
 * and a single lead root. @returns {{ok:boolean,errors:string[],byId?:Map<string,object>}}
 */
export function validateRoleTable(roles) {
  const errors = [];
  if (!Array.isArray(roles) || roles.length === 0) return { ok: false, errors: ["role table must be a non-empty array"] };
  const byId = new Map();
  for (const role of roles) {
    const result = validateRole(role);
    if (!result.ok) errors.push(...result.errors);
    const id = role && typeof role.id === "string" ? role.id : null;
    if (id === null) continue;
    if (byId.has(id)) { errors.push(`duplicate role id ${id}`); continue; }
    byId.set(id, role);
  }
  for (const [id, role] of byId) {
    const children = Array.isArray(role.allowedChildRoles) ? role.allowedChildRoles : [];
    for (const child of children) {
      if (child === id) errors.push(`role ${id} must not delegate to itself`);
      else if (!byId.has(child)) errors.push(`role ${id} lists unknown child role ${JSON.stringify(child)}`);
    }
  }
  // Cycle detection over the allowedChildRoles graph (DFS colors).
  const color = new Map();
  const visit = (id, stack) => {
    const state = color.get(id) ?? 0;
    if (state === 1) { errors.push(`delegation cycle detected: ${[...stack, id].join(" -> ")}`); return; }
    if (state === 2) return;
    color.set(id, 1);
    const role = byId.get(id);
    for (const child of role?.allowedChildRoles ?? []) if (byId.has(child)) visit(child, [...stack, id]);
    color.set(id, 2);
  };
  for (const id of byId.keys()) visit(id, []);
  // Structural rules: exactly one root role (lead) with no incoming edge; every other role must be reachable from it.
  const incoming = new Map([...byId.keys()].map((id) => [id, 0]));
  for (const role of byId.values()) for (const child of role.allowedChildRoles ?? []) if (incoming.has(child)) incoming.set(child, incoming.get(child) + 1);
  const roots = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  if (roots.length !== 1) errors.push(`role graph must have exactly one root, found [${roots.join(", ")}]`);
  else {
    const reachable = new Set();
    const queue = [...roots];
    while (queue.length) { const id = queue.shift(); if (reachable.has(id)) continue; reachable.add(id); for (const child of byId.get(id)?.allowedChildRoles ?? []) if (byId.has(child)) queue.push(child); }
    for (const id of byId.keys()) if (!reachable.has(id)) errors.push(`role ${id} is not reachable from root ${roots[0]}`);
    if (roots[0] !== "lead") errors.push(`role graph root must be lead, found ${roots[0]}`);
  }
  return { ok: errors.length === 0, errors, byId };
}
