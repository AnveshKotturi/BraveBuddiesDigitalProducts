// Free local run of the REAL BookWorkflow against the laptop models (no Cloudflare, no money).
//
//   npm run local:book                      text steps only (story, humanize, art direction, brief check), stops before pictures
//   npm run local:book -- --stop=            run everything including pictures (Z-Image: ~12-16 min per picture, hours for a book)
//   node --import ./tools/local-run/hooks.mjs tools/local-run/run.mjs --out=dir --stop=cast-,child
//
// Text + vision -> Ollama (qwen3:8b / qwen3-vl:4b). Pictures -> studio server 127.0.0.1:8001 (Z-Image Turbo).
// Outputs land in tools/local-run/out/ (gitignored): steps/*.json, r2/ (a fake R2 on disk), summary.txt.
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=?(.*)$/);
    return m ? [m[1], m[2] || "true"] : [a, "true"];
  })
);
const OUT = args.out ? String(args.out) : join(HERE, "out");
const STOP = String(args.stop ?? "cast-,child,character-bible,place-,page-,book-check,release-review,pdf,email")
  .split(",").map((s) => s.trim()).filter(Boolean);
const ID = "local" + Date.now().toString(36);

// Node's fetch aborts at 5 minutes by default; a 8B model on a 6 GB laptop takes longer. Raise it (undici is in node_modules).
try {
  const { setGlobalDispatcher, Agent } = await import("undici");
  setGlobalDispatcher(new Agent({ headersTimeout: 30 * 60_000, bodyTimeout: 30 * 60_000, connectTimeout: 30_000 }));
} catch (e) {
  console.log("local-run: could not raise fetch timeouts (long generations may abort):", e?.message || e);
}

const { BookWorkflow } = await import("../../src/workflow.js");

// ---- fake R2 on disk (same API surface the workflow uses) ----
class FakeR2 {
  constructor(root) {
    this.root = root;
    this.meta = new Map();
    mkdirSync(root, { recursive: true });
  }
  path(key) { return join(this.root, String(key).replace(/[\\/]/g, "__")); }
  async put(key, value, opts) {
    let bytes;
    if (typeof value === "string") bytes = Buffer.from(value, "utf8");
    else if (value instanceof Uint8Array) bytes = Buffer.from(value);
    else if (value instanceof ArrayBuffer) bytes = Buffer.from(new Uint8Array(value));
    else if (value && typeof value.arrayBuffer === "function") bytes = Buffer.from(await value.arrayBuffer());
    else throw new Error("fake R2: unsupported value for " + key);
    writeFileSync(this.path(key), bytes);
    this.meta.set(key, { size: bytes.length, contentType: opts?.httpMetadata?.contentType || null, uploaded: new Date() });
    return { key };
  }
  async get(key) {
    const p = this.path(key);
    if (!existsSync(p)) return null;
    const bytes = readFileSync(p);
    const m = this.meta.get(key);
    return {
      size: bytes.length,
      httpMetadata: m?.contentType ? { contentType: m.contentType } : undefined,
      text: async () => bytes.toString("utf8"),
      json: async () => JSON.parse(bytes.toString("utf8")),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      body: bytes,
    };
  }
  async head(key) {
    const p = this.path(key);
    if (!existsSync(p)) return null;
    const bytes = readFileSync(p);
    const m = this.meta.get(key);
    return { size: bytes.length, httpMetadata: m?.contentType ? { contentType: m.contentType } : undefined, uploaded: new Date() };
  }
  async list({ prefix = "" } = {}) {
    const objects = [...this.meta.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ key: k, ...this.meta.get(k) }));
    return { objects, truncated: false };
  }
  async delete(keys) {
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      try { rmSync(this.path(k), { force: true }); } catch {}
      this.meta.delete(k);
    }
  }
}

const r2 = new FakeR2(join(OUT, "r2"));
const env = {
  AI_PROVIDER: "local",
  TEXT_MODEL: process.env.LOCAL_TEXT_MODEL || "qwen3:8b",
  VISION_MODEL: process.env.LOCAL_VISION_MODEL || "qwen3-vl:4b",
  IMAGE_MODEL: process.env.LOCAL_IMAGE_MODEL || "local/z-image",
  REF_MODEL: process.env.LOCAL_REF_MODEL || "local/z-image",
  MAX_ATTEMPTS: "1",
  LOCAL_NUM_CTX: process.env.LOCAL_NUM_CTX || "8192",
  LOCAL_KEEP_ALIVE: process.env.LOCAL_KEEP_ALIVE ?? 0,
  LOCAL_LOG: process.env.LOCAL_LOG || "1",
  BOOKS: r2,
};

