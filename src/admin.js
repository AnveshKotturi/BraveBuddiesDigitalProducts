// Owner controls for /studio: engine pause/resume, retry/cancel a book, health, and write-only key management.
import { getJson, putJson } from "./store.js";
import { createAdminCredit } from "./bundles.js";

const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

// Keys the shop needs. Values are never read back, logged or stored outside Cloudflare secrets.
export const KEYS = [
  ["STRIPE_SECRET_KEY", "Stripe secret key (sk_test_… or sk_live_…)"],
  ["STRIPE_WEBHOOK_SECRET", "Stripe webhook signing secret (whsec_…)"],
  ["RESEND_API_KEY", "Resend API key for the delivery email"],
  ["EMAIL_FROM", "Sender address for the delivery email"],
  ["SITE_URL", "Public site address used in emails"],
  ["SELLER_INFO", "Seller details shown on terms and privacy pages"],
  ["ADMIN_KEY", "Studio login key (changing it logs you out)"],
];

export const engineConfig = async (env) => (await getJson(env, "config/engine.json")) || { paused: false };

// Starts (or queues, when paused) the workflow for an order. Instance id is stored so the studio can cancel it.
export async function launch(env, id, email, instanceId = id) {
  if (email) await putJson(env, `orders/${id}/email.json`, { email }); // read by /api/admin/release
  const eng = await engineConfig(env);
  if (eng.paused) {
    await putJson(env, `orders/${id}/status.json`, { status: "queued", step: "Waiting: engine paused" });
    await env.BOOKS.put(`queue/${id}`, JSON.stringify({ id, email: email || null }));
    return "queued";
  }
  await putJson(env, `orders/${id}/status.json`, { status: "generating", step: "Starting" });
  await env.BOOKS.put(`orders/${id}/instance.txt`, instanceId);
  await env.BOOK.create({ id: instanceId, params: { id, email: email || null } });
  return "started";
}

// Constant-time string compare: hash both sides with SHA-256, then compare every byte.
export async function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

// True when the request carries the owner key (header only; never a query string).
export async function isAdmin(req, env) {
  return Boolean(env.ADMIN_KEY) && (await safeEqual(req.headers.get("x-admin-key"), env.ADMIN_KEY));
}

// Simple per-isolate rate limit for admin routes (stops key guessing; not a hard global limit).
const hits = new Map();
export function rateLimited(req, limit = 60) {
  const ip = req.headers.get("cf-connecting-ip") || "?";
  const now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < 60000);
  h.push(now);
  hits.set(ip, h);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return h.length > limit;
}

export async function handleAdmin(p, req, env) {
  if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
  const body = await req.json().catch(() => ({}));

  if (p === "/api/admin/engine") {
    if (typeof body.paused === "boolean") {
      await putJson(env, "config/engine.json", { paused: body.paused });
      let started = 0;
      if (!body.paused) {
        const l = await env.BOOKS.list({ prefix: "queue/" });
        for (const o of l.objects) {
          const q = await getJson(env, o.key);
          await env.BOOKS.delete(o.key);
          if (q?.id) { await launch(env, q.id, q.email); started++; }
        }
      }
      return json({ ...(await engineConfig(env)), started });
    }
    const eng = await engineConfig(env);
    const queued = (await env.BOOKS.list({ prefix: "queue/" })).objects.length;
    return json({
      ...eng,
      queued,
      version: env.CF_VERSION_METADATA?.id || null,
      versionTag: env.CF_VERSION_METADATA?.tag || null,
      imageModel: env.IMAGE_MODEL,
      keys: KEYS.map(([name, label]) => ({ name, label, set: Boolean(env[name]) })),
      canSetKeys: Boolean(env.CF_API_TOKEN && env.CF_ACCOUNT_ID),
    });
  }

  if (p === "/api/admin/retry") {
    const id = String(body.id || "");
    if (!ID_RE.test(id)) return json({ error: "bad id" }, 400);
    const o = await getJson(env, `orders/${id}/order.json`);
    if (!o) return json({ error: "order not found" }, 404);
    const st = await getJson(env, `orders/${id}/status.json`);
    if (st?.status === "ready") return json({ error: "book is already delivered" }, 400);
    if ((!st || st.status === "awaiting_payment") && !o.test) return json({ error: "order is not paid" }, 400);
    const prev = (await env.BOOKS.get(`orders/${id}/instance.txt`).then((x) => x?.text())) || id;
    await env.BOOK.get(prev).then((i) => i.terminate()).catch(() => {});
    await env.BOOKS.delete(`review/${id}`);
    const savedEmail = body.email || (await getJson(env, `orders/${id}/email.json`))?.email || null;
    const r = await launch(env, id, savedEmail, `${id}-r${Date.now().toString(36)}`);
    return json({ ok: true, result: r });
  }

  if (p === "/api/admin/cancel") {
    const id = String(body.id || "");
    if (!ID_RE.test(id)) return json({ error: "bad id" }, 400);
    const inst = (await env.BOOKS.get(`orders/${id}/instance.txt`).then((x) => x?.text())) || id;
    try {
      await (await env.BOOK.get(inst)).terminate();
    } catch (e) {
      return json({ error: "could not stop it: " + String(e?.message || e).slice(0, 120) }, 400);
    }
    await env.BOOKS.delete(`queue/${id}`);
    await putJson(env, `orders/${id}/status.json`, { status: "failed", error: "Stopped by the shop." });
    return json({ ok: true });
  }

  if (p === "/api/admin/key") {
    const name = String(body.name || "");
    const value = typeof body.value === "string" ? body.value.trim() : "";
    if (!KEYS.some(([n]) => n === name)) return json({ error: "unknown key" }, 400);
    if (!value || value.length > 4000) return json({ error: "empty or too long" }, 400);
    if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) return json({ error: "CF_API_TOKEN is not set up yet" }, 400);
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/workers/scripts/${env.WORKER_NAME || "brave-buddies"}/secrets`,
      {
        method: "PUT",
        headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name, text: value, type: "secret_text" }),
      }
    );
    const out = await r.json().catch(() => ({}));
    if (!r.ok || out.success === false) {
      const msg = (out.errors || []).map((e) => e.message).join("; ") || `HTTP ${r.status}`;
      return json({ error: "Cloudflare said: " + msg.slice(0, 200) }, 400);
    }
    return json({ ok: true, name });
  }

  if (p === "/api/admin/grant-credit") {
    const rawCount = body.count === undefined || body.count === null || body.count === "" ? 3 : Number(body.count);
    if (!Number.isInteger(rawCount) || rawCount < 1 || rawCount > 10) {
      return json({ error: "count must be an integer between 1 and 10" }, 400);
    }
    const note = typeof body.note === "string" ? body.note : "";
    const grant = await createAdminCredit(env, rawCount, note);
    return json({ ok: true, ...grant, redeemUrl: `/?code=${grant.code}` });
  }

  return null;
}
