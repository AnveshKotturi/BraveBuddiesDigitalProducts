import { validateOrder } from "./validate.js";
import { MARKETS, marketForCountry } from "./pricing.js";
import { WORRIES } from "./cast.js";
import { getJson, putJson } from "./store.js";
export { BookWorkflow } from "./workflow.js";
import { launch, engineConfig, handleAdmin, rateLimited } from "./admin.js";
import { handleSocial, refreshInstagram } from "./social.js";
import { handleMarketing, serveMarketingMedia } from "./marketing.js";

const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const newId = () => crypto.randomUUID().replace(/-/g, "");


async function stripeApi(env, path, params, method = "POST") {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? new URLSearchParams(params) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || "Stripe error");
  return j;
}

// Starts the book once: the workflow id is the order id, so a second start fails harmlessly.
async function startBook(env, id, email) {
  const st = await getJson(env, `orders/${id}/status.json`);
  if (st && st.status !== "awaiting_payment") return;
  try {
    await launch(env, id, email);
  } catch {}
}

async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function cleanup(env) {
  const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
  for (const prefix of ["orders/", "books/", "review/"]) {
    let cursor;
    do {
      const l = await env.BOOKS.list({ prefix, cursor });
      const old = l.objects.filter((o) => o.uploaded.getTime() < cutoff).map((o) => o.key);
      if (old.length) await env.BOOKS.delete(old);
      cursor = l.truncated ? l.cursor : undefined;
    } while (cursor);
  }
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(cleanup(env));
    ctx.waitUntil(refreshInstagram(env).catch((e) => console.log("ig refresh", e.message)));
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p.startsWith("/social/")) return handleSocial(req, env, url);
    if (req.method === "GET" && (p.startsWith("/social-media/") || p.startsWith("/demo-page/"))) {
      const r = await serveMarketingMedia(p, req, env);
      if (r) return r;
    }

    if (p.startsWith("/api/admin/")) {
      if (rateLimited(req)) return json({ error: "too many requests, wait a minute" }, 429);
      if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
      if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      if (p.startsWith("/api/admin/marketing")) {
        const mr = await handleMarketing(p, req, env, url, (id) => startBook(env, id, null));
        if (mr) return mr;
      }
      const r = await handleAdmin(p, req.clone(), env);
      if (r) return r;
    }

    if (p === "/api/config") {
      return json({
        market: marketForCountry(req.cf?.country),
        markets: MARKETS,
        worries: Object.entries(WORRIES).map(([key, w]) => ({ key, label: w.label })),
        open: Boolean(env.STRIPE_SECRET_KEY),
        seller: env.SELLER_INFO || "",
      });
    }

    if (p === "/api/checkout" && req.method === "POST") {
      if (!env.STRIPE_SECRET_KEY) return json({ error: "Orders open very soon. Please check back shortly." }, 503);
      if ((await engineConfig(env)).paused) return json({ error: "We're taking a short break from making books. Please come back in a little while." }, 503);
      const v = validateOrder(await req.json().catch(() => ({})));
      if (!v.ok) return json({ error: v.error }, 400);
      const id = newId();
      const m = MARKETS[v.order.market];
      await putJson(env, `orders/${id}/order.json`, { ...v.order, id, currency: m.currency, amount: m.amount });
      await putJson(env, `orders/${id}/status.json`, { status: "awaiting_payment" });
      const s = await stripeApi(env, "checkout/sessions", {
        mode: "payment",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": m.currency,
        "line_items[0][price_data][unit_amount]": String(m.amount),
        "line_items[0][price_data][product_data][name]": `Personalised bedtime book for ${v.order.childName}`,
        "line_items[0][price_data][product_data][description]": "Brave Buddies picture book (PDF), made for your child and delivered in minutes.",
        "metadata[orderId]": id,
        allow_promotion_codes: "true",
        success_url: `${url.origin}/order.html?id=${id}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${url.origin}/?cancelled=1`,
      });
      return json({ url: s.url });
    }

    const m = p.match(/^\/api\/order\/([a-f0-9]{32})$/);
    if (m) {
      const id = m[1];
      let st = await getJson(env, `orders/${id}/status.json`);
      if (!st) return json({ error: "not found" }, 404);
      const sid = url.searchParams.get("session_id");
      if (st.status === "awaiting_payment" && sid && env.STRIPE_SECRET_KEY) {
        const s = await stripeApi(env, `checkout/sessions/${encodeURIComponent(sid)}`, null, "GET").catch(() => null);
        if (s && s.metadata?.orderId === id && s.payment_status === "paid") {
          await startBook(env, id, s.customer_details?.email);
          st = await getJson(env, `orders/${id}/status.json`);
        }
      }
      if (st.pdfKey) st.pdfUrl = `/book/${st.pdfKey}`;
      return json(st);
    }

    if (p === "/api/stripe/webhook" && req.method === "POST") {
      const secret = env.STRIPE_WEBHOOK_SECRET;
      if (!secret) return new Response("not configured", { status: 503 });
      const body = await req.text();
      const sig = Object.fromEntries((req.headers.get("stripe-signature") || "").split(",").map((x) => x.split("=")));
      if (!sig.t || Math.abs(Date.now() / 1000 - Number(sig.t)) > 300 || (await hmacHex(secret, `${sig.t}.${body}`)) !== sig.v1)
        return new Response("bad signature", { status: 400 });
      const ev = JSON.parse(body);
      if (ev.type === "checkout.session.completed" && ev.data.object.payment_status === "paid") {
        const id = ev.data.object.metadata?.orderId;
        if (id) await startBook(env, id, ev.data.object.customer_details?.email);
      }
      return new Response("ok");
    }

    if (p === "/api/admin/test-book" && req.method === "POST") {
      if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      const body = await req.json().catch(() => ({}));
      const v = validateOrder({ ...body, consent: true });
      if (!v.ok) return json({ error: v.error }, 400);
      const id = newId();
      await putJson(env, `orders/${id}/order.json`, { ...v.order, id, amount: 0, test: true });
      await putJson(env, `orders/${id}/status.json`, { status: "awaiting_payment" });
      await startBook(env, id, body.email);
      return json({ id, page: `/order.html?id=${id}` });
    }

    if (p === "/api/admin/summary" && req.method === "POST") {
      if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      const ids = new Map();
      let cursor;
      do {
        const l = await env.BOOKS.list({ prefix: "orders/", cursor });
        for (const o of l.objects) {
          const m2 = o.key.match(/^orders\/([A-Za-z0-9_-]{6,64})\/order\.json$/);
          if (m2) ids.set(m2[1], o.uploaded.getTime());
        }
        cursor = l.truncated ? l.cursor : undefined;
      } while (cursor);
      const recent = [...ids.entries()].sort((a, b) => b[1] - a[1]).slice(0, 150);
      const orders = await Promise.all(
        recent.map(async ([id, at]) => {
          const [o, st, c, bc] = await Promise.all([
            getJson(env, `orders/${id}/order.json`),
            getJson(env, `orders/${id}/status.json`),
            getJson(env, `orders/${id}/cost.json`),
            getJson(env, `orders/${id}/bookcheck.json`),
          ]);
          return {
            id,
            at: new Date(at).toISOString(),
            child: o?.childName,
            age: o?.age,
            worry: WORRIES[o?.worry]?.label || o?.worry,
            market: o?.market,
            currency: o?.currency || null,
            amount: o?.amount || 0,
            test: Boolean(o?.test),
            status: st?.status,
            step: st?.step,
            review: Boolean(st?.review),
            title: st?.title,
            pdfUrl: st?.pdfKey ? `/book/${st.pdfKey}` : null,
            updatedAt: st?.updatedAt,
            costUsd: c?.usd ?? null,
            pictures: c ? c.pages + c.refs : null,
            pageTries: c?.pages ?? null,
            imageModel: c?.imageModel || null,
            costAt: c?.at || null,
            error: st?.error || null,
            bookCheck: bc ? { calls: bc.calls, driftPages: (bc.drift || []).map((d) => d.page) } : null,
          };
        })
      );
      const key = env.STRIPE_SECRET_KEY || "";
      return json({
        orders,
        settings: {
          stripe: key ? (key.startsWith("sk_live") || key.startsWith("rk_live") ? "live" : key.startsWith("sk_test") || key.startsWith("rk_test") ? "test" : "unknown key type") : "missing",
          webhook: Boolean(env.STRIPE_WEBHOOK_SECRET),
          email: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
          seller: Boolean(env.SELLER_INFO),
          textModel: env.TEXT_MODEL,
          imageModel: env.IMAGE_MODEL,
          refModel: env.REF_MODEL,
          visionModel: env.VISION_MODEL,
          maxAttempts: Number(env.MAX_ATTEMPTS || 2),
          reviewFlagged: env.REVIEW_FLAGGED !== "off",
        },
        markets: MARKETS,
      });
    }

    if (p === "/api/admin/review" && req.method === "POST") {
      if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      const items = [];
      const l = await env.BOOKS.list({ prefix: "review/" });
      for (const o of l.objects) {
        const r = await getJson(env, o.key);
        if (r) items.push({ ...r, pdfUrl: r.pdfKey ? `/book/${r.pdfKey}` : null });
      }
      return json({ items });
    }

    if (p === "/api/admin/refund-note" && req.method === "POST") {
      if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      const { id } = await req.json().catch(() => ({}));
      await putJson(env, `orders/${id}/status.json`, { status: "failed", error: "Held by quality check. We will contact you to remake or refund." });
      await env.BOOKS.delete(`review/${id}`);
      return json({ ok: true });
    }

    if (p === "/api/admin/release" && req.method === "POST") {
      if (!env.ADMIN_KEY || req.headers.get("x-admin-key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      const { id } = await req.json().catch(() => ({}));
      const st = await getJson(env, `orders/${id}/status.json`);
      if (!st?.review || !st.pdfKey) return json({ error: "not in review" }, 400);
      await putJson(env, `orders/${id}/status.json`, { status: "ready", pdfKey: st.pdfKey, title: st.title });
      await env.BOOKS.delete(`review/${id}`);
      return json({ ok: true });
    }

    if (p === "/studio" || p === "/studio/") return env.ASSETS.fetch(new Request(new URL("/studio/index.html", url), req));

    const b = p.match(/^\/book\/(books\/[a-z0-9-]{6,64}\/[a-f0-9]{32}\.pdf)$/);
    if (b) {
      const o = await env.BOOKS.get(b[1]);
      if (!o) return new Response("Not found", { status: 404 });
      return new Response(o.body, {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="Brave-Buddies-book.pdf"' },
      });
    }

    return env.ASSETS ? env.ASSETS.fetch(req) : new Response("Not found", { status: 404 });
  },
};
