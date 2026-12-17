import { lookup, prepare, verify } from "./bridge.mjs";

// An inference port, not an arbitrary URL. Never follow a redirect or accept credentials.
export async function chat({ port, model, target, timeoutMs = 30000 }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("INVALID_PORT");
  const signal = AbortSignal.timeout(timeoutMs);
  async function send(path, options = {}) {
    const reply = await fetch("http://127.0.0.1:" + port + path, {
      ...options,
      signal,
      redirect: "manual",
      credentials: "omit",
    });
    if (reply.status !== 200) {
      await reply.body?.cancel();
      throw Error("HTTP_" + reply.status);
    }
    if (
      reply.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
    ) {
      await reply.body?.cancel();
      throw Error("EXPECTED_JSON");
    }
    let body;
    try {
      body = await reply.json();
    } catch {
      throw Error(signal.aborted ? "TIMEOUT" : "INVALID_JSON");
    }
    return { status: reply.status, servedBy: reply.headers.get("x-mesh-served-by"), body };
  }
  const discovered = await send(lookup(model, target));
  const request = prepare(discovered.body, model, target);
  const response = await send(request.path, {
    method: "POST",
    headers: request.headers,
    body: JSON.stringify(request.body),
  });
  return verify(request, response);
}
