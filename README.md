# Mesh-LLM Bridge

**Compute Lab 08 / 09** · [Open demo](https://jonathanttt.github.io/mesh-llm-bridge/) · [All labs](https://github.com/jonathanttt/compute-lab-integration#lab-directory) · [← 07 Dora placement](https://github.com/jonathanttt/dora-placement-planner) · [09 Integration →](https://github.com/jonathanttt/compute-lab-integration)

Which worker actually answered the request?

### Guided replay

Trace provider selection, a simulated request and reply checks. A successful HTTP status alone is insufficient. The split scenario separately demonstrates a 32-layer topology. Neither example launches inference.

Choose a scenario above the animation. Pause, jump to a numbered step, or replay the sequence. Detailed controls remain below. With reduced motion enabled, the lesson opens on its result and plays only on request.

**[Open the interactive demo ↗](https://jonathanttt.github.io/mesh-llm-bridge/)** · Try a healthy provider, a gated offer, a stale advertisement or a response naming the wrong provider. Move a layer boundary below the request simulator and download an example deployment lock. Both panels use synthetic values without making inference calls.

## Inspect a measurement from the [integrated demo](https://jonathanttt.github.io/compute-lab-integration/)

In a checkout of [compute-lab-integration](https://github.com/jonathanttt/compute-lab-integration), create a practice summary with Node.js 22. In PowerShell, use UTF-8 explicitly.

```powershell
node measure.mjs --fixture | Set-Content -Encoding utf8 summary.json
```

Open the last panel of the bridge demo and choose `summary.json`. The browser reads up to 64 KiB locally. It shows time to first visible text, total stream time, text event count and any completion token count the server reported. One event can contain several tokens.

The fixture simulates two endpoints in one HTTP process. For a live summary, follow the integrated project's instructions for `measure.mjs --live` with an authorized provider. Matching provider headers and advancing stage counters across multiple endpoints describe activity in a time window. Other requests may have contributed. The JSON is self-reported and cannot authenticate hardware, count physical hosts or attribute a split to one prompt.

## Run locally

Use Node.js 22 with no additional packages.

```sh
node --test
node cli.mjs
```

The default CLI starts a short-lived HTTP server on 127.0.0.1. It sends one discovery request and one targeted chat request to this fixture. The response is a canned greeting. No model or credentials are required. The tests exercise real loopback HTTP, including a 302, HTTP 409, HTML, malformed JSON, missing or mismatched provider headers and empty completions.

## Pin model layers before startup

The browser exports two representations of the **same** split. JSON is the lock for `--split-topology-lock`. TOML is a model configuration with a locked topology. Use one configuration mechanism at a time. The sample IDs, manifest hash and revision are placeholders. Replace them with your own package metadata before any deployment.

### Check the TOML without starting a node

```sh
node split.mjs --toml > example-mesh.toml
mesh-llm config validate --config-path example-mesh.toml --json
```

The TOML option also accepts the input and optional manifest paths described below and requires a model reference with an immutable revision. [Mesh-LLM 0.81.0](https://github.com/Mesh-LLM/mesh-llm/releases/tag/v0.81.0) accepted the default TOML on Windows. Changing the second stage's start to 13 while the first ended at 12 produced a continuity error. This checks the [configuration rules](https://github.com/Mesh-LLM/mesh-llm/blob/v0.81.0/mesh/crates/mesh-llm-config/src/model_validation/topology.rs), without loading a package or contacting a serving peer. It does not validate the JSON lock at runtime.

### Generate a JSON lock

A topology lock fixes stage assignments at startup. It is independent of provider selection on an individual chat request. Try `node split.mjs` for a synthetic lock. For your own package, keep a private input file outside the repository. Replace all example values.

```json
{
  "model": "hf://example/demo-layers@replace-this-revision",
  "layer_count": 32,
  "nodes": [
    "1111111111111111111111111111111111111111111111111111111111111111",
    "2222222222222222222222222222222222222222222222222222222222222222"
  ],
  "cuts": [12]
}
```

The CLI reads the exact bytes of a local `model-package.json` for SHA-256. It does not upload the file or start any worker. Alternatively supply the 64-character lowercase hex `manifest_sha256` in your input and omit the second file. If both are supplied the digests must agree. Use a fresh output filename and check the process exit code before copying the result.

```sh
node split.mjs ../private/input.json ../private/model-package.json > ../private/lock.json
```

Use an exact model or resolved package reference. Supply the actual runtime layer count and one fewer internal cuts than nodes. Cuts must increase strictly. The example covers layers 0–11 and 12–31. The generator accepts distinct full lowercase hex endpoint IDs, a narrower policy than upstream which also accepts unique hostnames. A well-formed ID does not prove that a peer exists.

To run a controlled benchmark on compatible hosts, distribute an identical lock file to **every participating serving host**. On each host use the same single startup model and point to the local copy of the lock.

```sh
mesh-llm serve --model <exact-model-reference> --split --split-topology-lock <path-to-lock.json>
```

The generator validates structural constraints only. It does not verify package compatibility, actual layer count, available KV cache, VRAM or live peer identity. Mesh-LLM checks those at startup. A missing locked stage can cause the route to be withdrawn after the grace period. A lock does not move an in-flight request to another GPU.

See [Mesh-LLM v0.81.0 JSON schema and identity checks](https://github.com/Mesh-LLM/mesh-llm/blob/v0.81.0/mesh/crates/mesh-llm-host-runtime/src/runtime/split_topology_lock.rs), [startup checks](https://github.com/Mesh-LLM/mesh-llm/blob/v0.81.0/mesh/crates/mesh-llm-host-runtime/src/runtime/startup_models.rs#L440-L470) and the [locked topology CLI reference](https://meshllm.cloud/docs/reference/cli/#locked-split-topology). Tests cover generation and validation, without launching a multi-host runtime.

## Optional live check

Use only a Mesh-LLM listener you operate, with a model and provider you are authorized to use. Live mode can send the fixed greeting request through your local listener to a remote provider and consume its resources. Confirm the destination and billing policy first. The bridge has no payment flow or authentication support.

1. Obtain an exact model ID and its full 64-character hex provider ID from the local [discovery API](https://github.com/Mesh-LLM/mesh-llm/blob/a0337fbd0c5387b98a3f747047a51c03f90c838b/mesh/docs/MODEL_DISCOVERY.md). The default catalog URL is `http://127.0.0.1:9337/mesh/v1/models`.
2. Set the two values in your environment and explicitly enable live mode. For example in PowerShell, replace both placeholders.

```powershell
$env:MESH_MODEL = 'replace-with-exact-model-id'
$env:MESH_TARGET = 'replace-with-full-hex-provider-id'
$env:MESH_PORT = '9337'
node cli.mjs --live
```

The only supported HTTP host is 127.0.0.1. The client uses a single 30-second budget across lookup and completion. It never follows redirects or retries against another provider. No credentials or arbitrary prompts are read. Live output contains the verification flag and reply length, without message text or provider IDs. Test coverage uses a fixture, and the live path has not been tested against a running Mesh-LLM deployment.

## What the check establishes

| Step | Acceptance condition |
|---|---|
| GET `/mesh/v1/models/lookup?id=…` | Exact ID, concrete model, one matching available provider, explicit causal generation evidence and no advertised plugin requirements |
| POST `/v1/chat/completions` | The original model ID stays in the body. The full endpoint ID is sent as `x-mesh-target` with a short fixed prompt and streaming disabled. |
| Verify | HTTP 200, JSON, matching `x-mesh-served-by` and nonempty assistant text in the first choice |

This is a conservative subset of [Mesh-LLM provider selection](https://github.com/Mesh-LLM/mesh-llm/blob/a0337fbd0c5387b98a3f747047a51c03f90c838b/mesh/docs/PROVIDER_SELECTION.md). Older providers with unknown workload metadata, gated offers and virtual models are excluded by design. Discovery does not reserve capacity. A provider can disappear between the two calls. Even a matching response header on an error is insufficient, as covered by [upstream response tests](https://github.com/Mesh-LLM/mesh-llm/blob/a0337fbd0c5387b98a3f747047a51c03f90c838b/mesh/crates/mesh-llm-host-runtime/src/network/openai/response/relay.rs#L874-L904).

A successful check verifies the gateway's reported provider and a usable text reply. It does not independently attest inference, select GPUs, change a split topology or prove that a provider ran the model locally.
