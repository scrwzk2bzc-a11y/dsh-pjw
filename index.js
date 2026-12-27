/**
 * DSH PRW bundle host entry.
 * - presets / skills are declared in cordis.patch.yml
 * - this Host half serves the read/log API for the live right-sidebar progress view
 */
import fs from "node:fs";
import path from "node:path";
import { listTaskProjects, readTaskProject, appendTaskLog, setFreePrw, writeReviewRules, saveFeedback } from "./lib/prw-progress-api.mjs";
import { isTimeoutFailure, createResumeLimiter, autoResumePrompt } from "./lib/prw-auto-resume.mjs";
import { createRoleIdentityStore, defaultRoleIdentityFile } from "./lib/prw-role-identity.mjs";
import { ROLE_TABLE } from "./lib/prw-role-table.mjs";
import { installRoleRuntime, roleOfAgent } from "./lib/prw-role-runtime.mjs";
import { installRoleToolkit } from "./lib/prw-delegate-tool.mjs";

export const name = "dsh-pjw";
// Needed by the preset-scope half (ctx.tools.register, ctx.subagents.startActivation). The host half
// still reaches webServer/agentPresets optionally through ctx.inject/ctx.get.
export const inject = ["tools", "subagents"];
export { installRoleRuntime };

const ROLE_PRESET_TOOLKIT = "preset-toolkit";

function createPrwIdentityStore() {
  return createRoleIdentityStore({ file: defaultRoleIdentityFile(), validRoles: new Set([...ROLE_TABLE.keys()].filter((id) => id !== "lead")) });
}

function readPackageVersion(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")).version ?? null; } catch { return null; }
}
const PLUGIN_VERSION = readPackageVersion(new URL("./package.json", import.meta.url));
const DSH_VERSION = process.env.DSH_INSTALL_DIR ? readPackageVersion(path.join(process.env.DSH_INSTALL_DIR, "package.json")) : null;

function sendJson(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(payload));
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin === undefined) return true;
  if (host === undefined) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

