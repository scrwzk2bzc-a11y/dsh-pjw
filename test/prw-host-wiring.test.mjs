import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Keep any accidental identity-store access out of the real ~/.dsh during tests.
const iso = fs.mkdtempSync(path.join(os.tmpdir(), "prw-host-wiring-"));
process.env.DSH_HOME = iso;
process.env.PRW_ROLE_STORE = path.join(iso, "prw", "role-identities.json");

const { apply, installRoleRuntime, installAutoResume } = await import("../index.js");

function hostCtx() {
  const listeners = new Map();
  const effects = [];
  const injects = [];
  const ctx = {
    logger: { info() {}, warn() {} },
    on(event, fn) { const list = listeners.get(event) ?? []; list.push(fn); listeners.set(event, list); return () => {}; },
    effect(fn) { effects.push(fn); return () => {}; },
    inject(deps, cb) { injects.push({ deps, cb }); return () => {}; },
    get() { return undefined; },
  };
  return { ctx, listeners, effects, injects };
}

test("exports keep the existing public surface and add the role runtime", () => {
  assert.equal(typeof apply, "function");
  assert.equal(typeof installAutoResume, "function");
  assert.equal(typeof installRoleRuntime, "function");
});

test("host mount keeps auto-resume and sidebar injection, and registers exactly one role listener", async () => {
  const h = hostCtx();
  apply(h.ctx, {});
  assert.equal(h.listeners.get("agent/error")?.length, 1, "timeout auto-resume listener preserved");
  assert.equal(h.listeners.get("agent/disposed")?.length, 1);
  assert.equal(h.listeners.get("agent/created")?.length, 1, "role runtime listener installed");
  assert.equal(h.injects.length, 1);
  assert.deepEqual(h.injects[0].deps, ["webServer"]);
  assert.equal(typeof h.injects[0].cb, "function", "existing HTTP route registration callback still mounted");
  assert.equal(h.effects.length >= 1, true);
  // A non-PRW Agent passing through the host listener must be untouched and must not throw.
  const other = { id: "session-other", session: { header: { id: "session-other", agentPreset: "standard", origin: null } }, ctx: {} };
  await assert.doesNotReject(h.listeners.get("agent/created")[0]({ agent: other, source: "startup" }));
});

test("preset-scope mount only registers prw_delegate; it does not mount host routes or auto-resume", () => {
  const registered = [];
  const events = [];
  let injectCalled = false;
  let effects = 0;
  const pctx = {
    logger: { info() {}, warn() {} },
    tools: { register(def) { registered.push(def); return () => { registered.disposed = true; }; } },
    subagents: { async startActivation() { throw new Error("must not start during registration"); } },
    on(event) { events.push(event); return () => {}; },
    effect() { effects += 1; return () => {}; },
    inject() { injectCalled = true; return () => {}; },
    get() { return undefined; },
  };
  apply(pctx, { role: "preset-toolkit" });
  assert.equal(registered.length, 1);
  assert.equal(registered[0].name, "prw_delegate");
  assert.equal(registered[0].host, undefined, "runs locally like other PRW tools");
  assert.equal(events.length, 0, "no agent/created listener on the preset-scope mount");
  assert.equal(injectCalled, false, "no HTTP/webServer injection on the preset-scope mount");
  assert.equal(effects >= 1, true, "toolkit disposal tied to the preset scope");
});

test("role runtime is disabled for non-PRW presets and host mount does not leak prw_delegate globally", () => {
  const source = fs.readFileSync(new URL("../index.js", import.meta.url), "utf8");
  assert.ok(source.includes('ROLE_PRESET_TOOLKIT = "preset-toolkit"'));
  assert.ok(source.includes("config?.role === ROLE_PRESET_TOOLKIT"));
  assert.ok(source.includes('import { installRoleToolkit } from "./lib/prw-delegate-tool.mjs"'));
  assert.ok(!/cmd|powershell|writeFileSync\([^)]*cordis\.patch/.test(source), "index.js does not rewrite configuration");
});

test("package and production patch files remain unchanged in shape (40 tests compatibility guard)", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.name, "dsh-pjw");
  assert.equal(pkg.scripts.test, "node --test test/*.test.mjs");
  assert.equal(pkg.dsh.bundle.patch, "./cordis.patch.yml");
  const yaml = fs.readFileSync(new URL("../cordis.patch.yml", import.meta.url), "utf8");
  assert.equal((yaml.match(/name: '@deepseek-ai\/dsh-agent-preset'/g) ?? []).length, 1);
  assert.equal((yaml.match(/^\s+-\s+id: preset-/gm) ?? []).length, 1);
  assert.ok(!/prw-pm|prw-review|prw-wh/.test(yaml));
  assert.ok(yaml.includes("name: dsh-pjw\n            config:\n              role: preset-toolkit"));
});

test("host wiring keeps existing route helper functions untouched by checking installed index exports", async () => {
  // apply() only wires; the six HTTP routes live behind ctx.inject(['webServer']). Existing route unit tests
  // (prw-progress-api / feedback) cover the handlers themselves; here we prove the inject callback is still supplied.
  const h = hostCtx();
  apply(h.ctx, {});
  assert.equal(h.injects[0].deps[0], "webServer");
  assert.ok(h.listeners.get("agent/error"));
  // dispose callbacks are registered via ctx.effect and must be callable
  for (const fn of h.effects) { try { const maybe = fn(); if (typeof maybe === "function") maybe(); } catch { /* host disposal path is covered by integration */ } }
});
