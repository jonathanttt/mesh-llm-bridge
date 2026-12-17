import { createServer } from "node:http";
import { once } from "node:events";
import { modelName, entry, offers, fixtureReply } from "./fixtures.mjs";

export async function mock({ scenario = "ok", catalog = entry } = {}) {
  const calls = [];
  const server = createServer(async (req, res) => {
    let data = "";
    for await (const chunk of req) data += chunk;
    const record = {
      path: req.url,
      method: req.method,
      target: req.headers["x-mesh-target"],
      data,
    };
    calls.push(record);
    res.setHeader("Content-Type", "application/json");
    if (
      req.method === "GET" &&
      req.url === "/mesh/v1/models/lookup?id=lab%2Ftiny%40demo%23q4"
    )
      return res.end(JSON.stringify(catalog));
    if (
      req.method !== "POST" ||
      req.url !== "/v1/chat/completions" ||
      record.target !== offers[0].provider_id ||
      JSON.parse(data).model !== modelName
    ) {
      res.statusCode = 400;
      return res.end("{}");
    }
    const { status, servedBy, body } = fixtureReply(scenario);
    if (servedBy) res.setHeader("x-mesh-served-by", servedBy);
    res.statusCode = status;
    if (scenario === "redirect") {
      res.writeHead(302, { location: "/unintended-destination" });
      return res.end();
    }
    if (scenario === "html") {
      res.setHeader("Content-Type", "text/html");
      return res.end("<h1>Login</h1>");
    }
    if (scenario === "malformed") return res.end("invalid json");
    res.end(JSON.stringify(body));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    port: server.address().port,
    calls,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
