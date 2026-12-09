import test from "node:test";
import assert from "node:assert/strict";
import { BUNDLES, BUNDLE_ORDER, bundlePrice, bundlesForMarket, toPln } from "../src/pricing.js";
import {
  generateBundleCode,
  normaliseCode,
  ensureBundleCredits,
  getBundleCredit,
  redeemBundleCredit,
  refundBundleCredit,
  createAdminCredit,
} from "../src/bundles.js";
import { validateOrder } from "../src/validate.js";
import { planWeek, handleMarketing, handleScheduled } from "../src/marketing.js";
import { handleAdmin } from "../src/admin.js";

function makeMemR2() {
  const store = new Map();
  return {
    store,
    async put(key, value, opts = {}) {
      const text = typeof value === "string" ? value : new TextDecoder().decode(value);
      store.set(key, { text, httpMetadata: opts.httpMetadata || {} });
    },
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        httpMetadata: entry.httpMetadata,
        size: Buffer.byteLength(entry.text),
        async text() { return entry.text; },
        async json() { return JSON.parse(entry.text); },
      };
    },
    async head(key) {
      const entry = store.get(key);
      return entry ? { size: Buffer.byteLength(entry.text), httpMetadata: entry.httpMetadata } : null;
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = "" } = {}) {
      const objects = [];
      for (const [k, v] of store.entries()) {
        if (k.startsWith(prefix)) objects.push({ key: k, size: Buffer.byteLength(v.text) });
      }
      return { objects, truncated: false };
    },
  };
}

test("pricing: bundlePrice and bundlesForMarket return expected PL/EU/US/CA/AU tiers and savings", () => {
  assert.deepEqual(BUNDLE_ORDER, ["single", "pack2", "pack3", "pack5"]);
  const pl = bundlesForMarket("PL");
  assert.equal(pl.length, 4);
  assert.deepEqual(pl.map((b) => b.amount), [3900, 6400, 8900, 12900]);
  assert.deepEqual(pl.map((b) => b.books), [1, 2, 3, 5]);
  assert.equal(pl[0].savingsPct, 0);
  assert.equal(pl[1].savingsPct, 18);
  assert.equal(pl[2].savingsPct, 24);
  assert.equal(pl[3].savingsPct, 34);
  assert.equal(pl[2].badge, "Most popular");
  assert.equal(pl[3].badge, "Best value");
  assert.equal(bundlePrice("US", "pack3").label, "$29.99");
  assert.equal(bundlePrice("EU", "pack5").label, "€32.99");
  assert.equal(bundlePrice("UNKNOWN", "invalid").key, "single");
  assert.equal(bundlePrice("UNKNOWN", "invalid").market, "EU");
  assert.equal(toPln(8900, "pln"), 89);
  assert.equal(toPln(1000, "eur"), 43);
  assert.equal(toPln(0, "usd"), 0);
});

