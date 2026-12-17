import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { exampleSplit, makeLock, configToml } from "./topology.mjs";

export function fromManifest(input, bytes) {
  // The runtime compares the digest of the original file, including its whitespace.
  const manifest_sha256 = createHash("sha256").update(bytes).digest("hex");
  if (input?.manifest_sha256 !== undefined && input.manifest_sha256 !== manifest_sha256)
    throw Error("MANIFEST_MISMATCH");
  const data = JSON.parse(bytes.toString("utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw Error("INVALID_MANIFEST");
  return makeLock({ ...input, manifest_sha256 });
}

export async function split(args) {
  if (args.length === 0) {
    console.error(
      "Example only. Replace the model, digest, layer count, endpoints and cuts.",
    );
    return makeLock(exampleSplit);
  }
  if (args.length > 2) throw Error("USAGE");
  const input = JSON.parse(await readFile(args[0], "utf8"));
  return args.length === 2 ? fromManifest(input, await readFile(args[1])) : makeLock(input);
}

import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const toml = process.argv[2] === "--toml";
    const lock = await split(process.argv.slice(toml ? 3 : 2));
    process.stdout.write(toml ? configToml(lock) : JSON.stringify(lock, null, 2) + "\n");
  } catch (err) {
    console.error(
      err instanceof SyntaxError
        ? "INVALID_JSON"
        : /^[A-Z_]+$/.test(err.message)
          ? err.message
          : "INPUT_READ_FAILURE",
    );
    process.exitCode = 1;
  }
}
