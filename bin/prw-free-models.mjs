#!/usr/bin/env node
// Offline evaluator for provider catalog snapshots. It never calls the network or prints credentials.
// Usage: node bin/prw-free-models.mjs <snapshot-dir> [--out <report.json>]
import fs from "node:fs";
import path from "node:path";
import { extractFreeCandidates, selectLargeFreeModels, FREE_PROVIDERS, MIN_FREE_PARAMS_B } from "../lib/prw-free-models.mjs";

const usage = "Usage: node bin/prw-free-models.mjs <snapshot-dir> [--out <report.json>]\nSnapshot dir needs catalog-openrouter.json, catalog-vercel-ai-gateway.json, catalog-opencode-go.json, catalog-nvidia.json (at least one), optional parameter-evidence.json and nvidia-free-endpoints.json (the explicit Free Endpoint listing from build.nvidia.com).";
const [dirArg, ...rest] = process.argv.slice(2);
if (!dirArg || dirArg === "-h" || dirArg === "--help") { console.log(usage); process.exit(dirArg ? 0 : 2); }
const dir = path.resolve(dirArg);
try {
  const evidencePath = path.join(dir, "parameter-evidence.json");
  const evidence = fs.existsSync(evidencePath) ? JSON.parse(fs.readFileSync(evidencePath, "utf8")) : null;
  const nvidiaFreePath = path.join(dir, "nvidia-free-endpoints.json");
  const nvidiaFreeEndpoints = fs.existsSync(nvidiaFreePath) ? JSON.parse(fs.readFileSync(nvidiaFreePath, "utf8")) : [];
  const candidates = [];
  const providerCounts = {};
  for (const provider of FREE_PROVIDERS) {
    if (provider === "nvidia" && !nvidiaFreeEndpoints.length) continue;
    const p = path.join(dir, `catalog-${provider}.json`);
    if (!fs.existsSync(p)) continue;
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    const list = extractFreeCandidates(provider, raw, evidence, provider === "nvidia" ? { nvidiaFreeEndpoints } : {});
    providerCounts[provider] = list.length;
    candidates.push(...list);
  }
  if (!candidates.length) { console.error("No matching catalog snapshots or no free candidates found"); process.exit(1); }
  const eligible = selectLargeFreeModels(candidates, MIN_FREE_PARAMS_B);
  const report = {
    schema: "prw-free-models/1",
    checkedAt: new Date().toISOString(),
    rule: "free = provider input price === 0 AND output price === 0 (current catalog snapshot); eligible = free AND tool-use AND total parameters >= 100B; aliases/unknown size excluded",
    minParametersB: MIN_FREE_PARAMS_B,
    providerCounts,
    candidates,
    eligibleLargeFree: eligible.map(c => ({ provider: c.provider, id: c.id, name: c.name, parametersB: c.parametersB, parametersSource: c.parametersSource, parametersUrl: c.parametersUrl ?? null, tools: c.tools, context: c.context })),
  };
  const outIdx = rest.indexOf("--out");
  const out = outIdx >= 0 ? path.resolve(rest[outIdx + 1]) : path.join(dir, "free-models-report.json");
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`free candidates=${candidates.length} eligible>=100B=${eligible.length}`);
  for (const c of eligible) console.log(`  ${c.provider}/${c.id} — ${c.parametersB}B (${c.parametersSource})`);
  console.log(`report=${out}`);
} catch (e) { console.error(`prw-free-models error: ${e instanceof Error ? e.message : String(e)}`); process.exit(1); }
