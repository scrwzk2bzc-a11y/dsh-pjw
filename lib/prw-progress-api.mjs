// Host-side helpers for the PRW sidebar API. Reads only <workspace>/.dsh/tasks/*.
import fs from "node:fs";
import path from "node:path";
import { validateStatus, readLog, appendLog, redactSecrets } from "./prw-progress.mjs";

export function tasksRoot(workspaceDir) {
  return path.join(path.resolve(workspaceDir), ".dsh", "tasks");
}

export function safeTaskId(id) {
  return typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) && !id.includes("..");
}

function projectDir(workspaceDir, id) {
  if (!safeTaskId(id)) throw new Error("invalid task id");
  const root = tasksRoot(workspaceDir);
  const dir = path.resolve(root, id);
  if (!dir.startsWith(root + path.sep)) throw new Error("task id escapes tasks root");
  return dir;
}

export function listTaskProjects(workspaceDir) {
  const root = tasksRoot(workspaceDir);
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    if (!ent.isDirectory() || !safeTaskId(ent.name)) continue;
    const sp = path.join(root, ent.name, "status.json");
    if (!fs.existsSync(sp)) continue;
    try {
      const status = JSON.parse(fs.readFileSync(sp, "utf8"));
      if (validateStatus(status).length) continue;
      const mtimeMs = fs.statSync(sp).mtimeMs;
      out.push({ id: ent.name, title: status.title, stage: status.stage, percent: status.percent, updated: status.updated ?? new Date(mtimeMs).toISOString(), mtimeMs });
    } catch { /* skip malformed project status */ }
  }
  return out.sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? "") || b.mtimeMs - a.mtimeMs);
}

export function readTaskProject(workspaceDir, id) {
  const dir = projectDir(workspaceDir, id);
  const sp = path.join(dir, "status.json");
  if (!fs.existsSync(sp)) throw new Error("project status not found");
  const status = JSON.parse(fs.readFileSync(sp, "utf8"));
  const errors = validateStatus(status);
  if (errors.length) throw new Error(`invalid status.json: ${errors.join("; ")}`);
  return { id, status, log: readLog(dir) };
}

export function appendTaskLog(workspaceDir, id, input) {
  const dir = projectDir(workspaceDir, id);
  if (!fs.existsSync(path.join(dir, "status.json"))) throw new Error("project status not found");
  const actor = String(input?.actor ?? "Lead").trim() || "Lead";
  const type = String(input?.type ?? "project");
  const message = String(input?.message ?? "").trim();
  if (!message) throw new Error("message required");
  return appendLog(dir, { actor, type, message, evidence: input?.evidence ? String(input.evidence) : undefined });
}

export function redactForApi(value) { return redactSecrets(JSON.stringify(value)); }
