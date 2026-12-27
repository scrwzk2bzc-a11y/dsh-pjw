// PRW own delegation tool: Host-side role authorization -> durable identity reservation -> DSH-managed local child.
import { authorizeDelegation, resolveModelPolicy, delegationAuditRecord, DELEGATE_ERRORS } from "./prw-delegate-policy.mjs";
import { createRoleIdentityStore, defaultRoleIdentityFile } from "./prw-role-identity.mjs";
import { ROLE_TABLE } from "./prw-role-table.mjs";

export const DELEGATE_TOOL_NAME = "prw_delegate";

export class PrwDelegationError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = "PrwDelegationError";
    this.code = code;
  }
}

/**
 * Build the model-facing definition. `ctx` is the preset-scope context that owns `tools` and `subagents`.
 * Never passes agentPreset/agentOptions/maxDepth: the child joins the caller's current single-preset generation.
 */
export function createDelegateTool(ctx, { table = ROLE_TABLE, store, roleOf, logger } = {}) {
  const log = logger ?? ctx.logger ?? console;
  if (!store) throw new Error("createDelegateTool requires a role identity store");
  if (typeof roleOf !== "function") throw new Error("createDelegateTool requires roleOf(agent)");
  const audit = [];

  const definition = {
    name: DELEGATE_TOOL_NAME,
    description: [
      "Delegate a task to a PRW internal role as a DSH-managed local continuable subagent (child Agent + child Session).",
      "Allowed role trees: lead -> pm only; pm -> review or wh; review/wh are leaves and cannot delegate.",
      "The child inherits your current model choice and the single PRW preset; its own role prompt/tool mask is assembled by the PRW runtime before its first model step.",
      "Completion notices are delivered only to the direct parent while it is online, ACTIVE, in the same tree and not closing; offline/closing parents get no guaranteed delivery and notices are not upgraded or replayed.",
      "If you still need the child's result, keep a wait_agent call in flight until its completion notice arrives; one wait return (timeout or unrelated input) is not completion — call wait_agent again.",
    ].join(" "),
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        role: { type: "string", enum: ["pm", "review", "wh"], description: "Internal PRW role id to delegate to (must be allowed for your own role)." },
        task: { type: "string", description: "Complete task brief for the child role." },
        label: { type: "string", description: "Optional short display label for the child." },
      },
      required: ["role", "task"],
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          childId: { type: "string" },
          role: { type: "string" },
          name: { type: "string" },
          status: { type: "string" },
        },
        required: ["childId", "role", "name", "status"],
      },
      render(_args, value) {
        return [{
          type: "text",
          text: `PRW delegated to role ${value.role} as ${value.name} (child session ${value.childId}); status=${value.status}. `
            + "The child is a DSH-managed local subagent. Its completion notice reaches only its direct parent while online, ACTIVE, same tree and not closing. "
            + "If you still need its result, keep an in-flight wait_agent until the notice arrives; one wait return is not completion.",
        }];
      },
    },
    async execute(args, exec) {
      const caller = exec?.agent;
      const targetRole = typeof args?.role === "string" ? args.role : null;
      const decision = authorizeDelegation({ table, callerRole: caller ? roleOf(caller) : null, targetRole });
      if (!decision.allowed) {
        const record = delegationAuditRecord({ decision, callerSessionId: caller?.id ?? null, targetRole });
        audit.push(record);
        try { log.warn?.(`[prw-delegate] denied ${record.code}: ${record.reason} caller=${record.callerSessionId ?? "none"} target=${targetRole ?? "none"}`); } catch { /* ignore */ }
        throw new PrwDelegationError(decision.code, `PRW delegation denied: ${decision.reason}`);
      }
      if (!caller) throw new PrwDelegationError(DELEGATE_ERRORS.NO_CALLER, "PRW delegation requires a calling Agent");
      if (typeof args?.task !== "string" || args.task.trim().length === 0) {
        throw new PrwDelegationError("PRW_DELEGATE_EMPTY_TASK", "PRW delegation requires a non-empty task");
      }
      if (args.label !== undefined && (typeof args.label !== "string" || args.label.length > 120)) {
        throw new PrwDelegationError("PRW_DELEGATE_BAD_LABEL", "PRW delegation label must be a short string");
      }
      const modelPolicy = resolveModelPolicy({ table, targetRole });
      let reserved;
      try {
        reserved = store.reserve({ role: targetRole, parentSessionId: caller.id, label: args.label ?? null });
      } catch (error) {
        const record = delegationAuditRecord({ decision, callerSessionId: caller.id, targetRole, modelPolicy, error, phase: "reserve" });
        record.code = error?.code ?? "PRW_DELEGATE_IDENTITY_RESERVE_FAILED";
        audit.push(record);
        throw error;
      }
      const auditBase = { decision, callerSessionId: caller.id, targetRole, modelPolicy, childId: reserved.childId };
      try {
        const activation = await ctx.subagents.startActivation({
          provider: "spawn",
          childId: reserved.childId,
          label: args.label ?? `prw-${targetRole}`,
          parent: caller,
          prompt: [{ type: "text", text: args.task }],
          signal: exec.signal,
          delivery: "parent",
        });
        try { store.markStatus(reserved.childId, "started"); } catch { /* identity is already durable as reserved; status is audit only */ }
        const okRecord = { ...delegationAuditRecord({ ...auditBase, phase: "started" }), childId: activation.childId, activationName: activation.name };
        audit.push(okRecord);
        try { log.info?.(`[prw-delegate] allowed ${decision.callerRole} -> ${targetRole} child=${activation.childId} name=${activation.name} modelPolicy=${modelPolicy.mode}`); } catch { /* ignore */ }
        return { childId: activation.childId, role: targetRole, name: activation.name, status: "started" };
      } catch (error) {
        try { store.markStatus(reserved.childId, "failed", { failure: String(error?.code ?? error?.message ?? error).slice(0, 300) }); } catch { /* ignore */ }
        const failed = { ...delegationAuditRecord({ ...auditBase, phase: "start", error }), code: error?.code ?? "PRW_DELEGATE_START_FAILED" };
        audit.push(failed);
        throw error;
      }
    },
  };
  return { definition, audit };
}

/** Register `prw_delegate` in the calling (preset-scope) context so every Agent of the single preset inherits it. */
export function installRoleToolkit(ctx, { table = ROLE_TABLE, store, roleOf, logger } = {}) {
  const identityStore = store ?? createRoleIdentityStore({ file: defaultRoleIdentityFile(), validRoles: new Set([...table.keys()].filter((id) => id !== "lead")) });
  const { definition, audit } = createDelegateTool(ctx, { table, store: identityStore, roleOf, logger: logger ?? ctx.logger ?? console });
  const dispose = ctx.tools.register(definition);
  return { definition, audit, store: identityStore, dispose() { try { dispose?.(); } catch { /* ignore */ } } };
}
