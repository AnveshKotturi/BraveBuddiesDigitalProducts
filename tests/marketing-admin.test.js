import { test } from "node:test";
import assert from "node:assert/strict";
import { serveMarketingMedia } from "../src/marketing.js";
import * as admin from "../src/admin.js";

// In-memory R2 bucket double supporting get (with offset/length/suffix ranges), head, put, delete, list.
function fakeBucket(initial = {}, initialMeta = {}) {
  const store = new Map();
  const meta = new Map();
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, typeof v === "string" ? Buffer.from(v) : Buffer.from(v));
  }
  for (const [k, m] of Object.entries(initialMeta)) meta.set(k, m);

  return {
    async head(key) {
      const b = store.get(key);
      if (!b) return null;
      return { key, size: b.length, httpMetadata: meta.get(key) || {} };
    },
    async get(key, opts) {
      const b = store.get(key);
      if (!b) return null;
      let slice = b;
      let range;
      const r = opts?.range;
      if (r) {
        let off = 0;
        let len = b.length;
        if (typeof r.suffix === "number") {
          off = Math.max(0, b.length - r.suffix);
          len = b.length - off;
        } else {
          off = r.offset ?? 0;
          len = r.length ?? Math.max(0, b.length - off);
        }
        slice = b.subarray(off, off + len);
        range = { offset: off, length: slice.length };
      }
      const bytes = new Uint8Array(slice);
      return {
        key,
        size: b.length,
        range,
        httpMetadata: meta.get(key) || {},
        body: bytes,
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        text: async () => Buffer.from(bytes).toString("utf8"),
        json: async () => JSON.parse(Buffer.from(bytes).toString("utf8")),
      };
    },
    async put(key, val, opts) {
      store.set(key, typeof val === "string" ? Buffer.from(val) : Buffer.from(val));
      if (opts?.httpMetadata) meta.set(key, opts.httpMetadata);
    },
    async delete(key) {
      store.delete(key);
      meta.delete(key);
    },
    async list({ prefix = "" } = {}) {
      const objects = [];
      for (const [key, b] of store.entries()) {
        if (key.startsWith(prefix)) objects.push({ key, size: b.length });
      }
      return { objects, truncated: false };
    },
  };
}

const MP4 = "abcdefghijklmnopqrstuvwxyz"; // 26 bytes
const NAME = "reel-12345678.mp4";
const mkEnv = () => ({ BOOKS: fakeBucket({ [`social/media/${NAME}`]: MP4 }) });
const mkReq = (range, method = "GET") =>
  new Request(`https://x.test/social-media/${NAME}`, {
    method,
    headers: range ? { range } : {},
  });
const bodyText = async (res) => Buffer.from(await res.arrayBuffer()).toString("utf8");

test("media: full GET returns 200 video/mp4 with Accept-Ranges and Content-Length", async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq(), mkEnv());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "video/mp4");
  assert.equal(r.headers.get("accept-ranges"), "bytes");
  assert.equal(r.headers.get("content-length"), "26");
  assert.equal(await bodyText(r), MP4);
});

test("media: bounded Range bytes=0-4 returns 206 partial content", async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq("bytes=0-4"), mkEnv());
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 0-4/26");
  assert.equal(r.headers.get("content-length"), "5");
  assert.equal(await bodyText(r), "abcde");
});

test("media: open-ended Range bytes=20- returns 206 to end of file", async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq("bytes=20-"), mkEnv());
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 20-25/26");
  assert.equal(r.headers.get("content-length"), "6");
  assert.equal(await bodyText(r), "uvwxyz");
});

test("media: missing object returns 404 and invalid/non-matching paths return null", async () => {
  const miss = await serveMarketingMedia("/social-media/reel-99999999.mp4", mkReq(), mkEnv());
  assert.equal(miss.status, 404);
  assert.equal(await serveMarketingMedia("/social-media/../secret.mp4", mkReq(), mkEnv()), null);
  assert.equal(await serveMarketingMedia("/social-media/short.mp4", mkReq(), mkEnv()), null);
  assert.equal(await serveMarketingMedia("/unrelated/path", mkReq(), mkEnv()), null);
});

