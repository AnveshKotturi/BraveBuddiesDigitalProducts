import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Guards the production/local split so a future deploy cannot silently lose it:
// - production runs on Workers AI (env.AI) with the cheapest FLUX default and no AI_PROVIDER;
// - the laptop shim is reachable only from wrangler.local.jsonc, which has no ai binding (cannot spend).
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readCfg = (file) => {
  const text = readFileSync(join(root, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(text);
};

test("deploy ideals: production is Workers AI + cheapest model; local mode is opt-in and cannot spend", () => {
  const prod = readCfg("wrangler.jsonc");
  assert.equal(prod.ai?.binding, "AI", "production must keep the Workers AI binding");
  assert.equal(prod.vars?.IMAGE_MODEL, "@cf/black-forest-labs/flux-2-klein-4b");
  assert.equal(prod.vars?.REF_MODEL, "@cf/black-forest-labs/flux-2-klein-4b");
  for (const key of ["TEXT_MODEL", "VISION_MODEL"]) {
    assert.match(String(prod.vars?.[key] || ""), /^@cf\//, `${key} must be a Workers AI model`);
  }
  assert.equal(prod.vars?.AI_PROVIDER, undefined, "production must never set AI_PROVIDER");
  assert.deepEqual(
    Object.keys(prod.vars || {}).filter((key) => key.startsWith("LOCAL_")),
    [],
    "production must not carry laptop URLs"
  );

  const local = readCfg("wrangler.local.jsonc");
  assert.equal(local.vars?.AI_PROVIDER, "local", "local config must opt in explicitly");
  assert.equal(local.ai, undefined, "local config must not bind Workers AI, so a local run cannot spend money");
  assert.match(String(local.vars?.IMAGE_MODEL || ""), /^local\//);
});
