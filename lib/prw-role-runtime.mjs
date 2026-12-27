// Host role runtime: reads each PRW Agent's own durable identity at agent/created and assembles its role
// before the first model step. Failure throws, which rejects Agent creation/cold resume (fail-closed).
import { createRoleIdentityStore, defaultRoleIdentityFile } from "./prw-role-identity.mjs";
import { planRoleAssembly, parseUnknownInheritedTools } from "./prw-role-assembly.mjs";
import { ROLE_TABLE } from "./prw-role-table.mjs";

export const ROLE_SECTION_NAME = "prw-role";
export const FAULT_POINTS = Object.freeze(["identity-read", "role-resolve", "assembly", "prompt-apply", "restrict-apply"]);
const AGENT_ROLES = new WeakMap();

export class RoleAssemblyError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = "RoleAssemblyError";
    this.code = code || "PRW_ROLE_ASSEMBLY_FAILED";
  }
}

/** Role id assigned to an exact live Agent after successful assembly, or null. */
export function roleOfAgent(agent) {
  return AGENT_ROLES.get(agent)?.id ?? null;
}

export function installRoleRuntime(ctx, { table = ROLE_TABLE, store, faults = [], logger, onAssembled } = {}) {
  const log = logger ?? ctx.logger ?? console;
  const faultList = Array.isArray(faults) ? faults.filter((f) => FAULT_POINTS.includes(String(f).split(":")[0])) : [];
  const identityStore = store ?? createRoleIdentityStore({ file: defaultRoleIdentityFile(), validRoles: new Set([...table.keys()].filter((id) => id !== "lead")) });
  const audit = [];
  const pending = new Map();

  const fault = (point, roleId) => {
    // Fault list may name a point for all agents ("assembly") or only one role ("assembly:pm") for targeted tests.
    if (faultList.includes(point) || (roleId && faultList.includes(`${point}:${roleId}`))) {
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed (injected fault at ${point}${roleId ? `:${roleId}` : ""})`, { roleId });
    }
  };

  const composedPresetOf = (agent) => {
    try {
      const service = ctx.get?.("agentPresets") ?? ctx.agentPresets;
      return service?.composedPreset?.(agent.ctx) ?? null;
    } catch { return null; }
  };

  const classify = (agent) => {
    const header = agent?.session?.header ?? {};
    const composed = composedPresetOf(agent);
    const presetId = composed ?? header.agentPreset ?? null;
    if (presetId !== "prw-lead") return { prw: false, reason: "not a PRW preset composition" };
    if (header.origin === "subagent") return { prw: true, kind: "child", presetId };
    return { prw: true, kind: "root", presetId };
  };

  const assemble = async (agent, source) => {
    const cls = classify(agent);
    if (!cls.prw) return { applied: false, reason: cls.reason };
    let roleId;
    if (cls.kind === "child") {
      fault("identity-read");
      let lookup;
      try {
        lookup = identityStore.lookup(agent.id);
      } catch (error) {
        audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: error?.code ?? "PRW_ROLE_IDENTITY_ERROR", message: error?.message ?? String(error) });
        throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed: durable identity for child ${agent.id} could not be read (${error?.code ?? error?.message ?? error})`, { cause: error });
      }
      if (!lookup?.found) {
        audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_ROLE_IDENTITY_MISSING", message: "PRW child has no durable role identity" });
        throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed: no durable role identity was registered for PRW child ${agent.id}`);
      }
      roleId = lookup.role;
    } else {
      roleId = "lead";
    }
    fault("role-resolve", roleId);
    const role = table.get(roleId);
    if (!role) {
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_ROLE_UNKNOWN", roleId });
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed: role ${JSON.stringify(roleId)} is not in the PRW role table`);
    }
    fault("assembly", roleId);
    let inherited;
    try {
      inherited = agent.ctx.tools.getAll(agent).map((definition) => definition.name);
    } catch (error) {
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, role: roleId, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_TOOL_SURFACE_UNREADABLE", message: error?.message ?? String(error) });
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed: cannot read inherited tool surface (${error?.message ?? error})`, { cause: error });
    }
    // Pre-check role shape on the visible surface; missing required provider tools are judged after the
    // restriction probe below, because tools.restrict validates the real inherited registration set.
    if (role.allowedChildRoles.length > 0 && !role.toolWhitelist.includes("prw_delegate")) {
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, role: roleId, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_ASSEMBLY_DELEGATE_TOOL_MISSING", roleId });
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed for ${roleId}: delegating role must whitelist prw_delegate`);
    }
    fault("restrict-apply", roleId);
    // Apply the allow mask validated by DSH. Drop only names DSH reports as not offered by any inherited
    // registration (e.g. bash on win32); provider-gated tools already registered in the preset scope
    // (tool-document's document_* before a skill loads) are accepted in advance.
    let candidates = [...new Set(role.toolWhitelist)].filter((name) => name !== "run_code");
    let restrictionApplied = false;
    let droppedUnknown = [];
    let restrictError = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (candidates.length === 0) break;
      try {
        agent.ctx.tools.restrict({ allow: candidates });
        restrictionApplied = true;
        break;
      } catch (error) {
        const message = String(error?.message ?? error);
        const unknown = parseUnknownInheritedTools(message);
        if (unknown.length === 0) { restrictError = error; break; }
        const removable = unknown.filter((name) => candidates.includes(name));
        if (removable.length === 0) { restrictError = error; break; }
        droppedUnknown.push(...removable);
        candidates = candidates.filter((name) => !removable.includes(name));
      }
    }
    if (!restrictionApplied) {
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, role: roleId, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_TOOL_RESTRICT_FAILED", message: restrictError?.message ?? String(restrictError), droppedUnknown });
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed: cannot apply tool restriction for ${roleId} (${restrictError?.message ?? restrictError})`, { cause: restrictError });
    }
    // Validate the role plan against the actual inherited surface: everything DSH accepted in the allow mask
    // plus what is currently visible. Required provider tools that were not accepted make this fail-closed.
    const inheritedSurface = [...new Set([...inherited, ...candidates])];
    const plan = planRoleAssembly(role, inheritedSurface);
    if (!plan.ok) {
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, role: roleId, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: plan.code, message: plan.reason, missing: plan.missing ?? null, visible: inherited, accepted: candidates, droppedUnknown });
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed for ${roleId}: ${plan.code}: ${plan.reason}`);
    }
    fault("prompt-apply", roleId);
    try {
      const systemPrompt = agent.ctx.systemPrompt;
      const order = typeof systemPrompt.getSectionOrder === "function" ? systemPrompt.getSectionOrder("TEAM_POLICY") : 600;
      systemPrompt.section({ name: ROLE_SECTION_NAME, order, interpolate: false, text: role.prompt });
    } catch (error) {
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, role: roleId, source: source ?? null, code: "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_PROMPT_APPLY_FAILED", message: error?.message ?? String(error) });
      throw new RoleAssemblyError("PRW_ROLE_ASSEMBLY_FAILED", `PRW role assembly failed: cannot apply role prompt for ${roleId} (${error?.message ?? error})`, { cause: error });
    }
    AGENT_ROLES.set(agent, role);
    const record = { at: new Date().toISOString(), ok: true, agentId: agent.id, role: roleId, kind: cls.kind, source: source ?? null, allow: candidates, hidden: inherited.filter((name) => !candidates.includes(name)), visibleInitial: inherited, providerGated: candidates.filter((name) => !inherited.includes(name)), droppedUnknown, inheritedCount: inherited.length };
    audit.push(record);
    try { log.info?.(`[prw-role] assembled ${agent.id} role=${roleId} kind=${cls.kind} source=${source ?? "unknown"} allowed=${plan.allow.length} hidden=${plan.hidden.length}`); } catch { /* logging must not change the role outcome */ }
    try { onAssembled?.(record); } catch { /* observer only */ }
    return { applied: true, ...record };
  };

  const listener = async (payload) => {
    const agent = payload?.agent;
    if (!agent) return;
    try {
      await assemble(agent, payload?.source);
    } catch (error) {
      // Every failure path is observable: failed creation/resume + an audit entry + a warning log.
      audit.push({ at: new Date().toISOString(), ok: false, agentId: agent.id, source: payload?.source ?? null, code: error?.code ?? "PRW_ROLE_ASSEMBLY_FAILED", cause: "PRW_ROLE_ASSEMBLY_FAILED", message: error?.message ?? String(error) });
      try { log.warn?.(`[prw-role] ${error?.message ?? error}`); } catch { /* ignore */ }
      throw error;
    }
  };

  const off = ctx.on("agent/created", listener);
  return {
    audit,
    store: identityStore,
    roleOf: roleOfAgent,
    dispose() { try { off?.(); } catch { /* ignore */ } },
  };
}
