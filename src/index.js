import { validateOrder } from "./validate.js";
import { MARKETS, marketForCountry } from "./pricing.js";
import { WORRIES } from "./cast.js";
import { getJson, putJson } from "./store.js";
export { BookWorkflow } from "./workflow.js";
import { launch, engineConfig, handleAdmin, rateLimited, isAdmin, safeEqual } from "./admin.js";
import { handleSocial, refreshInstagram } from "./social.js";
import { handleMarketing, serveMarketingMedia, handleScheduled } from "./marketing.js";

const STUDIO_CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'";
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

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

// Propagates launch errors (used by demo/test routes) and marks the order status failed on error.
async function startBookOrThrow(env, id, email) {
  const st = await getJson(env, `orders/${id}/status.json`);
  if (st && st.status !== "awaiting_payment") return;
  try {
    await launch(env, id, email);
  } catch (e) {
    await putJson(env, `orders/${id}/status.json`, { status: "failed", error: String(e?.message || e).slice(0, 300) }).catch(() => {});
    throw e;
  }
}

// Starts the book once: the workflow id is the order id, so a second start fails harmlessly.
async function startBook(env, id, email) {
  try {
    await startBookOrThrow(env, id, email);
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
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanup(env));
    ctx.waitUntil(refreshInstagram(env).catch((e) => console.log("ig refresh", e.message)));
    ctx.waitUntil(handleScheduled(event, env).catch((e) => console.log("scheduled", e.message)));
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    // Rate-limit /social/* admin routes too; OAuth callbacks and public GET/HEAD media stay open.
    if (p.startsWith("/social/")) {
      const open =
        /^\/social\/[^/]+\/callback$/.test(p) ||
        ((req.method === "GET" || req.method === "HEAD") && p.startsWith("/social/media/"));
      if (!open && rateLimited(req)) return json({ error: "too many requests, wait a minute" }, 429);
      return handleSocial(req, env, url);
    }
    if ((req.method === "GET" || req.method === "HEAD") && (p.startsWith("/social-media/") || p.startsWith("/demo-page/"))) {
      const r = await serveMarketingMedia(p, req, env);
      if (r) return r;
    }

    if (p.startsWith("/api/admin/")) {
      if (rateLimited(req)) return json({ error: "too many requests, wait a minute" }, 429);
      if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
      if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
      if (p.startsWith("/api/admin/marketing")) {
        try {
          const mr = await handleMarketing(p, req, env, url, (id) => startBookOrThrow(env, id, null));
          if (mr) return mr;
        } catch (e) {
          return json({ error: "could not start the book: " + String(e?.message || e).slice(0, 160) }, 500);
        }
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
      if (!sig.t || Math.abs(Date.now() / 1000 - Number(sig.t)) > 300 || !(await safeEqual(await hmacHex(secret, `${sig.t}.${body}`), sig.v1)))
        return new Response("bad signature", { status: 400 });
      const ev = JSON.parse(body);
      if (ev.type === "checkout.session.completed" && ev.data.object.payment_status === "paid") {
        const id = ev.data.object.metadata?.orderId;
        if (id) await startBook(env, id, ev.data.object.customer_details?.email);
      }
      return new Response("ok");
    }

    if (p === "/api/admin/test-book" && req.method === "POST") {
      if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
      const body = await req.json().catch(() => ({}));
      const v = validateOrder({ ...body, consent: true });
      if (!v.ok) return json({ error: v.error }, 400);
      const id = newId();
      await putJson(env, `orders/${id}/order.json`, { ...v.order, id, amount: 0, test: true });
      await putJson(env, `orders/${id}/status.json`, { status: "awaiting_payment" });
      try {
        await startBookOrThrow(env, id, body.email);
      } catch (e) {
        return json({ error: "could not start the book: " + String(e?.message || e).slice(0, 160), id }, 500);
      }
      return json({ id, page: `/order.html?id=${id}` });
    }

    if (p === "/api/admin/summary" && req.method === "POST") {
      if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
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
      // Fetch status + cost for the 40 newest orders; order.json (cached in orders/_index.json) and bookcheck.json load lazily.
      const recent = [...ids.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40);
      const idxDoc = await getJson(env, "orders/_index.json");
      const idx = idxDoc?.items ? { ...idxDoc.items } : {};
      let idxDirty = false;
      const orders = await Promise.all(
        recent.map(async ([id, at]) => {
          const [st, c] = await Promise.all([
            getJson(env, `orders/${id}/status.json`),
            getJson(env, `orders/${id}/cost.json`),
          ]);
          let o = idx[id];
          if (!o) {
            const raw = await getJson(env, `orders/${id}/order.json`);
            if (raw) {
              o = {
                childName: raw.childName,
                age: raw.age,
                worry: raw.worry,
                market: raw.market,
                currency: raw.currency || null,
                amount: raw.amount || 0,
                test: Boolean(raw.test),
              };
              idx[id] = o;
              idxDirty = true;
            }
          }
          const bc = st?.review || st?.status === "ready" ? await getJson(env, `orders/${id}/bookcheck.json`) : null;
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
      if (idxDirty) {
        const pruned = {};
        for (const [id] of recent) if (idx[id]) pruned[id] = idx[id];
        await putJson(env, "orders/_index.json", { items: pruned }).catch(() => {});
      }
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
      if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
      const items = [];
      const l = await env.BOOKS.list({ prefix: "review/" });
      for (const o of l.objects) {
        const r = await getJson(env, o.key);
        if (r) items.push({ ...r, pdfUrl: r.pdfKey ? `/book/${r.pdfKey}` : null });
      }
      return json({ items });
    }

    if (p === "/api/admin/refund-note" && req.method === "POST") {
      if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
      const { id } = await req.json().catch(() => ({}));
      if (typeof id !== "string" || !ID_RE.test(id)) return json({ error: "bad id" }, 400);
      const st = await getJson(env, `orders/${id}/status.json`);
      if (!st) return json({ error: "order not found" }, 404);
      if (st.status === "ready") return json({ error: "book is already delivered" }, 400);
      await putJson(env, `orders/${id}/status.json`, { status: "failed", error: "Held by quality check. We will contact you to remake or refund." });
      await env.BOOKS.delete(`review/${id}`);
      return json({ ok: true });
    }

    if (p === "/api/admin/release" && req.method === "POST") {
      if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });
      const { id } = await req.json().catch(() => ({}));
      if (typeof id !== "string" || !ID_RE.test(id)) return json({ error: "bad id" }, 400);
      const st = await getJson(env, `orders/${id}/status.json`);
      if (!st?.review || !st.pdfKey) return json({ error: "not in review" }, 400);
      await putJson(env, `orders/${id}/status.json`, { status: "ready", pdfKey: st.pdfKey, title: st.title });
      await env.BOOKS.delete(`review/${id}`);
      // Delivery email: stored by launch() in orders/<id>/email.json (with fallback to status/order email fields).
      let emailed = false;
      const [emDoc, o] = await Promise.all([
        getJson(env, `orders/${id}/email.json`),
        getJson(env, `orders/${id}/order.json`),
      ]);
      const to = emDoc?.email || st.email || o?.email || null;
      if (to && env.RESEND_API_KEY && env.EMAIL_FROM && env.SITE_URL) {
        const link = `${env.SITE_URL}/order.html?id=${encodeURIComponent(id)}`;
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to,
            subject: `Your book is ready: ${st.title || "Brave Buddies"}`,
            html: `<p>Hi!</p><p>${escHtml(o?.childName || "Your child")}'s Brave Buddies book is ready.</p><p><a href="${escHtml(link)}">Open your book</a> to download the PDF.</p><p>Sweet dreams,<br/>Brave Buddies</p>`,
          }),
        }).catch(() => null);
        emailed = Boolean(r?.ok);
      }
      return json({ ok: true, emailed });
    }

    if (p === "/studio" || p.startsWith("/studio/")) {
      if (!env.ASSETS) return new Response("Not found", { status: 404 });
      const assetReq = p === "/studio" || p === "/studio/" ? new Request(new URL("/studio/index.html", url), req) : req;
      const r = await env.ASSETS.fetch(assetReq);
      const h = new Headers(r.headers);
      h.set("Content-Security-Policy", STUDIO_CSP);
      return new Response(r.body, { status: r.status, headers: h });
    }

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
