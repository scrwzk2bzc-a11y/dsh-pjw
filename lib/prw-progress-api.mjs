// Host-side helpers for the PRW sidebar API. Reads only <workspace>/.dsh/tasks/*.
import fs from "node:fs";
import path from "node:path";
import { validateStatus, readLog, appendLog, redactSecrets, nowPlus8 } from "./prw-progress.mjs";
import { buildFeedbackReport, buildGitHubIssueUrl, validateFeedbackInput } from "./prw-feedback.mjs";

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
  return { id, status, log: readLog(dir), reviewRules: readReviewRules(workspaceDir, id) };
}

export function readReviewRules(workspaceDir, id) {
  const p = path.join(projectDir(workspaceDir, id), "REVIEW-RULES.md");
  try { return fs.readFileSync(p, "utf8"); } catch (e) { if (e && e.code === "ENOENT") return ""; throw e; }
}

export function writeReviewRules(workspaceDir, id, rules) {
  const dir = projectDir(workspaceDir, id);
  if (!fs.existsSync(path.join(dir, "status.json"))) throw new Error("project status not found");
  const text = String(rules ?? "");
  if (text.length > 20000) throw new Error("review rules too long (max 20000 chars)");
  fs.writeFileSync(path.join(dir, "REVIEW-RULES.md"), text, "utf8");
  return text;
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

/** Set the per-project free-PRW switch. It must be false whenever any actual
 * executing model is paid/mixed; true only when all executing models are free. */
export function setFreePrw(workspaceDir, id, enabled) {
  if (typeof enabled !== "boolean") throw new Error("enabled must be boolean");
  const dir = projectDir(workspaceDir, id);
  const sp = path.join(dir, "status.json");
  if (!fs.existsSync(sp)) throw new Error("project status not found");
  const status = JSON.parse(fs.readFileSync(sp, "utf8"));
  const errors = validateStatus(status);
  if (errors.length) throw new Error(`invalid status.json: ${errors.join("; ")}`);
  status.freePrw = enabled;
  status.updated = nowPlus8();
  fs.writeFileSync(sp, JSON.stringify(status, null, 2) + "\n", "utf8");
  return status;
}

export function redactForApi(value) { return redactSecrets(JSON.stringify(value)); }

/** Build and save a local feedback Markdown bundle. No external submission happens here. */
export function saveFeedback(workspaceDir, input, context = {}) {
  const errors = validateFeedbackInput(input);
  if (errors.length) throw new Error(errors.join("; "));
  const projectId = input.projectId ? String(input.projectId) : "";
  let projectStatus = null;
  let logs;
  if (projectId) {
    const p = readTaskProject(workspaceDir, projectId);
    const st = p.status;
    projectStatus = {
      id: p.id, title: st.title, stage: st.stage, percent: st.percent,
      current: st.current ?? null, next: st.next ?? null,
      blockers: st.blockers ?? [], freePrw: st.freePrw ?? null,
      blocks: st.blocks ?? [], updated: st.updated ?? null,
    };
    logs = p.log.slice(-20);
  }
  const report = buildFeedbackReport(input, { ...context, projectId: projectId || null, projectStatus, logs });
  const dir = path.join(workspaceDir, ".dsh", "feedback");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = nowPlus8().slice(0, 19).replace(/[-:T]/g, "");
  let file = path.join(dir, `feedback-${stamp}.md`);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `feedback-${stamp}-${i}.md`);
  fs.writeFileSync(file, report.markdown, "utf8");
  return {
    ok: true,
    file: path.relative(workspaceDir, file).replace(/\\/g, "/"),
    absolutePath: file,
    title: report.title,
    markdown: report.markdown,
    issueUrl: buildGitHubIssueUrl(report.title, report.markdown),
  };
}
