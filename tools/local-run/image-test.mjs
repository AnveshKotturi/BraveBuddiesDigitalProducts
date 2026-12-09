// Render ONE picture through the local shim (free, Z-Image on the laptop studio server).
// Validates the picture path (shim -> studio /image -> PNG -> base64) without running a whole book.
//   node tools/local-run/image-test.mjs [--size=768x768] [--out=dir] [--prompt="..."]
// Takes ~10-15 minutes on the RTX 4050 (model load + 9 steps). Free the GPU first: `ollama stop qwen3:8b`.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

try {
  const { setGlobalDispatcher, Agent } = await import("undici");
  setGlobalDispatcher(new Agent({ headersTimeout: 60 * 60_000, bodyTimeout: 60 * 60_000, connectTimeout: 30_000 }));
} catch {}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=?(.*)$/);
    return m ? [m[1], m[2] || "true"] : [a, "true"];
  })
);
const size = String(args.size || "768x768");
const outDir = args.out ? String(args.out) : join(fileURLToPath(new URL("./", import.meta.url)), "out");
const prompt =
  args.prompt ||
  "Children's book illustration: a small red fox with a cream chest, a white-tipped bushy tail and a moss-green scarf, carrying a little brass lantern, walking along a moonlit woodland path. Hand-painted gouache and watercolour style, night blues, moss greens and amber lantern glow, cosy and calm, no text.";

const { localShim } = await import("../../src/local.js");
mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const out = await localShim({ LOCAL_LOG: "1" }).run("local/z-image", { prompt, size });
const buf = Buffer.from(out.image, "base64");
const file = join(outDir, "zimage-test.png");
writeFileSync(file, buf);
console.log(`image-test: ${buf.length} bytes in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${file}`);