test("bundles: generateBundleCode and normaliseCode enforce BB-XXXX-XXXX format", () => {
  const code = generateBundleCode();
  assert.match(code, /^BB-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(normaliseCode(`  ${code.toLowerCase()}  `), code);
  assert.equal(normaliseCode("BB-0000-1111"), null); // 0 and 1 excluded from CODE_RE
  assert.equal(normaliseCode("invalid"), null);
  assert.equal(normaliseCode(null), null);
});

test("bundles: ensureBundleCredits is idempotent and single books mint no credits", async () => {
  const env = { BOOKS: makeMemR2() };
  assert.equal(await ensureBundleCredits(env, "ord1", { bookCount: 1, market: "PL" }), null);

  const first = await ensureBundleCredits(env, "ord3", { bookCount: 3, market: "PL" });
  assert.ok(first);
  assert.match(first.code, /^BB-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(first.total, 2);
  assert.equal(first.remaining, 2);

  const second = await ensureBundleCredits(env, "ord3", { bookCount: 3, market: "PL" });
  assert.equal(second.code, first.code);
  assert.equal(second.remaining, 2);
});

test("bundles: redeem, duplicate-order rejection, exhaustion and refund flow", async () => {
  const env = { BOOKS: makeMemR2() };
  const minted = await ensureBundleCredits(env, "ord2", { bookCount: 2, market: "EU" });
  assert.equal(minted.remaining, 1);

  const check1 = await getBundleCredit(env, minted.code);
  assert.equal(check1.valid, true);
  assert.equal(check1.remaining, 1);

  const r1 = await redeemBundleCredit(env, minted.code, "child-order-a");
  assert.equal(r1.ok, true);
  assert.equal(r1.remaining, 0);

  const dup = await redeemBundleCredit(env, minted.code, "child-order-a");
  assert.equal(dup.ok, false);

  const exhausted = await redeemBundleCredit(env, minted.code, "child-order-b");
  assert.equal(exhausted.ok, false);

  const check0 = await getBundleCredit(env, minted.code);
  assert.equal(check0.valid, false);
  assert.equal(check0.remaining, 0);

  const refunded = await refundBundleCredit(env, minted.code, "child-order-a");
  assert.equal(refunded, true);
  const checkAfter = await getBundleCredit(env, minted.code);
  assert.equal(checkAfter.valid, true);
  assert.equal(checkAfter.remaining, 1);
});

test("admin: grant-credit requires admin key and mints complimentary creator code", async () => {
  const env = { BOOKS: makeMemR2(), ADMIN_KEY: "test-admin-secret-key" };
  const unauthReq = new Request("https://example.test/api/admin/grant-credit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ count: 3, note: "Creator Marta" }),
  });
  const unauthRes = await handleAdmin("/api/admin/grant-credit", unauthReq, env);
  assert.equal(unauthRes.status, 403);

  const req = new Request("https://example.test/api/admin/grant-credit", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-admin-key": "test-admin-secret-key" },
    body: JSON.stringify({ count: 3, note: "Creator Marta" }),
  });
  const res = await handleAdmin("/api/admin/grant-credit", req, env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.total, 3);
  assert.equal(body.remaining, 3);
  assert.match(body.code, /^BB-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const direct = await createAdminCredit(env, 99, "clamped");
  assert.equal(direct.total, 10);
});

test("validateOrder: supports optional bundle tier and sanitized utm params", () => {
  const v = validateOrder({
    childName: "Zosia",
    age: 5,
    pronoun: "she",
    worry: "dark",
    bundle: "pack3",
    utm: { source: "Instagram!", medium: "reel_08", campaign: "launch-w1", content: "mystery" },
    consent: true,
  });
  assert.equal(v.ok, true);
  assert.equal(v.order.bundle, "pack3");
  assert.deepEqual(v.order.utm, {
    source: "Instagram",
    medium: "reel_08",
    campaign: "launch-w1",
    content: "mystery",
  });

  const def = validateOrder({
    childName: "Leo",
    age: 4,
    pronoun: "he",
    worry: "storms",
    consent: true,
  });
  assert.equal(def.ok, true);
  assert.equal(def.order.bundle, "single");
  assert.equal(def.order.utm, null);

  const bad = validateOrder({
    childName: "Leo",
    age: 4,
    pronoun: "he",
    worry: "storms",
    bundle: "nonexistent",
    consent: true,
  });
  assert.equal(bad.ok, false);
});

test("marketing: planWeek builds 14 reels + 14 posts over 7 dates and Stage-2 publishes social/sample.json", async () => {
  const w = planWeek("https://brave-buddies.example", "2026-12-09");
  assert.equal(w.reels.length, 14);
  assert.equal(w.posts.length, 14);
  const dates = new Set(w.reels.map((r) => r.date));
  assert.equal(dates.size, 7);
  assert.ok(w.reels.some((r) => r.hook === "gift-bundle"));
  assert.ok(w.posts.some((p) => p.caption.includes("89 zł")));

  const env = { BOOKS: makeMemR2(), SITE_URL: "https://brave-buddies.example" };
  const bookId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  await env.BOOKS.put(`orders/${bookId}/order.json`, JSON.stringify({ id: bookId, demo: true }));
  await env.BOOKS.put(`orders/${bookId}/status.json`, JSON.stringify({ status: "ready", title: "Mila and the Starry Night", pdfKey: `books/${bookId}/abcd.pdf` }));
  await env.BOOKS.put(`orders/${bookId}/p0.img`, "jpeg-bytes");
  await env.BOOKS.put(`orders/${bookId}/p1.img`, "jpeg-bytes");
  await env.BOOKS.put("social/current.json", JSON.stringify({
    date: "2026-12-09",
    bookId,
    reels: w.reels.slice(0, 2).map((r, idx) => ({ ...r, video: `/social-media/2026-12-09-aaaaaaaa-reel${idx + 1}.mp4` })),
    posts: w.posts.slice(0, 2),
    stage1: { approvedAt: "2026-12-09T07:00:00.000Z" },
    stage2: null,
  }));

  const approveReq = new Request("https://brave-buddies.example/api/admin/marketing/approve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: 2 }),
  });
  const res = await handleMarketing("/api/admin/marketing/approve", approveReq, env, new URL(approveReq.url), async () => {});
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.bundle.stage2.sampleLive, true);

  const sample = await (await env.BOOKS.get("social/sample.json")).json();
  assert.equal(sample.live, true);
  assert.equal(sample.bookId, bookId);
  assert.equal(sample.cover, `/demo-page/${bookId}/0`);
  assert.ok(sample.pages.length >= 2);

  // Safety gate: POSTING_ENABLED not "on" must be a no-op and leave queue untouched
  await handleScheduled({ cron: "0 7 * * *" }, env);
  const qAfter = await (await env.BOOKS.get("social/queue.json")).json();
  assert.ok(qAfter.items.length > 0);
  assert.ok(qAfter.items.every((it) => it.status === "pending"));
});