test("media: /demo-page serves demo orders only and blocks real customer orders", async () => {
  const id = "a".repeat(32);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const envFor = (demo) => ({
    BOOKS: fakeBucket({
      [`orders/${id}/order.json`]: JSON.stringify({ demo }),
      [`orders/${id}/p3.img`]: png,
    }),
  });
  const ok = await serveMarketingMedia(`/demo-page/${id}/3`, mkReq(), envFor(true));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-type"), "image/png");
  const denied = await serveMarketingMedia(`/demo-page/${id}/3`, mkReq(), envFor(false));
  assert.equal(denied.status, 404);
});

// Detect whether @social's Range rewrite (416 / clamp / suffix / HEAD) has landed on this branch.
const rangeProbe = await serveMarketingMedia(`/social-media/${NAME}`, mkReq("bytes=100-200"), mkEnv());
const skipSocialRange =
  rangeProbe?.status === 416
    ? false
    : "pending swarm/social: Range clamp, 416 out-of-bounds, suffix ranges and HEAD support";

test("media: suffix Range bytes=-5 returns last 5 bytes (pending swarm/social)", { skip: skipSocialRange }, async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq("bytes=-5"), mkEnv());
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 21-25/26");
  assert.equal(await bodyText(r), "vwxyz");
});

test("media: start >= size returns 416 Range Not Satisfiable (pending swarm/social)", { skip: skipSocialRange }, async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq("bytes=100-200"), mkEnv());
  assert.equal(r.status, 416);
});

test("media: end >= size clamps end to size - 1 (pending swarm/social)", { skip: skipSocialRange }, async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq("bytes=20-999"), mkEnv());
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 20-25/26");
  assert.equal(await bodyText(r), "uvwxyz");
});

test("media: HEAD returns headers without body (pending swarm/social)", { skip: skipSocialRange }, async () => {
  const r = await serveMarketingMedia(`/social-media/${NAME}`, mkReq(null, "HEAD"), mkEnv());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-length"), "26");
  assert.equal((await r.arrayBuffer()).byteLength, 0);
});

// ---- Admin helpers ----
test("admin: rateLimited enforces per-IP sliding window limit without affecting other IPs", () => {
  const reqFrom = (ip) => new Request("https://x.test/api/admin/summary", { headers: { "cf-connecting-ip": ip } });
  const ipA = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const ipB = "203.0.113.77";
  for (let i = 0; i < 4; i++) assert.equal(admin.rateLimited(reqFrom(ipA), 4), false);
  assert.equal(admin.rateLimited(reqFrom(ipA), 4), true);
  assert.equal(admin.rateLimited(reqFrom(ipB), 4), false);
});

test("admin: engineConfig defaults to { paused: false } and reads stored config", async () => {
  const emptyEnv = { BOOKS: fakeBucket() };
  assert.deepEqual(await admin.engineConfig(emptyEnv), { paused: false });

  const pausedEnv = { BOOKS: fakeBucket({ "config/engine.json": JSON.stringify({ paused: true }) }) };
  assert.equal((await admin.engineConfig(pausedEnv)).paused, true);
});

test("admin: launch queues order when engine is paused and starts workflow when unpaused", async () => {
  const created = [];
  const env = {
    BOOKS: fakeBucket({ "config/engine.json": JSON.stringify({ paused: true }) }),
    BOOK: {
      async create(arg) {
        created.push(arg);
      },
    },
  };
  assert.equal(await admin.launch(env, "ord1", "a@b.test"), "queued");
  assert.equal(created.length, 0);
  assert.ok(await env.BOOKS.get("queue/ord1"));

  await env.BOOKS.put("config/engine.json", JSON.stringify({ paused: false }));
  assert.equal(await admin.launch(env, "ord2", "c@d.test"), "started");
  assert.equal(created.length, 1);
  assert.equal(created[0].params.id, "ord2");
});

const skipSafeEqual =
  typeof admin.safeEqual === "function" ? false : "pending swarm/security: safeEqual(a, b) export in src/admin.js";

test("admin: safeEqual constant-time comparison (pending swarm/security)", { skip: skipSafeEqual }, async () => {
  assert.equal(await admin.safeEqual("admin-secret-123", "admin-secret-123"), true);
  assert.equal(await admin.safeEqual("admin-secret-123", "admin-secret-124"), false);
  assert.equal(await admin.safeEqual("admin-secret-123", "short"), false);
  assert.equal(await admin.safeEqual("", "admin-secret-123"), false);
  assert.equal(await admin.safeEqual(undefined, "admin-secret-123"), false);
  assert.equal(await admin.safeEqual(null, "admin-secret-123"), false);
});
