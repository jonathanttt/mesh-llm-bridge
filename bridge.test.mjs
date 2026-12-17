import test from "node:test";
import assert from "node:assert/strict";
import { chat } from "./client.mjs";
import { mock } from "./fixture-server.mjs";
import { prepare, verify } from "./bridge.mjs";
import { entry, modelName, offers } from "./fixtures.mjs";

const target = offers[0].provider_id;
const options = { model: modelName, target };
async function host(t, config) {
  const server = await mock(config);
  t.after(() => server.close());
  return server;
}

test("HTTP loopback sends a URL-encoded lookup and exactly one pinned chat", async (t) => {
  const { port, calls } = await host(t);
  const result = await chat({ ...options, port });
  assert.equal(result.provider, target);
  assert.match(result.text, /Hello/);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].path, "/mesh/v1/models/lookup?id=lab%2Ftiny%40demo%23q4");
  assert.equal(calls[0].target, undefined);
  assert.equal(calls[1].target, target);
  assert.equal(calls[1].path, "/v1/chat/completions");
  const body = JSON.parse(calls[1].data);
  assert.equal(body.model, modelName);
  assert.equal(body.stream, false);
  assert.equal(body.messages.length, 1);
});

test("a short endpoint ID or invalid port never sends even discovery", async (t) => {
  const { port, calls } = await host(t);
  await assert.rejects(chat({ ...options, port, target: "aa" }), /INVALID_TARGET/);
  await assert.rejects(chat({ ...options, port: "9337@example.org" }), /INVALID_PORT/);
  assert.equal(calls.length, 0);
});

for (const [index, [catalog, code]] of [
  [{ ...entry, id: "other-quantization" }, "MODEL_MISMATCH"],
  [{ ...entry, kind: "virtual" }, "UNSUPPORTED_KIND"],
  [{ ...entry, providers: [] }, "AMBIGUOUS_OR_MISSING"],
  [{ ...entry, providers: [offers[0], offers[0]] }, "AMBIGUOUS_OR_MISSING"],
  [{ ...entry, providers: [{ ...offers[0], available: false }] }, "UNAVAILABLE"],
  [{ ...entry, providers: [{ ...offers[0], requires: [{ channel: "foo" }] }] }, "GATED"],
  [
    { ...entry, providers: [{ ...offers[0], workload_class: "embedding" }] },
    "UNSUPPORTED_WORKLOAD",
  ],
].entries()) {
  // Keep cases independent so each one can assert that no POST occurred.
  test("discovery rejects case " + index + " with " + code, async (t) => {
    const { port, calls } = await host(t, { catalog });
    await assert.rejects(chat({ ...options, port }), new RegExp(code));
    assert.equal(calls.length, 1);
  });
}

for (const [scenario, reason] of Object.entries({
  gone: "HTTP_409",
  redirect: "HTTP_302",
  html: "EXPECTED_JSON",
  malformed: "INVALID_JSON",
  empty: "INVALID_COMPLETION",
  wrong: "PROVIDER_MISMATCH",
  missing: "PROVIDER_MISMATCH",
})) {
  test("no redirect or retry after " + scenario, async (t) => {
    const { port, calls } = await host(t, { scenario });
    await assert.rejects(chat({ ...options, port }), new RegExp(reason));
    assert.equal(calls.length, 2);
  });
}

test("a matching response header alone does not prove success", () => {
  const req = prepare(entry, modelName, target);
  const response = {
    status: 200,
    servedBy: target,
    body: { choices: [{ message: { role: "assistant", content: " " } }] },
  };
  assert.throws(() => verify(req, response), /INVALID_COMPLETION/);
  assert.throws(() => verify(req, { ...response, status: 503 }), /HTTP_503/);
});