// Fictional demo child, same as the marketing demo book (never a real child).
const ORDER = {
  childName: "Mila", age: 5, pronoun: "she", worry: "dark",
  favourites: ["stars", "her cat"],
  dedication: "For Mila, who is braver than she thinks.",
  appearance: { skin: "medium", hairColour: "dark brown", hairStyle: "curly", glasses: false },
  market: "EU", bundle: "single", bookCount: 1, amount: 0, test: true, demo: true,
};

mkdirSync(join(OUT, "steps"), { recursive: true });
await r2.put(`orders/${ID}/order.json`, JSON.stringify({ ...ORDER, id: ID }));

const timings = [];
const step = {
  async do(name, cfg, fn) {
    for (const s of STOP) {
      if (name.startsWith(s)) {
        const e = new Error(`local-run stop before step: ${name}`);
        e.localStop = true;
        throw e;
      }
    }
    const t0 = Date.now();
    console.log(`[step] ${name} ...`);
    const out = await fn();
    const ms = Date.now() - t0;
    timings.push({ name, ms });
    console.log(`[step] ${name} done in ${(ms / 1000).toFixed(1)}s`);
    try {
      if (out instanceof Uint8Array) writeFileSync(join(OUT, "steps", `${name}.img`), out);
      else writeFileSync(join(OUT, "steps", `${name}.json`), JSON.stringify(out, null, 2));
    } catch (e) {
      console.log(`[step] could not save ${name}:`, e?.message || e);
    }
    return out;
  },
};

console.log(`local-run: order ${ID} | text=${env.TEXT_MODEL} vision=${env.VISION_MODEL} image=${env.IMAGE_MODEL}`);
console.log(`local-run: stop before [${STOP.join(", ") || "nothing"}] | out=${OUT}`);

const wf = new BookWorkflow({}, env);
let stopped = false;
try {
  await wf.run({ payload: { id: ID, email: null } }, step);
  console.log("local-run: workflow completed");
} catch (e) {
  if (e?.localStop) {
    stopped = true;
    console.log(`local-run: stopped by design (${e.message})`);
  } else {
    console.error("local-run: workflow error:", e?.message || e);
    process.exitCode = 1;
  }
}

// ---- report ----
const readOut = (k) => {
  try { return JSON.parse(readFileSync(join(OUT, "r2", k.replace(/[\\/]/g, "__")), "utf8")); } catch { return null; }
};
const status = readOut(`orders/${ID}/status.json`);
const cost = readOut(`orders/${ID}/cost.json`);
const humanized = readOut(`steps/humanize.json`) || readOut(`steps/story.json`);

const lines = [];
lines.push(`local-run ${ID} — ${stopped ? "text steps only (stopped before pictures)" : "full run"}`);
lines.push(`status: ${status?.status} ${status?.step ? "| " + status.step : ""}${status?.error ? " | " + status.error : ""}`);
lines.push(`cost.json: ${cost ? `usd=${cost.usd} text=${cost.text} vision=${cost.vision} pages=${cost.pages} refs=${cost.refs}` : "(none yet)"}`);
lines.push(`timings: ${timings.map((t) => `${t.name} ${(t.ms / 1000).toFixed(0)}s`).join(" | ") || "(none)"}`);
if (humanized) {
  lines.push("");
  lines.push(`TITLE: ${humanized.title}`);
  (humanized.pages || []).forEach((p, i) => {
    const text = typeof p === "string" ? p : p.text;
    lines.push(`${i + 1}. ${text}`);
  });
  if (humanized.toolkit) lines.push("toolkit: " + JSON.stringify(humanized.toolkit));
  if (humanized.closingLine) lines.push("closing: " + humanized.closingLine);
}
const summary = lines.join("\n");
writeFileSync(join(OUT, "summary.txt"), summary);
console.log("\n" + summary);
console.log(`\nlocal-run: outputs in ${OUT}`);
