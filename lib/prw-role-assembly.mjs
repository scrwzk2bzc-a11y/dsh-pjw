// Pure per-Agent role assembly plan. Restriction only narrows inherited tools; it never adds missing ones.

export const ASSEMBLY_TOOL = "prw_delegate";
export const WAIT_TOOL = "wait_agent";
const fail = (code, reason, extra = {}) => ({ ok: false, code, reason, ...extra });

/**
 * @param {object} role validated PRW role record
 * @param {string[]} inheritedTools tool names actually inherited by this Agent (pre-restriction)
 */
export function planRoleAssembly(role, inheritedTools) {
  if (!role || typeof role !== "object" || typeof role.id !== "string" || role.id.length === 0
    || !Array.isArray(role.toolWhitelist) || !Array.isArray(role.requiredTools) || typeof role.prompt !== "string" || role.prompt.length === 0
    || !Array.isArray(role.allowedChildRoles) || typeof role.waitRequirement !== "object" || role.waitRequirement === null) {
    return fail("PRW_ASSEMBLY_INVALID_ROLE", "role record is missing required assembly fields");
  }
  if (!Array.isArray(inheritedTools) || inheritedTools.length === 0) {
    return fail("PRW_ASSEMBLY_NO_INHERITED_TOOLS", "no inherited tools were reported for this Agent");
  }
  const inherited = [...new Set(inheritedTools.filter((name) => typeof name === "string" && name.length > 0))];
  if (inherited.length === 0) return fail("PRW_ASSEMBLY_NO_INHERITED_TOOLS", "inherited tool names are all empty/invalid");
  if (role.toolWhitelist.includes("run_code")) {
    return fail("PRW_ASSEMBLY_INVALID_WHITELIST", "role whitelist must not name the PTC transport run_code");
  }
  const missingRequired = role.requiredTools.filter((name) => !inherited.includes(name));
  if (missingRequired.length > 0) {
    return fail("PRW_ASSEMBLY_MISSING_REQUIRED_TOOL", `required inherited tool(s) missing for ${role.id}: ${missingRequired.join(", ")}`, { missing: missingRequired });
  }
  const canonicalWhitelist = [...new Set(role.toolWhitelist)].filter((name) => name !== "run_code");
  const allow = canonicalWhitelist.filter((name) => inherited.includes(name));
  if (allow.length === 0) return fail("PRW_ASSEMBLY_EMPTY_ALLOW", `role ${role.id} whitelist matches no inherited tool`);
  const missingWhitelist = canonicalWhitelist.filter((name) => !inherited.includes(name));
  if (role.waitRequirement.required === true) {
    const waitTool = role.waitRequirement.tool;
    if (waitTool !== WAIT_TOOL || !allow.includes(WAIT_TOOL)) {
      return fail("PRW_ASSEMBLY_WAIT_TOOL_MISSING", `role ${role.id} must retain ${WAIT_TOOL} as an inherited allowed tool`);
    }
    if (typeof role.waitRequirement.rule !== "string" || role.waitRequirement.rule.trim().length === 0) {
      return fail("PRW_ASSEMBLY_WAIT_RULE_MISSING", `role ${role.id} must state its in-flight waiting rule`);
    }
  }
  if (role.allowedChildRoles.length > 0 && !allow.includes(ASSEMBLY_TOOL)) {
    return fail("PRW_ASSEMBLY_DELEGATE_TOOL_MISSING", `delegating role ${role.id} must inherit ${ASSEMBLY_TOOL}`);
  }
  if (role.allowedChildRoles.length === 0 && allow.includes(ASSEMBLY_TOOL)) {
    return fail("PRW_ASSEMBLY_LEAF_HAS_DELEGATE_TOOL", `leaf role ${role.id} must not be allowed ${ASSEMBLY_TOOL}`);
  }
  return {
    ok: true,
    roleId: role.id,
    prompt: role.prompt,
    promptSection: "prw-role",
    allow,
    hidden: inherited.filter((name) => !allow.includes(name)),
    missingWhitelist,
    waitRequirement: role.waitRequirement.required === true
      ? { required: true, tool: WAIT_TOOL, rule: role.waitRequirement.rule }
      : { required: false },
  };
}

/**
 * DSH `tools.restrict({allow})` rejects allow names that no inherited registration can offer. Some provider tools
 * (e.g. tool-document's document_*) are registered in the preset scope but only gated onto an Agent after a skill
 * loads; they are valid allow names already. Missing platform tools (bash on win32) are not.
 * Extract the quoted unknown names from the DSH error so the runtime can drop only those and retry.
 */
export function parseUnknownInheritedTools(message) {
  if (typeof message !== "string") return [];
  const match = message.match(/names unknown inherited tool(?:s)? (.+?); known inherited tools:/);
  if (!match) return [];
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}
