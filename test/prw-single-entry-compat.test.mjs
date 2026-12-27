// QA-COMPAT-ROSTER: V1 roster from the production bundle + legacy prw-lead root cold resume + locale parse.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  startMockLlm, makeIsolatedHome, mockProviderOverlay, runDsh, DRIVER, ENV_OVERLAY, REPO_DIR, qaBase, TASK_DIR,
} from "./fixtures/prw-single-entry/lifecycle/harness/qa.mjs";

test("production roster exposes exactly one PRW preset (prw-lead) and an old prw-lead root resumes in a fresh process", async () => {
  const group = "compat"; const name = "roster-1"; const base = qaBase(group, name);
  const mock = await startMockLlm({ script: () => ({ content: "QA-OLD-ROOT-OK" }) });
  const iso = makeIsolatedHome(name, { homeRoot: base, extraBundles: ["@local/prw-spike-driver", "dsh-pjw"], links: { "@local/prw-spike-driver": DRIVER }, pluginDir: REPO_DIR });
  const providerOverlay = path.join(base, "mock-provider.yml");
  fs.writeFileSync(providerOverlay, mockProviderOverlay({ baseURL: mock.url }));
  const runtimeConfig = path.join(base, "qa-runtime-config.yml");
  fs.writeFileSync(runtimeConfig, ["- id: dsh-pjw", "  name: dsh-pjw", "  config:", "    roleDebug: true", ""].join("\n"));
  // Hash the real profile + installation before/after this isolated run (nothing here writes them).
  const realHashes = await hashReal();
  const rootId = `session-${crypto.randomUUID()}`;
  const scenario1 = path.join(base, "scenario-create.json"); const out1 = path.join(base, "evidence-create.json");
  fs.writeFileSync(scenario1, JSON.stringify({ mode: "run", task: "Reply with QA-OLD-ROOT-OK only.", preset: "prw-lead", sessionId: rootId, cwd: base, timeoutMs: 90000 }));
  const r1 = await runDsh({ home: iso.home, args: ["--patch", ENV_OVERLAY, "--patch", providerOverlay, "--patch", runtimeConfig], extraEnv: { PRW_SPIKE_DRIVER: scenario1, PRW_SPIKE_OUT: out1 }, timeoutMs: 140000 });
  const ev1 = fs.existsSync(out1) ? JSON.parse(fs.readFileSync(out1, "utf8")) : {};
  const scenario2 = path.join(base, "scenario-roster.json"); const out2 = path.join(base, "evidence-roster.json");
  fs.writeFileSync(scenario2, JSON.stringify({ mode: "roster", resumeSessions: [rootId], resumePreset: "prw-lead" }));
  const r2 = await runDsh({ home: iso.home, args: ["--patch", ENV_OVERLAY, "--patch", runtimeConfig], extraEnv: { PRW_SPIKE_DRIVER: scenario2, PRW_SPIKE_OUT: out2 }, timeoutMs: 140000 });
  const ev2 = fs.existsSync(out2) ? JSON.parse(fs.readFileSync(out2, "utf8")) : {};
  const hashesAfter = await hashReal();
  const roster = ev2.roster ?? [];
  const prwItems = roster.filter((p) => /prw/i.test(p.id) || /PRW/.test(p.name ?? ""));
  const internal = ["prw-pm", "prw-review", "prw-wh"];
  const inventoryRows = (ev2.inventory ?? []).flatMap((p) => p.rows ?? []);
  const presetRows = inventoryRows.filter((r) => r.kind === "preset" || r.id?.startsWith("preset-") || r.name === "@deepseek-ai/dsh-agent-preset" || r.packageName === "@deepseek-ai/dsh-agent-preset");
  const a = {
    boot1ExitZero: r1.code === 0, boot2ExitZero: r2.code === 0,
    rosterIds: roster.map((p) => p.id),
    prwItemCount: prwItems.length,
    onlyPrwLead: prwItems.length === 1 && prwItems[0].id === "prw-lead",
    noBroken: prwItems.every((p) => !p.broken),
    noInternalIds: internal.every((id) => !roster.some((p) => p.id === id)),
    oldRootCreated: ev1.settled === true && (ev1.rootTail ?? []).some((e) => e.type === "turn/end"),
    oldRootCreatedWithLeadRole: (ev1.roleState ?? []).some((x) => x.ok && x.role === "lead"),
    oldRootResumed: ev2.resumed?.[0]?.ok === true,
    resumedAgentHeader: ev2.resumed?.[0]?.agent?.header ?? null,
    resumedComposed: ev2.resumed?.[0]?.agent?.composed ?? null,
    realProfileUnchanged: realHashes.realProfile.aggregate === hashesAfter.realProfile.aggregate,
    installDirUnchanged: realHashes.installDir.aggregate === hashesAfter.installDir.aggregate,
  };
  a.ok = a.boot1ExitZero && a.boot2ExitZero && a.onlyPrwLead && a.noBroken && a.noInternalIds && a.oldRootCreated && a.oldRootCreatedWithLeadRole && a.oldRootResumed && a.resumedComposed === "prw-lead" && a.realProfileUnchanged && a.installDirUnchanged;
  fs.writeFileSync(path.join(base, "assertions.json"), JSON.stringify({ at: new Date().toISOString(), assertion: a, roster, inventorySummary: (ev2.inventory ?? []).map((p) => ({ id: p.id, name: p.name, rows: (p.rows ?? []).length })) }, null, 2));
  await mock.close();
  assert.equal(r1.code, 0, `boot1 stderr=${r1.stderr.slice(-500)}`);
  assert.equal(r2.code, 0, `boot2 stderr=${r2.stderr.slice(-500)}`);
  assert.equal(a.ok, true, JSON.stringify({ ...a, resumedAgentHeader: undefined }));
});

test("locale JSON files parse and have identical key sets; migration doc states the known cold-resume cost", () => {
  for (const locale of ["zh", "en"]) {
    const data = JSON.parse(fs.readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), "utf8"));
    assert.ok(data && typeof data === "object");
    const other = JSON.parse(fs.readFileSync(new URL(`../locale/${locale === "zh" ? "en" : "zh"}.json`, import.meta.url), "utf8"));
    assert.deepEqual(Object.keys(data).sort(), Object.keys(other).sort());
  }
  const migration = fs.readFileSync(new URL("../docs/MIGRATION-SINGLE-ENTRY.md", import.meta.url), "utf8");
  for (const id of ["prw-pm", "prw-review", "prw-wh"]) assert.ok(migration.includes(id), `migration names ${id}`);
  assert.match(migration, /不可冷恢复|不能冷恢复|cannot cold-resume|cannot be cold-resumed/i);
  assert.match(migration, /prw-lead/);
});

async function hashReal() {
  const out = {};
  const home = process.env.USERPROFILE || "C:\\Users\\Administrator";
  const targets = { realProfile: path.join(home, ".dsh", "profiles", "desktop"), installDir: "C:\\Users\\Administrator\\AppData\\Local\\Programs\\DeepSeek Harness" };
  const crypto = await import("node:crypto");
  for (const [key, root] of Object.entries(targets)) {
    const entries = [];
    const walk = (dir) => {
      let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const ent of list) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else if (ent.isFile()) {
          let st; try { st = fs.statSync(full); } catch { continue; }
          if (st.size > 600 * 1024 * 1024) continue;
          entries.push(`${path.relative(root, full).replaceAll("\\", "/")}:${crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex")}`);
        }
      }
    };
    walk(root);
    entries.sort();
    out[key] = { files: entries.length, aggregate: crypto.createHash("sha256").update(entries.join("\n")).digest("hex") };
  }
  return out;
}
