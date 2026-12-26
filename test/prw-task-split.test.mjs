import test from "node:test";
import assert from "node:assert/strict";
import { validateTaskSplit } from "../lib/prw-task-split.mjs";

const block = (id, extra = {}) => ({
  id, objective: "deliver block", input: [], output: "artifact", verify: "tests pass",
  mode: "parallel", dependsOn: [], writeScope: [`work/${id}`], estimatedScale: 50, ...extra,
});
const plan = () => ({
  seat: "task-split", freeModelMaxScale: 120,
  freeModelScaleEvidence: "MODEL-SELECTION.md#20261226-1 + verified trial 2026-12-23",
  blocks: [block("A"), block("B", { writeScope: ["work/B"] })],
});

test("valid plan within verified free-model max scale passes", () => {
  assert.deepEqual(validateTaskSplit(plan()), { ok: true, errors: [] });
});

test("block over freeModelMaxScale fails", () => {
  const p = plan(); p.blocks[0].estimatedScale = 121;
  const r = validateTaskSplit(p);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => e.includes("exceeds freeModelMaxScale")));
});

test("missing scale evidence fails", () => {
  const p = plan(); p.freeModelScaleEvidence = "TBD";
  const r = validateTaskSplit(p);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => e.includes("placeholder")));
});

test("parallel block cannot depend on another; serial/pulse can", () => {
  const p = plan(); p.blocks[0].mode = "parallel"; p.blocks[0].dependsOn = ["B"];
  assert.ok(validateTaskSplit(p).errors.some(e => e.includes("mode=parallel")));
  const s = plan(); s.blocks[0].mode = "serial"; s.blocks[0].dependsOn = ["B"];
  assert.equal(validateTaskSplit(s).ok, true);
});

test("parallel blocks with overlapping writeScope fail", () => {
  const p = plan(); p.blocks[1].writeScope = ["work/A/sub"];
  assert.ok(validateTaskSplit(p).errors.some(e => e.includes("overlapping writeScope")));
});

test("unknown dependency and duplicate id are rejected", () => {
  const p = plan(); p.blocks[0].mode = "pulse"; p.blocks[0].dependsOn = ["Z"];
  assert.ok(validateTaskSplit(p).errors.some(e => e.includes("unknown Z")));
  const d = plan(); d.blocks[1].id = "A";
  assert.ok(validateTaskSplit(d).errors.some(e => e.includes("duplicate block id")));
});
