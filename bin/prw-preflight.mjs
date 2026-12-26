#!/usr/bin/env node
// PRW preflight CLI (first project). Deterministic checks only; no model calls.
import fs from "node:fs";
import path from "node:path";
import { evaluateReview } from "../lib/prw-review.mjs";
import { validateTaskSplit } from "../lib/prw-task-split.mjs";

const usage = `PRW preflight — deterministic checks before real execution

  node bin/prw-preflight.mjs review <review.json>
      Evaluate a Review scorecard (original 5-dim weights, L2/L3, blockers).

  node bin/prw-preflight.mjs task-split <task-split.json>
      Validate Task-Split seat output (modes, write conflicts, free-model scale cap).

  node bin/prw-preflight.mjs project <dir>
      Validate <dir>/review.json + <dir>/task-split.json, and require PLAN-FROZEN.md.

Exit 0 = pass; 1 = validation failed; 2 = usage/file error.
`;

const [cmd, arg] = process.argv.slice(2);
const readJson = p => JSON.parse(fs.readFileSync(p, "utf8"));
if (!cmd || cmd === "--help" || cmd === "-h") { process.stdout.write(usage); process.exit(0); }

function runReview(file) {
  const r = evaluateReview(readJson(file));
  console.log(JSON.stringify({ check: "review", ...r }, null, 2));
  return r.pass;
}
function runSplit(file) {
  const r = validateTaskSplit(readJson(file));
  console.log(JSON.stringify({ check: "task-split", ...r }, null, 2));
  return r.ok;
}

try {
  if (cmd === "review" || cmd === "task-split") {
    if (!arg) { console.error(usage); process.exit(2); }
    const ok = cmd === "review" ? runReview(arg) : runSplit(arg);
    process.exit(ok ? 0 : 1);
  }
  if (cmd === "project") {
    if (!arg) { console.error(usage); process.exit(2); }
    const dir = path.resolve(arg);
    if (!fs.existsSync(path.join(dir, "PLAN-FROZEN.md"))) { console.error("missing PLAN-FROZEN.md"); process.exit(1); }
    const reviewOk = runReview(path.join(dir, "review.json"));
    const splitOk = runSplit(path.join(dir, "task-split.json"));
    process.exit(reviewOk && splitOk ? 0 : 1);
  }
  console.error(usage); process.exit(2);
} catch (err) {
  console.error(`preflight error: ${err.message}`); process.exit(2);
}
