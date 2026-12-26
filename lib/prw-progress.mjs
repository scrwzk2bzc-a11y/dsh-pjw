// PRW project progress + append-only project log (stdlib only).
import fs from "node:fs";
import path from "node:path";

export const LOG_TYPES = Object.freeze(["project", "stage", "task", "review", "model", "watchdog", "issue", "decision", "feedback"]);
const STATUS_FILE = "status.json";
const LOG_FILE = "PROJECT-LOG.jsonl";

export function nowPlus8(date = new Date()) {
  return new Date(date.getTime() + 8 * 3600 * 1000).toISOString().replace("Z", "+08:00");
}

export function redactSecrets(value) {
  let s = String(value ?? "");
  s = s.replace(/github_pat_[A-Za-z0-9_]+/g, "[REDACTED_GITHUB_TOKEN]");
  s = s.replace(/\bgh[pousr]_[A-Za-z0-9_]+/g, "[REDACTED_GITHUB_TOKEN]");
  s = s.replace(/\bnpm_[A-Za-z0-9]+/g, "[REDACTED_NPM_TOKEN]");
  s = s.replace(/\bsk-[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_API_KEY]");
  s = s.replace(/(Authorization\s*[:=]\s*Bearer\s+)[^\s"']+/gi, "$1[REDACTED]");
  s = s.replace(/((?:password|passwd|pwd|token|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTED]");
  return s;
}

export function validateStatus(status) {
  const errors = [];
  if (!status || typeof status !== "object") return ["status must be an object"];
  if (typeof status.title !== "string" || !status.title.trim()) errors.push("title required");
  if (typeof status.stage !== "string" || !status.stage.trim()) errors.push("stage required");
  if (typeof status.percent !== "number" || !Number.isFinite(status.percent) || status.percent < 0 || status.percent > 100) errors.push("percent must be 0..100");
  if (status.freePrw !== undefined && typeof status.freePrw !== "boolean") errors.push("freePrw must be boolean");
  if (status.blocks !== undefined) {
    if (!Array.isArray(status.blocks)) errors.push("blocks must be an array");
    else status.blocks.forEach((b, i) => {
      if (!b || typeof b !== "object") { errors.push(`blocks[${i}] invalid`); return; }
      if (typeof b.id !== "string" || !b.id) errors.push(`blocks[${i}].id required`);
      if (typeof b.state !== "string") errors.push(`blocks[${i}].state required`);
      if (b.percent !== undefined && (typeof b.percent !== "number" || b.percent < 0 || b.percent > 100)) errors.push(`blocks[${i}].percent invalid`);
    });
  }
  return errors;
}

export function readStatus(dir) {
  const p = path.join(dir, STATUS_FILE);
  const status = JSON.parse(fs.readFileSync(p, "utf8"));
  const errors = validateStatus(status);
  if (errors.length) throw new Error(`invalid status.json: ${errors.join("; ")}`);
  return status;
}

/** Append one event. Never overwrites earlier lines. */
export function appendLog(dir, { actor, type, message, data, evidence }) {
  if (!actor || !message) throw new TypeError("actor and message are required");
  if (!LOG_TYPES.includes(type)) throw new TypeError(`type must be one of: ${LOG_TYPES.join(", ")}`);
  fs.mkdirSync(dir, { recursive: true });
  const entry = {
    ts: nowPlus8(),
    actor: redactSecrets(actor),
    type,
    message: redactSecrets(message),
    ...(evidence ? { evidence: redactSecrets(evidence) } : {}),
    ...(data !== undefined ? { data: JSON.parse(redactSecrets(JSON.stringify(data))) } : {}),
  };
  fs.appendFileSync(path.join(dir, LOG_FILE), JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

export function readLog(dir) {
  const p = path.join(dir, LOG_FILE);
  if (!fs.existsSync(p)) return [];
  const raw = fs.readFileSync(p, "utf8").trim();
  if (!raw) return [];
  return raw.split(/\r?\n/).filter(Boolean).map((line, i) => {
    try { return JSON.parse(line); } catch { throw new Error(`invalid PROJECT-LOG.jsonl line ${i + 1}`); }
  });
}

export function summarize(dir) {
  const status = readStatus(dir);
  const log = readLog(dir);
  const countsByType = {};
  const countsByActor = {};
  for (const e of log) {
    countsByType[e.type] = (countsByType[e.type] || 0) + 1;
    countsByActor[e.actor] = (countsByActor[e.actor] || 0) + 1;
  }
  return {
    project: status.title, stage: status.stage, percent: status.percent,
    blocks: (status.blocks || []).map(b => ({ id: b.id, state: b.state, percent: b.percent ?? null })),
    logCount: log.length, countsByType, countsByActor,
    latestLog: log.length ? log[log.length - 1] : null,
    blockers: status.blockers || [],
    next: status.next || status.nextAction || null,
  };
}

export function renderProgressHtml(status, log) {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = Math.max(0, Math.min(100, Number(status.percent) || 0));
  const rows = (status.blocks || []).map(b => `<tr><td>${esc(b.id)}</td><td>${esc(b.state)}</td><td>${b.percent ?? ""}</td><td>${esc(b.owner || "")}</td></tr>`).join("");
  const logs = log.slice(-100).reverse().map(e => `<li><b>${esc(e.ts)}</b> · ${esc(e.actor)} · <code>${esc(e.type)}</code> — ${esc(e.message)}</li>`).join("");
  return `<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><title>${esc(status.title)} · PRW 进度</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font:15px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;margin:0;background:#0b1020;color:#eaf2ff}.w{max-width:1050px;margin:0 auto;padding:28px}h1{margin:0 0 4px}h2{font-size:17px;margin:24px 0 8px}.card{background:#121a31;border:1px solid #2c3e66;border-radius:14px;padding:16px;margin:12px 0}.bar{height:18px;border-radius:9px;background:#24304b;overflow:hidden}.fill{height:100%;background:linear-gradient(90deg,#7dd3fc,#86efac);width:${pct}%}.meta{color:#9fb0d0;font-size:13px}table{width:100%;border-collapse:collapse}td,th{padding:6px 10px;border-bottom:1px solid #263655;text-align:left}ul{padding-left:20px}li{margin:5px 0}code{color:#d8b4fe}.pill{display:inline-block;border:1px solid #4b6895;border-radius:99px;padding:2px 10px;margin-right:6px;font-size:12px}</style>
<div class="w"><h1>${esc(status.title)}</h1><div class="meta">PRW 项目进度 · stage: <span class="pill">${esc(status.stage)}</span> updated: ${esc(status.updated || "")}</div>
<div class="card"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><b>${esc(status.current || status.next || "")}</b><b>${pct}%</b></div><div class="bar"><div class="fill"></div></div><div class="meta" style="margin-top:8px">下一步：${esc(status.next || "—")}</div></div>
<h2>任务块</h2><div class="card"><table><tr><th>ID</th><th>状态</th><th>%</th><th>负责</th></tr>${rows || '<tr><td colspan="4">暂无块</td></tr>'}</table></div>
<h2>项目日志（最近 100 条，倒序）</h2><div class="card"><ul>${logs || "<li>暂无日志</li>"}</ul></div></div></html>`;
}
