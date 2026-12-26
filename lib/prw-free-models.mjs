// PRW free-model identification (stdlib only).
// Free = the provider's current text input AND text output price are both exactly 0.
// Large = total parameters >= 100B (not active parameters); missing size evidence is not eligible.

export const MIN_FREE_PARAMS_B = 100;
export const FREE_PROVIDERS = Object.freeze(["openrouter", "vercel-ai-gateway", "opencode-go"]);

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Parse a total-parameter count in billions from official model metadata text.
 * Does not treat active-parameter counts (e.g. "12B active") as total size.
 */
export function parseTotalParametersB(text) {
  let s = String(text ?? "");
  s = s.replace(/\b\d+(?:\.\d+)?\s*B\s*(?:active|activated)\b(?:\s+parameters?)?/gi, " ");
  s = s.replace(/\b\d+(?:\.\d+)?\s*billion\s*(?:active|activated)\b/gi, " ");
  const patterns = [
    /(\d+(?:\.\d+)?)\s*B\s*[-\s]\s*(?:total\s+)?parameters?\b/gi,
    /(\d+(?:\.\d+)?)\s*B\s+(?:total|params)\b/gi,
    /(\d+(?:\.\d+)?)\s*B\s+(?:dense|MoE)\b/gi,
    /(\d+(?:\.\d+)?)\s*billion\s+(?:total\s+)?parameters?\b/gi,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) return { parametersB: Number(m[1]), source: "catalog-description" };
  }
  return null;
}

export function parseTotalParametersBFromId(id) {
  const m = /(?:^|[-_/])(\d+(?:\.\d+)?)b(?:-a\d+(?:\.\d+)?b)?(?=$|[^a-z0-9])/i.exec(String(id ?? ""));
  return m ? { parametersB: Number(m[1]), source: "catalog-id" } : null;
}

function evidenceFor(evidence, provider, id) {
  if (!evidence) return null;
  const p = evidence[provider];
  if (!p) return null;
  const e = p[id];
  if (e === undefined || e === null) return null;
  if (typeof e === "number") return { parametersB: e, source: "parameter-evidence" };
  if (typeof e === "object" && Number.isFinite(Number(e.parametersB))) {
    return { parametersB: Number(e.parametersB), source: e.source || "parameter-evidence", ...(e.url ? { url: e.url } : {}), ...(e.huggingFaceId ? { huggingFaceId: e.huggingFaceId } : {}) };
  }
  return null;
}

function base(provider, m) {
  return {
    provider, id: String(m.id ?? ""), name: String(m.name ?? m.id ?? ""),
    alias: String(m.id ?? "").startsWith("~") || m.id === "openrouter/free",
    description: String(m.description ?? ""),
  };
}

/** Extract all zero-price general chat candidates from one provider's raw /models JSON. */
export function extractFreeCandidates(provider, rawCatalog, parameterEvidence = null) {
  const models = Array.isArray(rawCatalog) ? rawCatalog : (rawCatalog?.data ?? rawCatalog?.models ?? []);
  const out = [];
  for (const m of models) {
    if (!m || typeof m !== "object") continue;
    let free = false, tools = false, context = null, kind = "";
    if (provider === "openrouter") {
      const price = m.pricing ?? {};
      free = toNumber(price.prompt) === 0 && toNumber(price.completion) === 0;
      const outs = m.architecture?.output_modalities ?? [];
      if (!Array.isArray(outs) || outs.length !== 1 || outs[0] !== "text") continue;
      tools = Array.isArray(m.supported_parameters) && m.supported_parameters.includes("tools");
      context = m.context_length ?? null;
      kind = "text-chat";
    } else if (provider === "vercel-ai-gateway") {
      if (m.type !== "language") continue;
      const price = m.pricing ?? {};
      free = toNumber(price.input) === 0 && toNumber(price.output) === 0;
      tools = Array.isArray(m.tags) && m.tags.includes("tool-use");
      context = m.context_window ?? null;
      kind = "language";
    } else if (provider === "opencode-go") {
      if (m.type !== "chat") continue;
      const t = m.cost?.text ?? {};
      const pin = typeof t.input === "object" ? t.input?.price : t.input;
      const pout = typeof t.output === "object" ? t.output?.price : t.output;
      free = toNumber(pin) === 0 && toNumber(pout) === 0;
      tools = m.capabilities?.tools?.supported === true;
      context = m.limit?.context ?? null;
      kind = "chat";
    } else {
      continue;
    }
    if (!free || !m.id) continue;
    const c = { ...base(provider, m), free: true, kind, tools, context };
    const ev = evidenceFor(parameterEvidence, provider, c.id);
    const parsed = ev ?? parseTotalParametersB(m.description) ?? parseTotalParametersBFromId(m.canonical_id) ?? parseTotalParametersBFromId(m.id);
    if (parsed) { c.parametersB = parsed.parametersB; c.parametersSource = parsed.source; if (parsed.url) c.parametersUrl = parsed.url; if (parsed.huggingFaceId) c.parametersHuggingFaceId = parsed.huggingFaceId; }
    else c.parametersB = null;
    c.eligibleForLargeFree = c.parametersB !== null && c.parametersB >= MIN_FREE_PARAMS_B && c.tools && !c.alias;
    out.push(c);
  }
  return out;
}

export function selectLargeFreeModels(candidates, minParametersB = MIN_FREE_PARAMS_B) {
  return candidates.filter(c => c.free && c.tools && !c.alias && typeof c.parametersB === "number" && c.parametersB >= minParametersB);
}
