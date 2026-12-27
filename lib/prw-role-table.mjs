// PRW internal role registry: aggregates the four role definitions and validates the delegation graph.
// Adding a PRW internal role = adding a definition here; the DSH agent-preset roster is never touched.
import lead from "./prw-roles/lead.mjs";
import pm from "./prw-roles/pm.mjs";
import review from "./prw-roles/review.mjs";
import wh from "./prw-roles/wh.mjs";
import { validateRoleTable, WAIT_TOOL, DELEGATE_TOOL } from "./prw-role-schema.mjs";

const roles = [lead, pm, review, wh];
const validation = validateRoleTable(roles);
if (!validation.ok) throw new Error(`PRW role table is invalid: ${validation.errors.join("; ")}`);

export const ROLE_IDS = Object.freeze(roles.map((role) => role.id));
export const ROLE_TABLE = new Map(roles.map((role) => [role.id, role]));
export const WAIT_TOOL_NAME = WAIT_TOOL;
export const DELEGATE_TOOL_NAME = DELEGATE_TOOL;

/** @returns the frozen role record, or undefined for an unknown role (callers must fail closed). */
export function getRole(id) { return ROLE_TABLE.get(id); }
export function listRoles() { return [...ROLE_TABLE.keys()]; }
export function canDelegate(callerRole, targetRole) {
  const caller = ROLE_TABLE.get(callerRole);
  return Boolean(caller && caller.allowedChildRoles.includes(targetRole));
}
export function getWaitRequirement(roleId) {
  return ROLE_TABLE.get(roleId)?.waitRequirement ?? null;
}
export { validateRoleTable };
