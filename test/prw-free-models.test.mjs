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
  assert.equal(parseTotalParametersB("Multimodal 320B-total / 18B-active MoE with hybrid attention and tool calling.").parametersB, 320);
  assert.equal(parseTotalParametersB("Preview of StepFun's Step 5: ~600B-total / 27B-active multimodal MoE").parametersB, 600);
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

test("NVIDIA free requires the explicit Free Endpoint listing; no price fields are treated as free", () => {
  const raw = { data: [
    { id: "z-ai/glm-5.3-flash", owned_by: "z-ai" },
    { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", owned_by: "nvidia" },
    { id: "nvidia/not-free-downloadable", owned_by: "nvidia" },
  ] };
  const free = [
    { href: "/z-ai/glm-5-3-flash", title: "GLM 5.3 Flash", description: "Multimodal 320B-total / 18B-active MoE with reasoning and tool calling." },
    { href: "/nvidia/nemotron-3.5-super-vl-120b-a12b", title: "Nemotron 3.5 Super VL", description: "Reasoning model for agentic, coding, tool-calling workloads." },
  ];
  const c = extractFreeCandidates("nvidia", raw, { nvidia: { "z-ai/glm-5.3-flash": { parametersB: 321.32, source: "test-hf" } } }, { nvidiaFreeEndpoints: free });
  assert.equal(c.length, 2);
  assert.ok(!c.find(x => x.id === "nvidia/not-free-downloadable"));
  const glm = c.find(x => x.id === "z-ai/glm-5.3-flash");
  assert.equal(glm.free, true);
  assert.equal(glm.tools, true);
  assert.equal(glm.parametersB, 321.32);
  assert.equal(glm.parametersSource, "test-hf");
  assert.equal(glm.eligibleForLargeFree, true);
  assert.match(glm.freeEvidenceUrl, /build\.nvidia\.com\/z-ai/);
  assert.equal(c.find(x => x.id === "nvidia/nemotron-3.5-super-vl-120b-a12b").parametersB, 120);
});
