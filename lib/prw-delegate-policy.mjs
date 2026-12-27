// Pure delegation authorization + model/budget policy for PRW roles. No I/O, no DSH imports.

export const DELEGATE_ERRORS = Object.freeze({
  NO_CALLER: "PRW_DELEGATE_NO_CALLER",
  NO_CALLER_ROLE: "PRW_DELEGATE_UNKNOWN_CALLER_ROLE",
  UNKNOWN_TARGET: "PRW_DELEGATE_UNKNOWN_TARGET_ROLE",
  SELF: "PRW_DELEGATE_SELF",
  LEAF: "PRW_DELEGATE_LEAF_CANNOT_DELEGATE",
  FORBIDDEN: "PRW_DELEGATE_FORBIDDEN_TARGET",
});

/** @returns {{allowed: true, code: string, reason: string, callerRole: string, targetRole: string} | {allowed: false, code: string, reason: string, callerRole: string|null, targetRole: string|null}} */
export function authorizeDelegation({ table, callerRole, targetRole } = {}) {
  const deny = (code, reason) => ({ allowed: false, code, reason, callerRole: callerRole ?? null, targetRole: targetRole ?? null });
  if (!(table instanceof Map)) return deny(DELEGATE_ERRORS.NO_CALLER_ROLE, "role table unavailable");
  if (typeof callerRole !== "string" || callerRole.length === 0) return deny(DELEGATE_ERRORS.NO_CALLER_ROLE, "caller has no assembled PRW role");
  const caller = table.get(callerRole);
  if (!caller) return deny(DELEGATE_ERRORS.NO_CALLER_ROLE, `caller role ${JSON.stringify(callerRole)} is not in the PRW role table`);
  if (typeof targetRole !== "string" || targetRole.length === 0 || !table.has(targetRole)) {
    return deny(DELEGATE_ERRORS.UNKNOWN_TARGET, `target role ${JSON.stringify(targetRole)} is not a known PRW role`);
  }
  if (targetRole === callerRole) return deny(DELEGATE_ERRORS.SELF, `${callerRole} cannot delegate to itself`);
  if (targetRole === "lead" || !Array.isArray(caller.allowedChildRoles) || caller.allowedChildRoles.length === 0) {
    return deny(DELEGATE_ERRORS.FORBIDDEN, `${callerRole} cannot delegate to ${targetRole}`);
  }
  if (!caller.allowedChildRoles.includes(targetRole)) {
    return deny(DELEGATE_ERRORS.FORBIDDEN, `${callerRole} may delegate only to [${caller.allowedChildRoles.join(", ")}], not ${targetRole}`);
  }
  return { allowed: true, code: "PRW_DELEGATE_ALLOWED", reason: `${callerRole} -> ${targetRole} is allowed by the PRW role table`, callerRole, targetRole };
}

/** Model/budget decision recorded with every delegation. Children inherit the caller's current model choice. */
export function resolveModelPolicy({ table, targetRole } = {}) {
  const target = table instanceof Map ? table.get(targetRole) : undefined;
  const policy = target?.modelPolicy ?? {};
  return {
    mode: policy.mode === "inherit" ? "inherit" : "invalid",
    provider: null,
    model: null,
    reasoningEffort: null,
    agentOptionsPassed: false,
    agentPresetPassed: false,
    budget: target?.budgetPolicy ? { ...target.budgetPolicy } : { maxDelegationsPerTurn: null },
    targetRole: targetRole ?? null,
  };
}

/** A stable audit record for an allowed or denied delegation attempt. */
export function delegationAuditRecord({ decision, callerSessionId = null, targetRole = null, modelPolicy = null, childId = null, phase = "authorize", error = null, at = new Date().toISOString() } = {}) {
  return {
    at,
    phase,
    callerSessionId,
    callerRole: decision?.callerRole ?? null,
    targetRole: decision?.targetRole ?? targetRole,
    allowed: decision?.allowed === true,
    code: decision?.code ?? (error?.code ?? null),
    reason: decision?.reason ?? (error?.message ?? null),
    childId,
    modelPolicy,
  };
}
