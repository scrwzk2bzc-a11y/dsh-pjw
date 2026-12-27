import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRoleIdentityStore, defaultRoleIdentityFile, RoleIdentityError } from "../lib/prw-role-identity.mjs";

// Identity records exist only for delegable child roles; a child must never be able to claim the root lead role.
const roles = new Set(["pm", "review", "wh"]);
function tempStore(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prw-identity-"));
  return { dir, file: path.join(dir, "prw", "role-identities.json"), store: createRoleIdentityStore({ file: path.join(dir, "prw", "role-identities.json"), validRoles: roles, ...options }) };
}
const code = (fn, expected) => assert.throws(fn, (error) => error instanceof RoleIdentityError && error.code === expected);

test("default file: PRW_ROLE_STORE wins, else $DSH_HOME/prw/role-identities.json", () => {
  assert.equal(defaultRoleIdentityFile({ PRW_ROLE_STORE: "C:/x/store.json", DSH_HOME: "C:/home" }), "C:/x/store.json");
  assert.equal(defaultRoleIdentityFile({ DSH_HOME: "C:/home" }), path.join("C:/home", "prw", "role-identities.json"));
});

test("reserve durably writes childId -> role before returning; lookup uses the child id only", () => {
  let n = 0;
  const { file, store } = tempStore({ now: () => "2026-12-27T10:00:00.000Z", uuid: () => `uuid-${++n}` });
  const reserved = store.reserve({ role: "pm", parentSessionId: "session-root", label: "pm-check" });
  assert.equal(reserved.childId, "session-uuid-1");
  assert.equal(reserved.record.role, "pm");
  assert.equal(reserved.record.status, "reserved");
  assert.equal(fs.existsSync(file), true, "written before any startActivation call");
  const onDisk = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(onDisk.version, 1);
  assert.equal(onDisk.records[reserved.childId].role, "pm");
  // A fresh store instance (new process) returns the same role using only the child id.
  const fresh = createRoleIdentityStore({ file, validRoles: roles });
  const looked = fresh.lookup(reserved.childId);
  assert.equal(looked.found, true);
  assert.equal(looked.role, "pm");
  assert.equal(fresh.lookup(reserved.childId).role, looked.role);
  assert.equal(fresh.lookup("session-unknown").found, false);
});

test("markStatus records audit state without changing the role", () => {
  const { file, store } = tempStore({ uuid: () => "fixed" });
  const { childId } = store.reserve({ role: "wh", parentSessionId: "session-pm" });
  store.markStatus(childId, "started");
  store.markStatus(childId, "failed", { failure: "injected" });
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(data.records[childId].role, "wh");
  assert.equal(data.records[childId].status, "failed");
  assert.equal(data.records[childId].failure, "injected");
  assert.ok(data.records[childId].updatedAt);
  assert.equal(store.lookup(childId).role, "wh");
});

test("unknown roles, bad input, conflicts are rejected", () => {
  const { file, store } = tempStore({ uuid: () => "fixed" });
  for (const role of ["lead", "hacker", "", null, undefined]) code(() => store.reserve({ role, parentSessionId: "session-root" }), "PRW_ROLE_UNKNOWN");
  assert.equal(fs.existsSync(file), false, "rejected reservations write nothing");
  code(() => store.reserve({ role: "pm", parentSessionId: "" }), "PRW_ROLE_IDENTITY_NO_PARENT");
  code(() => store.reserve({ role: "pm", parentSessionId: "session-root", label: "x".repeat(300) }), "PRW_ROLE_IDENTITY_BAD_LABEL");
  store.reserve({ role: "pm", parentSessionId: "session-root" });
  code(() => store.reserve({ role: "wh", parentSessionId: "session-root" }), "PRW_ROLE_IDENTITY_CONFLICT");
  code(() => store.markStatus("session-nope", "started"), "PRW_ROLE_IDENTITY_MISSING");
  code(() => store.lookup(""), "PRW_ROLE_IDENTITY_MISSING");
  code(() => createRoleIdentityStore({ file, validRoles: [] }), "PRW_ROLE_UNKNOWN");
  code(() => createRoleIdentityStore({ validRoles: roles }), "PRW_ROLE_IDENTITY_NO_FILE");
});

test("corrupt store or malformed/unknown-role records fail closed", () => {
  const { file, store } = tempStore({ uuid: () => "fixed" });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "{not json");
  code(() => store.lookup("session-x"), "PRW_ROLE_IDENTITY_CORRUPT");
  code(() => store.reserve({ role: "pm", parentSessionId: "session-root" }), "PRW_ROLE_IDENTITY_CORRUPT");
  fs.writeFileSync(file, JSON.stringify({ version: 1, records: { "session-bad": { role: "", parentSessionId: "p" } } }));
  code(() => store.lookup("session-bad"), "PRW_ROLE_IDENTITY_CORRUPT");
  fs.writeFileSync(file, JSON.stringify({ version: 1, records: { "session-ghost": { role: "ghost", parentSessionId: "p" } } }));
  code(() => store.lookup("session-ghost"), "PRW_ROLE_UNKNOWN");
  fs.writeFileSync(file, JSON.stringify({ version: 99, records: {} }));
  code(() => store.lookup("session-x"), "PRW_ROLE_IDENTITY_CORRUPT");
});

test("store holds no secrets, no network, and file path is runtime state", () => {
  const { file, store } = tempStore({ uuid: () => "fixed" });
  store.reserve({ role: "review", parentSessionId: "session-pm", label: "review" });
  const text = fs.readFileSync(file, "utf8");
  assert.ok(!/api[_-]?key|token|password|bearer/i.test(text));
  assert.ok(file.includes("prw"));
});
