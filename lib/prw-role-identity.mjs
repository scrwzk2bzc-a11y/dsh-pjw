// Durable PRW role identity: reserve childId -> role *before* startActivation; lookup uses the child's own id only.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";

export class RoleIdentityError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = "RoleIdentityError";
    this.code = code;
  }
}

/** Default store: $PRW_ROLE_STORE, else $DSH_HOME/prw/role-identities.json. Runtime state, never a credential. */
export function defaultRoleIdentityFile(env = process.env) {
  if (env.PRW_ROLE_STORE) return env.PRW_ROLE_STORE;
  const home = env.DSH_HOME || path.join(os.homedir(), ".dsh");
  return path.join(home, "prw", "role-identities.json");
}

function emptyStore() { return { version: 1, records: {} }; }

function readStore(file) {
  let raw;
  try { raw = fs.readFileSync(file, "utf8"); } catch (error) {
    if (error?.code === "ENOENT") return emptyStore();
    throw new RoleIdentityError("PRW_ROLE_IDENTITY_IO", `cannot read role identity store ${file}: ${error?.message ?? error}`, { cause: error });
  }
  let data;
  try { data = JSON.parse(raw); } catch (error) {
    throw new RoleIdentityError("PRW_ROLE_IDENTITY_CORRUPT", `role identity store ${file} is not valid JSON`, { cause: error });
  }
  if (!data || data.version !== 1 || typeof data.records !== "object" || data.records === null || Array.isArray(data.records)) {
    throw new RoleIdentityError("PRW_ROLE_IDENTITY_CORRUPT", `role identity store ${file} has an unsupported shape`);
  }
  return data;
}

function writeStoreDurably(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  const fd = fs.openSync(tmp, "w");
  try {
    fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

/**
 * @param {object} options
 * @param {string} [options.file]
 * @param {Set<string>|string[]} options.validRoles
 * @param {() => string} [options.now]
 * @param {() => string} [options.uuid]
 */
export function createRoleIdentityStore({ file, validRoles, now = () => new Date().toISOString(), uuid = () => randomUUID() } = {}) {
  if (!file) throw new RoleIdentityError("PRW_ROLE_IDENTITY_NO_FILE", "role identity store requires a file path");
  const roles = validRoles instanceof Set ? validRoles : new Set(validRoles ?? []);
  if (roles.size === 0) throw new RoleIdentityError("PRW_ROLE_UNKNOWN", "role identity store requires a non-empty role set");

  const reserve = ({ role, parentSessionId, label = null } = {}) => {
    if (typeof role !== "string" || !roles.has(role)) {
      throw new RoleIdentityError("PRW_ROLE_UNKNOWN", `cannot reserve unknown PRW role ${JSON.stringify(role)}`);
    }
    if (typeof parentSessionId !== "string" || parentSessionId.length === 0) {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_NO_PARENT", "reserve requires a durable parentSessionId");
    }
    if (label !== null && (typeof label !== "string" || label.length > 200)) {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_BAD_LABEL", "label must be a short string or null");
    }
    const data = readStore(file);
    const childId = `session-${uuid()}`;
    if (Object.prototype.hasOwnProperty.call(data.records, childId)) {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_CONFLICT", `reserved childId ${childId} already exists in the role identity store`);
    }
    const record = Object.freeze({ role, parentSessionId, label, status: "reserved", createdAt: now() });
    data.records[childId] = record;
    writeStoreDurably(file, data);
    return { childId, record };
  };

  const lookup = (childId) => {
    if (typeof childId !== "string" || childId.length === 0) {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_MISSING", "lookup requires a childId");
    }
    const data = readStore(file);
    if (!Object.prototype.hasOwnProperty.call(data.records, childId)) return { found: false, childId };
    const record = data.records[childId];
    if (!record || typeof record !== "object" || typeof record.role !== "string" || record.role.length === 0 || typeof record.parentSessionId !== "string") {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_CORRUPT", `role identity record for ${childId} is malformed`);
    }
    if (!roles.has(record.role)) {
      throw new RoleIdentityError("PRW_ROLE_UNKNOWN", `role identity record for ${childId} names unknown role ${JSON.stringify(record.role)}`);
    }
    return { found: true, childId, role: record.role, record: Object.freeze({ ...record }) };
  };

  const markStatus = (childId, status, extra = {}) => {
    if (typeof status !== "string" || status.length === 0) throw new RoleIdentityError("PRW_ROLE_IDENTITY_BAD_STATUS", "markStatus requires a status");
    const data = readStore(file);
    if (!Object.prototype.hasOwnProperty.call(data.records, childId)) {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_MISSING", `no role identity record for ${childId}`);
    }
    const previous = data.records[childId];
    if (!previous || typeof previous !== "object" || typeof previous.role !== "string") {
      throw new RoleIdentityError("PRW_ROLE_IDENTITY_CORRUPT", `role identity record for ${childId} is malformed`);
    }
    const record = Object.freeze({ ...previous, ...extra, role: previous.role, status, updatedAt: now() });
    data.records[childId] = record;
    writeStoreDurably(file, data);
    return { childId, record };
  };

  const dump = () => readStore(file);

  return Object.freeze({ file, reserve, lookup, markStatus, dump });
}
