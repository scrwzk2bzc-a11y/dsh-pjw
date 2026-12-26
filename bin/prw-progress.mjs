#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { appendLog, readStatus, readLog, summarize, renderProgressHtml, LOG_TYPES } from "../lib/prw-progress.mjs";

const usage = `PRW project progress & log

  node bin/prw-progress.mjs show <dir> [--json]
  node bin/prw-progress.mjs log <dir> --actor <name> --type <${LOG_TYPES.join("|")}> --message <text> [--evidence <text>] [--data <json>]
  node bin/prw-progress.mjs analyze <dir>
  node bin/prw-progress.mjs render <dir> [--out <file.html>]   (default: <dir>/PROGRESS.html)

status.json lives in <dir>; PROJECT-LOG.jsonl is append-only. Secrets are redacted before append.`;
const [cmd, dirArg, ...rest] = process.argv.slice(2);
if (!cmd || cmd === "-h" || cmd === "--help") { console.log(usage); process.exit(0); }
if (!dirArg) { console.error(usage); process.exit(2); }
const dir = path.resolve(dirArg);
function opt(name) { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; }
try {
  if (cmd === "show") {
    const s = summarize(dir);
    if (rest.includes("--json")) console.log(JSON.stringify(s, null, 2));
    else console.log(`${s.project}\nstage=${s.stage} percent=${s.percent}% log=${s.logCount}\ncurrent=${s.next ?? "—"}`);
  } else if (cmd === "log") {
    const dataRaw = opt("--data");
    const entry = appendLog(dir, { actor: opt("--actor"), type: opt("--type"), message: opt("--message"), evidence: opt("--evidence"), data: dataRaw ? JSON.parse(dataRaw) : undefined });
    console.log(JSON.stringify(entry));
  } else if (cmd === "analyze") {
    const status = readStatus(dir), log = readLog(dir);
    const countsByType = {}, countsByActor = {};
    for (const e of log) { countsByType[e.type] = (countsByType[e.type] || 0) + 1; countsByActor[e.actor] = (countsByActor[e.actor] || 0) + 1; }
    console.log(JSON.stringify({ project: status.title, stage: status.stage, percent: status.percent, logCount: log.length, countsByType, countsByActor, blockerLogs: log.filter(e => e.type === "issue").slice(-20), latestLog: log.at(-1) ?? null }, null, 2));
  } else if (cmd === "render") {
    const status = readStatus(dir), log = readLog(dir);
    const out = opt("--out") ? path.resolve(opt("--out")) : path.join(dir, "PROGRESS.html");
    fs.writeFileSync(out, renderProgressHtml(status, log), "utf8");
    console.log(out);
  } else { console.error(usage); process.exit(2); }
} catch (err) { console.error(`prw-progress error: ${err.message}`); process.exit(1); }
