import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { exampleSplit as sample, makeLock, configToml } from "./topology.mjs";
import { fromManifest } from "./split.mjs";

test("locked config preserves IDs and ranges and rejects gaps or mutable references", () => {
  const lock = makeLock(sample);
  const config = configToml(lock);
  assert.match(config, /mode = "locked"/);
  for (const stage of lock.stages) {
    assert.ok(config.includes('node = { endpoint_id = "' + stage.node +
      '" }\nlayer_start = ' + stage.layer_start + '\nlayer_end = ' + stage.layer_end));
  }
  for (const model of ["org/m", "org/m@main", "org/m@dev:slice"])
    assert.throws(() => configToml({...lock,model}),/IMMUTABLE/);
  lock.stages[1].layer_start++;
  assert.throws(() => configToml(lock),/INVALID_LOCK/);
});

test("demo CLI prints only the runtime's versioned lock on stdout", () => {
  const data = execFileSync(
    process.execPath,
    [fileURLToPath(new URL("./split.mjs", import.meta.url))],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  assert.deepEqual(JSON.parse(data), {
    version: 1,
    model: sample.model,
    manifest_sha256: sample.manifest_sha256,
    stages: [
      { node: sample.nodes[0], layer_start: 0, layer_end: 12 },
      { node: sample.nodes[1], layer_start: 12, layer_end: 32 },
    ],
  });
});
test("all internal two-node boundaries cover the model exactly once", () => {
  for (let n = 1; n < sample.layer_count; n++) {
    const [a, b] = makeLock({ ...sample, cuts: [n] }).stages;
    assert.deepEqual([a.layer_start, a.layer_end, b.layer_start, b.layer_end], [0, n, n, 32]);
  }
});
test("three stages allow one-layer edge assignments", () => {
  const { stages } = makeLock({
    ...sample,
    nodes: [...sample.nodes, "33".repeat(32)],
    cuts: [1, 31],
  });
  assert.deepEqual(
    stages.map((s) => s.layer_end - s.layer_start),
    [1, 30, 1],
  );
});
test("rejects malformed or duplicate IDs and missing model evidence", () => {
  for (const patch of [
    { nodes: [] },
    { nodes: [sample.nodes[0]] },
    { nodes: ["aa", sample.nodes[1]] },
    { nodes: [sample.nodes[0], sample.nodes[0]] },
    { model: " " },
    { manifest_sha256: "bad" },
    { layer_count: 0x100000000 },
    { layer_count: 1 },
    { layer_count: 3.5 },
  ])
    assert.throws(() => makeLock({ ...sample, ...patch }));
});
test("rejects missing, extra, empty, non-integer and out-of-order cuts", () => {
  const nodes = [...sample.nodes, "33".repeat(32)];
  for (const cuts of [
    [],
    [5],
    [5, 10, 12],
    [0, 2],
    [31, 32],
    [15, 15],
    [16, 2],
    [1, 2.5],
    [2, 33],
  ])
    assert.throws(() => makeLock({ ...sample, nodes, cuts }), /CUT_COUNT|BOUNDARY/);
});
test("hash raw manifest bytes and reject a mismatched expected digest", () => {
  const bytes = Buffer.from('{"test":1}\n');
  const input = { ...sample, manifest_sha256: undefined };
  const result = fromManifest(input, bytes);
  assert.equal(result.manifest_sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.notEqual(
    result.manifest_sha256,
    fromManifest(input, bytes.subarray(0, -1)).manifest_sha256,
  );
  assert.throws(() => fromManifest(sample, bytes), /MANIFEST_MISMATCH/);
  assert.throws(() => fromManifest(input, Buffer.from("[]")), /INVALID_MANIFEST/);
});