async function readJsonBody(req, maxBytes = 1 << 20) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > maxBytes) throw new Error("request body too large");
    chunks.push(buf);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function apply(ctx, config = {}) {
  // Preset-scope half: the single PRW preset mounts dsh-pjw with config.role=preset-toolkit.
  // It only registers the inherited `prw_delegate` tool for every Agent of that preset revision.
  if (config?.role === ROLE_PRESET_TOOLKIT) {
    try {
      const toolkit = installRoleToolkit(ctx, { store: createPrwIdentityStore(), roleOf: roleOfAgent, logger: ctx.logger });
      ctx.effect?.(() => () => { try { toolkit.dispose(); } catch { /* ignore */ } });
    } catch (error) {
      try { ctx.logger?.warn?.(`[prw-role] preset toolkit failed: ${error?.message ?? error}`); } catch { /* ignore */ }
      throw error;
    }
    return;
  }
  // Host-scope half: existing timeout auto-resume + sidebar API, plus the PRW role runtime that
  // assembles each PRW Agent from its own durable role identity at agent/created (fail-closed).
  installAutoResume(ctx);
  const roleRuntime = installRoleRuntime(ctx, {
    store: createPrwIdentityStore(),
    faults: Array.isArray(config?.roleFaults) ? config.roleFaults : [],
    logger: ctx.logger,
  });
  ctx.effect?.(() => () => { try { roleRuntime.dispose(); } catch { /* ignore */ } });
  // Test-only read-only diagnostics (config.roleDebug), like roleFaults; never set by the shipped cordis.patch.yml.
  if (config?.roleDebug === true) {
    globalThis.__prwRoleRuntimeDebug = { snapshot: () => roleRuntime.audit.slice(), roleOfAgent };
  }
  ctx.inject(["webServer"], (hostCtx) => {
    const server = hostCtx.webServer;
    const disposers = [];
    const workspaceDirFor = (sessionId) => {
      const wd = hostCtx.get?.("workingDirectory");
      if (sessionId) {
        const session = hostCtx.get?.("sessions")?.get?.(sessionId);
        if (session && wd?.get) return wd.get(session);
      }
      return wd?.defaultDirectory ?? process.cwd();
    };
    const guard = (req, res) => {
      if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: "untrusted origin" }); return false; }
      return true;
    };
    const route = (path, method, fn) => disposers.push(server.register({
      kind: "exact",
      path,
      handler: async (req, res) => {
        try {
          if (req.method !== method) { res.writeHead(405, { allow: method }); res.end(); return; }
          if (!guard(req, res)) return;
          const body = method === "POST" ? await readJsonBody(req) : {};
          const url = new URL(req.url ?? "/", "http://prw.local");
          const result = await fn(body, url, req);
          sendJson(res, 200, result);
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      },
    }));

    route("/api/prw-progress/tasks", "GET", async (_body, url) => {
      const sessionId = url.searchParams.get("sessionId") ?? "";
      const workspace = workspaceDirFor(sessionId);
      return { ok: true, workspace, tasks: listTaskProjects(workspace) };
    });
    route("/api/prw-progress/task", "GET", async (_body, url) => {
      const id = url.searchParams.get("id") ?? "";
      const workspace = workspaceDirFor(url.searchParams.get("sessionId") ?? "");
      const p = readTaskProject(workspace, id);
      return { ok: true, id: p.id, status: p.status, log: p.log.slice(-200), reviewRules: p.reviewRules ?? "" };
    });
    route("/api/prw-progress/log", "POST", async (body) => ({
      ok: true, entry: appendTaskLog(workspaceDirFor(String(body.sessionId ?? "")), String(body.id ?? ""), body),
    }));
    route("/api/prw-progress/free-prw", "POST", async (body) => {
      if (typeof body.enabled !== "boolean") throw new Error("enabled must be boolean");
      const status = setFreePrw(workspaceDirFor(String(body.sessionId ?? "")), String(body.id ?? ""), body.enabled);
      return { ok: true, freePrw: status.freePrw, status };
    });
    route("/api/prw-progress/review-rules", "POST", async (body) => ({
      ok: true, reviewRules: writeReviewRules(workspaceDirFor(String(body.sessionId ?? "")), String(body.id ?? ""), body.rules),
    }));
    route("/api/prw-progress/feedback", "POST", async (body) => {
      const workspace = workspaceDirFor(String(body.sessionId ?? ""));
      return saveFeedback(workspace, body, {
        pluginVersion: PLUGIN_VERSION,
        environment: {
          pluginVersion: PLUGIN_VERSION,
          dshVersion: DSH_VERSION,
          node: process.versions.node,
          electron: process.versions.electron ?? null,
          platform: process.platform,
          arch: process.arch,
          profile: process.env.DSH_PROFILE ?? null,
          clientUserAgent: typeof body.client?.userAgent === "string" ? body.client.userAgent.slice(0, 500) : null,
          clientLanguage: typeof body.client?.language === "string" ? body.client.language.slice(0, 100) : null,
        },
      });
    });

    hostCtx.effect(() => () => {
      for (const dispose of disposers) { try { dispose(); } catch { /* ignore */ } }
    });
  });
}

/** Listen for a terminal request-timeout error and immediately queue a continuation turn.
 * Capped at 3 auto-resumes per 10 minutes per agent so a broken provider cannot tight-loop. */
export function installAutoResume(ctx) {
  const limiter = createResumeLimiter();
  const pending = new Set();
  ctx.on("agent/error", (payload) => {
    const agent = payload?.agent;
    if (!agent || !isTimeoutFailure(payload.error)) return;
    if (pending.has(agent.id) || !limiter.allow(agent.id)) return;
    pending.add(agent.id);
    Promise.resolve(agent.whenIdle()).then(() => {
      pending.delete(agent.id);
      try {
        const reason = payload.error?.message ?? payload.error?.code ?? "request timeout";
        agent.followup({
          source: { kind: "prw-auto-resume" },
          content: [{ type: "text", text: autoResumePrompt(reason) }],
        });
      } catch { /* the agent may have been disposed between idle and followup */ }
    }).catch(() => pending.delete(agent.id));
  });
  ctx.on("agent/disposed", ({ agent }) => {
    if (!agent?.id) return;
    pending.delete(agent.id);
    limiter.reset(agent.id);
  });
  ctx.effect(() => () => { pending.clear(); limiter.clear(); });
}
