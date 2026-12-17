import { chat } from "./client.mjs";
import { mock } from "./fixture-server.mjs";
import { modelName, offers } from "./fixtures.mjs";

let fixture;
try {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--live")) throw Error("USAGE");
  if (!args.length) fixture = await mock();
  const result = await chat(
    fixture
      ? { port: fixture.port, model: modelName, target: offers[0].provider_id }
      : {
          port: Number(process.env.MESH_PORT ?? "9337"),
          model: process.env.MESH_MODEL,
          target: process.env.MESH_TARGET,
        },
  );
  console.log(
    JSON.stringify(
      {
        mode: fixture ? "fixture" : "live",
        providerHeaderMatched: true,
        replyLength: result.text.length,
        ...(fixture ? { preview: result.text } : {}),
      },
      null,
      2,
    ),
  );
} catch (err) {
  // Never dump prompts, external response bodies or user configuration.
  console.error(
    /^[A-Z0-9_]+$/.test(err.message)
      ? err.message
      : err.name === "TimeoutError"
        ? "TIMEOUT"
        : "TRANSPORT_FAILURE",
  );
  process.exitCode = 1;
} finally {
  fixture?.close();
}
