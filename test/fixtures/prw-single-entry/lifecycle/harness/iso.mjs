// Isolated DSH profile + CLI runner for spikes/QA. Never touches the real profile or install.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TASK_DIR = path.join(path.resolve(HERE, "../../../../../.."), ".dsh", "tasks", "2026-12-27-prw-single-entry");
export const WORKSPACE = path.resolve(TASK_DIR, "../../..");
export const REPO_DIR = path.join(WORKSPACE, "dsh-pjw");
export const DEFAULT_EXE = "C:\\Users\\Administrator\\AppData\\Local\\Programs\\DeepSeek Harness\\DeepSeek Harness.exe";
export const DSH_EXE = process.env.PRW_DSH_EXE || DEFAULT_EXE;
export const CLI_JS = path.join(path.dirname(DSH_EXE), "resources", "app.asar", "dsh", "node_modules", "@deepseek-ai", "dsh-desktop-host", "lib", "cli.js");

export function sha256File(file) {
  // Lazy import keeps this helper usable from plain Node.
  return import("node:crypto").then(({ createHash }) => new Promise((resolve, reject) => {
    const h = createHash("sha256");
    const s = fs.createReadStream(file);
    s.on("data", (c) => h.update(c));
    s.on("error", reject);
    s.on("end", () => resolve(h.digest("hex")));
  }));
}

export function hashTree(root, { maxFiles = 20000, skip = () => false } = {}) {
  const entries = [];
  let count = 0;
  const walk = (dir) => {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of list) {
      if (count >= maxFiles) return;
      const full = path.join(dir, ent.name);
      const rel = path.relative(root, full);
      if (skip(rel, ent)) continue;
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        count += 1;
        try {
          const h = crypto.createHash("sha256");
          const fd = fs.openSync(full, "r");
          const buf = Buffer.alloc(1 << 20);
          let n;
          while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
          fs.closeSync(fd);
          entries.push({ rel: rel.replaceAll("\\", "/"), hash: h.digest("hex") });
        } catch { /* unreadable file: skip */ }
      }
    }
  };
  walk(root);
  entries.sort((a, b) => a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0);
  const all = crypto.createHash("sha256").update(JSON.stringify(entries)).digest("hex");
  return { root, files: entries.length, hash: all, entries };
}

export function ensureJunction(linkPath, target) {
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  try { fs.rmSync(linkPath, { recursive: false, force: true }); } catch { /* ignore */ }
  try {
    const st = fs.lstatSync(linkPath);
    if (st.isSymbolicLink() || st.isDirectory()) fs.rmSync(linkPath, { recursive: true, force: true });
  } catch { /* absent */ }
  fs.symlinkSync(target, linkPath, "junction");
}

export function copyDir(src, dst, { skip = () => false } = {}) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const rel = ent.name;
    if (skip(rel, ent)) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d, { skip: () => false });
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

/** Create a fresh isolated DSH_HOME with a headless-derived custom profile `spk`.
 * `extraBundles`: bundle package names appended after base+headless.
 * `links`: { packageName: absoluteDir } junctioned into profile node_modules and declared as link deps. */
export function makeIsolatedHome(name, { homeRoot, profileName = "spk", extraBundles = [], links = {}, pluginDir = REPO_DIR } = {}) {
  const base = homeRoot || path.join(TASK_DIR, "work", "spikes", "vertical", "runs", name);
  const home = path.join(base, "home");
  fs.rmSync(home, { recursive: true, force: true });
  const profileDir = path.join(home, "profiles", profileName);
  fs.mkdirSync(profileDir, { recursive: true });
  fs.writeFileSync(path.join(profileDir, "cordis.yml"), "[]\n");
  fs.writeFileSync(path.join(profileDir, "cordis.patch.yml"), "[]\n");
  fs.writeFileSync(path.join(profileDir, "pnpm-workspace.yaml"), "packages: []\n");
  const allLinks = { ...links };
  if (pluginDir) allLinks["dsh-pjw"] = pluginDir;
  const dependencies = {};
  for (const [pkg, dir] of Object.entries(allLinks)) {
    ensureJunction(path.join(profileDir, "node_modules", ...pkg.split("/")), dir);
    dependencies[pkg] = `link:${dir}`;
  }
  fs.writeFileSync(path.join(profileDir, "package.json"), JSON.stringify({
    name: `dsh-profile-${profileName}`,
    private: true,
    dependencies,
    dsh: { profile: { bundles: ["@deepseek-ai/dsh-base", ...extraBundles] } },
  }, null, 2));
  return { base, home, profileDir, profileName };
}

export function mockProviderOverlay({ provider = "spike-mock", baseURL, model = "mock-1" } = {}) {
  return [
    "- insert:",
    "    - id: llm-pi-ai-spike",
    "      name: '@deepseek-ai/dsh-llm-pi-ai/provider'",
    "      config:",
    `        provider: ${provider}`,
    "        displayName: Spike Mock (isolated)",
    "        api: openai-completions",
    `        baseURL: ${baseURL}`,
    "        apiKeyEnv: SPIKE_MOCK_API_KEY",
    "        defaultContextWindow: 131072",
    "        defaultMaxTokens: 4096",
    "        compat:",
    "          supportsDeveloperRole: false",
    "          supportsReasoningEffort: false",
    "        models:",
    `          - id: ${model}`,
    "            name: Spike Mock Model",
    "            contextWindow: 131072",
    "            maxTokens: 4096",
    "            input:",
    "              - text",
    "- id: agent-default-model",
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    "  config:",
    `    provider: ${provider}`,
    `    model: ${model}`,
    "- id: subagent",
    "  name: '@deepseek-ai/dsh-subagent'",
    "  config:",
    "    maxActiveSubagents: 8",
    "    maxDepth: 8",
    "",
  ].join("\n");
}

/** Run the desktop-bundled dsh CLI under an isolated DSH_HOME. */
export function runDsh({ home, profile = "spk", patch, args = [], extraEnv = {}, cwd = TASK_DIR, timeoutMs = 180000, stdinText } = {}) {
  const cliArgs = ["--expose-internals", CLI_JS, "--profile", profile];
  if (patch) cliArgs.push("--patch", patch);
  cliArgs.push(...args);
  const env = { ...process.env };
  for (const key of ["DSH_PROFILE_DIR", "DSH_PROFILE", "DSH_SESSION_ID", "DSH_SHELL", "DSH_WEB_URL", "DSH_NODE_EXECUTABLE", "DSH_INSTALL_DIR", "DSH_HOME"]) delete env[key];
  Object.assign(env, {
    DSH_HOME: home,
    ELECTRON_RUN_AS_NODE: "1",
    SPIKE_MOCK_API_KEY: "spike-dummy-key",
    ...extraEnv,
  });
  return new Promise((resolve, reject) => {
    const child = spawn(DSH_EXE, cliArgs, { cwd, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch { /* ignore */ }
      resolve({ code: null, timedOut: true, stdout, stderr, argv: cliArgs });
    }, timeoutMs);
    child.stdout.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("error", (err) => { if (settled) return; settled = true; clearTimeout(timer); reject(err); });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr, argv: cliArgs });
    });
    if (stdinText !== undefined) { child.stdin.write(stdinText); }
    child.stdin.end();
  });
}

export function writeRunFiles(dir, files) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
}
