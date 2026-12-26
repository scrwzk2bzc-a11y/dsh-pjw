import test from "node:test";
import assert from "node:assert/strict";
import { parseTotalParametersB, parseTotalParametersBFromId, extractFreeCandidates, selectLargeFreeModels, MIN_FREE_PARAMS_B } from "../lib/prw-free-models.mjs";

test("parameter parser uses total params, not MoE active params", () => {
  assert.equal(parseTotalParametersB("284B-parameter Mixture-of-Experts model (13B active)").parametersB, 284);
  assert.equal(parseTotalParametersB("with 12B active parameters out of 120B total").parametersB, 120);
  assert.equal(parseTotalParametersB("55B active parameters out of 550B total (MoE)").parametersB, 550);
  assert.equal(parseTotalParametersB("about 2.5B active parameters out of 39.8B total").parametersB, 39.8);
  assert.equal(parseTotalParametersB("has 30B parameters with 3B active per token").parametersB, 30);
  assert.equal(parseTotalParametersB("40 billion total parameters and 2.5 billion active").parametersB, 40);
  assert.equal(parseTotalParametersB("Stealth model, free for a limited time"), null);
  assert.equal(parseTotalParametersBFromId("reflection/beam-1.0-501b-a23b").parametersB, 501);
  assert.equal(parseTotalParametersBFromId("nvidia/nemotron-3-ultra-550b-a55b:free").parametersB, 550);
  assert.equal(parseTotalParametersBFromId("prime-intellect/intellect-4:free"), null);
  assert.equal(MIN_FREE_PARAMS_B, 100);
});

test("OpenRouter free requires both prompt/completion 0, text-only output, tools", () => {
  const raw = { data: [
    { id: "free/big:free", name: "Big", description: "120B total parameters", context_length: 1000000, pricing: { prompt: "0", completion: "0" }, architecture: { output_modalities: ["text"] }, supported_parameters: ["tools"] },
    { id: "paid/model", pricing: { prompt: "0.1", completion: "0" }, architecture: { output_modalities: ["text"] }, supported_parameters: ["tools"] },
    { id: "free/music", pricing: { prompt: "0", completion: "0" }, architecture: { output_modalities: ["text", "audio"] }, supported_parameters: ["tools"] },
    { id: "~free/alias:free", pricing: { prompt: "0", completion: "0" }, architecture: { output_modalities: ["text"] }, supported_parameters: ["tools"] },
    { id: "free/small:free", description: "30B parameters", pricing: { prompt: "0", completion: "0" }, architecture: { output_modalities: ["text"] }, supported_parameters: ["tools"] },
  ] };
  const c = extractFreeCandidates("openrouter", raw);
  assert.equal(c.length, 3);
  const big = c.find(x => x.id === "free/big:free");
  assert.equal(big.parametersB, 120);
  assert.equal(big.eligibleForLargeFree, true);
  assert.equal(c.find(x => x.id === "free/small:free").eligibleForLargeFree, false);
  assert.equal(c.find(x => x.id === "~free/alias:free").eligibleForLargeFree, false);
  assert.equal(selectLargeFreeModels(c).length, 1);
});

test("OpenCode Go free uses cost.text input/output 0; evidence overrides unknown size", () => {
  const raw = { data: [
    { id: "beam-contributor", name: "Beam", type: "chat", canonical_id: "reflection/beam-1.0-501b-a23b", description: "23B active parameters", capabilities: { tools: { supported: true } }, limit: { context: 1048576 }, cost: { text: { input: { price: 0 }, output: { price: 0 } } } },
    { id: "iceman-contributor-free", type: "chat", description: "Stealth model", capabilities: { tools: { supported: true } }, cost: { text: { input: { price: 0 }, output: { price: 0 } } } },
    { id: "subq", type: "chat", description: "100B params", capabilities: { tools: { supported: true } }, cost: { text: { input: { price: 0.1 }, output: { price: 0.5 } } } },
  ] };
  const c = extractFreeCandidates("opencode-go", raw, { "opencode-go": { "iceman-contributor-free": { parametersB: 200, source: "test-evidence" } } });
  assert.equal(c.length, 2);
  assert.equal(c.find(x => x.id === "beam-contributor").parametersB, 501);
  assert.equal(c.find(x => x.id === "iceman-contributor-free").parametersB, 200);
  assert.equal(c.find(x => x.id === "iceman-contributor-free").parametersSource, "test-evidence");
  assert.equal(selectLargeFreeModels(c).length, 2);
});

test("Vercel free requires language type and both input/output price 0", () => {
  const raw = { data: [
    { id: "reflection/beam-contributor", type: "language", description: "free", tags: ["tool-use"], pricing: { input: "0", output: "0" } },
    { id: "nvidia/nemotron-3.5-lightning-free", type: "language", description: "30B parameters", tags: ["tool-use"], pricing: { input: "0", output: "0" } },
    { id: "some/video", type: "video", pricing: { input: "0", output: "0" } },
  ] };
  const c = extractFreeCandidates("vercel-ai-gateway", raw, { "vercel-ai-gateway": { "reflection/beam-contributor": { parametersB: 501, source: "test-evidence" } } });
  assert.equal(c.length, 2);
  assert.equal(c.find(x => x.id === "reflection/beam-contributor").eligibleForLargeFree, true);
  assert.equal(c.find(x => x.id === "nvidia/nemotron-3.5-lightning-free").eligibleForLargeFree, false);
});
