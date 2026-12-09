// Marketing bundle: one demo book + its reels and Facebook posts, approved in two stages on /studio.
// Stage 1 approves the book only. Stage 2 approves the reels, posts and the 08:00 / 19:30 Europe/Warsaw slots,
// writing pending items to R2 social/queue.json. Scheduled crons ('0 7 * * *', '30 18 * * *') publish due items
// (IG reels in two ticks: create container, then publish; FB photo posts via /{page_id}/photos), and '30 21 * * *'
// records best-effort IG Reel insights into R2 social/learnings.json.
// Safety: NOTHING posts unless bundle.stage2.approvedAt exists AND env.POSTING_ENABLED === "on" (default off, so deploying is safe).
import { getJson, putJson } from "./store.js";
import {
  createInstagramContainer,
  publishInstagramContainer,
  postFacebookPhoto,
  getInstagramReelInsights,
} from "./social.js";

const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const CURRENT = "social/current.json";
const QUEUE = "social/queue.json";
const LEARNINGS = "social/learnings.json";
const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

function warsawNow(ts = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Warsaw",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(ts)).map((p) => [p.type, p.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}
const today = (ts = Date.now()) => warsawNow(ts).date;

// Fictional child; the book draws her, so no real face is ever used.
export const DEMO_ORDER = {
  childName: "Mila", age: 5, pronoun: "she", worry: "dark", favourites: ["stars", "her cat"],
  dedication: "For Mila, who is braver than she thinks.", skin: "medium", hairColour: "dark brown", hairStyle: "curly",
  glasses: false, market: "EU", consent: true,
};

// Scripts and captions (humanized by hand). Pages are 0-based page pictures from the demo book.
const plan = (site) => ({
  reels: [
    {
      slot: "08:00",
      hook: "mystery",
      pages: [0, 3, 6, 11],
      lines: [
        "Every night Mila asked us to leave the light on.",
        "Then a little fox with a lantern turned up in her story.",
        "The book has her name, her worry, and a girl drawn to look like her.",
        "By the last page the dark felt different.",
      ],
      end: "Make one for your child. Link in bio.",
      caption: "Mila is five and the dark scared her. So we made her a bedtime book where the Brave Buddies help. Every book is written for one child. Link in bio. #bedtimestory #toddlermom #personalisedbook",
    },
    {
      slot: "19:30",
      hook: "parent pain",
      pages: [2, 5, 8, 10],
      lines: [
        "Is bedtime a fight about the dark in your house too?",
        "We wrote Mila a story where the dark is full of friends.",
        "An owl who knows every star. A moth that glows like a night-light.",
        "Your child's name, look and worry. Ready in about 15 minutes.",
      ],
      end: "Brave Buddies. Link in bio.",
      caption: "Bedtime battles about the dark? Your child gets their own picture book, with their name and the worry they have, ready in about 15 minutes. Link in bio. #bedtime #parenting #kidsbooks",
    },
  ],
  posts: [
    {
      slot: "08:00",
      page: 1,
      caption: `Mila is five and scared of the dark, so her book brings in the Brave Buddies: Juniper, a little fox with a brass lantern, Otis the owl who knows every star, and Luna, a moth whose wings glow like a night-light. Each book is written for one child, with their name, how they look and the worry they have. The PDF arrives in about 15 minutes. ${site}`,
    },
    {
      slot: "19:30",
      page: 7,
      caption: `One page from Mila's book. Is there something that keeps your child up at night? The dark, bad dreams, a new baby on the way, starting school? Tell us, and we'll write a picture book where they are the brave one. 39 zł in Poland, 9.99 EUR in the EU. ${site}`,
    },
  ],
});

async function readQueue(env) {
  const q = await getJson(env, QUEUE);
  if (!q) return { items: [] };
  if (Array.isArray(q)) return { items: q };
  return { ...q, items: Array.isArray(q.items) ? q.items : [] };
}

async function listDemoPages(env, id) {
  if (typeof env.BOOKS.list === "function") {
    const l = await env.BOOKS.list({ prefix: `orders/${id}/p` });
    const nums = [];
    for (const o of l.objects || []) {
      const m = o.key.match(/^orders\/[^/]+\/p(\d+)\.img$/);
      if (m) {
        const n = Number(m[1]);
        if (n >= 0 && n < 12) nums.push(n);
      }
    }
    nums.sort((a, b) => a - b);
    return nums.map((n) => `/demo-page/${id}/${n}`);
  }
  const pages = [];
  for (let i = 0; i < 12; i++) {
    if (await env.BOOKS.head(`orders/${id}/p${i}.img`)) pages.push(`/demo-page/${id}/${i}`);
  }
  return pages;
}

async function bookState(env, id, bundle) {
  if (!id) return null;
  const [stRaw, c] = await Promise.all([
    getJson(env, `orders/${id}/status.json`),
    getJson(env, `orders/${id}/cost.json`),
  ]);
  const st = stRaw || {};
  const done = Boolean(st.pdfKey) && (st.status === "ready" || Boolean(st.review));
  let pages;
  if (done && bundle && bundle.bookId === id && Array.isArray(bundle.cachedPages) && bundle.cachedPages.length > 0) {
    pages = bundle.cachedPages;
  } else {
    pages = await listDemoPages(env, id);
    if (done && bundle && bundle.bookId === id && pages.length > 0) {
      bundle.cachedPages = pages;
      await putJson(env, CURRENT, bundle);
    }
  }
  return {
    id, status: st.status, step: st.step, review: Boolean(st.review), title: st.title || null, error: st.error || null,
    pdfUrl: st.pdfKey ? `/book/${st.pdfKey}` : null, pages, costUsd: c?.usd ?? null,
    done,
  };
}

function buildQueueItems(b, existingItems = []) {
  const prevById = new Map(existingItems.map((x) => [x.id, x]));
  const keepIfSent = (item) => {
    const prev = prevById.get(item.id);
    return prev && prev.status === "sent" ? prev : item;
  };
  const prefix = `${b.date}-${b.bookId.slice(0, 8)}`;
  const reels = (b.reels || []).map((r, i) => keepIfSent({
    id: `${prefix}-reel-${i + 1}`,
    slot: r.slot,
    date: b.date,
    bookId: b.bookId,
    hook: r.hook || null,
    type: "reel",
    name: String(r.video || "").split("/").pop(),
    caption: r.caption,
    status: "pending",
    result: null,
  }));
  const photos = (b.posts || []).map((p, i) => keepIfSent({
    id: `${prefix}-photo-${i + 1}`,
    slot: p.slot,
    date: b.date,
    bookId: b.bookId,
    orderId: b.bookId,
    type: "photo",
    page: p.page,
    caption: p.caption,
    status: "pending",
    result: null,
  }));
  return [...reels, ...photos];
}

// Admin routes (the caller has checked x-admin-key). start(id) launches the book workflow.
export async function handleMarketing(p, req, env, url, start) {
  if (p === "/api/admin/marketing") {
    const b = await getJson(env, CURRENT);
    return json({ bundle: b, book: await bookState(env, b?.bookId, b), today: today() });
  }

  if (p === "/api/admin/marketing/demo") {
    const body = await req.json().catch(() => ({}));
    const cur = await getJson(env, CURRENT);
    if (cur && cur.date === today() && !body.force) return json({ error: "Today's demo book already exists." }, 400);
    const id = crypto.randomUUID().replace(/-/g, "");
    const { consent, skin, hairColour, hairStyle, glasses, ...rest } = DEMO_ORDER;
    await putJson(env, `orders/${id}/order.json`, { ...rest, appearance: { skin, hairColour, hairStyle, glasses }, id, amount: 0, test: true, demo: true });
    await putJson(env, `orders/${id}/status.json`, { status: "awaiting_payment" });
    await start(id);
    const site = env.SITE_URL || url.origin;
    const bundle = { date: today(), bookId: id, createdAt: new Date().toISOString(), ...plan(site), stage1: null, stage2: null };
    await putJson(env, CURRENT, bundle);
    return json({ ok: true, bundle });
  }

  if (p === "/api/admin/marketing/approve") {
    const body = await req.json().catch(() => ({}));
    const b = await getJson(env, CURRENT);
    if (!b) return json({ error: "No bundle yet." }, 400);
    const book = await bookState(env, b.bookId, b);
    if (body.stage === 1) {
      if (!book?.done) return json({ error: "The book is not finished yet." }, 400);
      b.stage1 = { approvedAt: new Date().toISOString() };
    } else if (body.stage === 2) {
      if (!b.stage1) return json({ error: "Approve the book first." }, 400);
      if (b.reels.some((r) => !r.video)) return json({ error: "The reels are not rendered yet." }, 400);
      const approvedAt = new Date().toISOString();
      const prevQueue = await readQueue(env);
      const items = buildQueueItems(b, prevQueue.items);
      await putJson(env, QUEUE, { date: b.date, bookId: b.bookId, items });
      b.stage2 = {
        approvedAt,
        posting: env.POSTING_ENABLED === "on"
          ? "queued for 08:00 and 19:30 Europe/Warsaw"
          : "queued, but POSTING_ENABLED is off: nothing will be posted",
      };
    } else return json({ error: "stage must be 1 or 2" }, 400);
    await putJson(env, CURRENT, b);
    return json({ ok: true, bundle: b });
  }

  // Laptop renderer uploads finished reels here: POST /api/admin/marketing/upload?reel=0 (body = mp4 bytes)
  if (p === "/api/admin/marketing/upload") {
    const b = await getJson(env, CURRENT);
    const i = Number(url.searchParams.get("reel"));
    if (!b || !b.reels[i]) return json({ error: "unknown reel" }, 400);
    const ct = req.headers.get("content-type") || "";
    if (!/^video\/mp4\b/i.test(ct)) return json({ error: "content-type must be video/mp4" }, 415);
    const clHeader = req.headers.get("content-length");
    if (clHeader !== null && Number(clHeader) > MAX_UPLOAD_BYTES) {
      return json({ error: "video exceeds 60 MB limit" }, 413);
    }
    if (!req.body) return json({ error: "empty video upload" }, 400);
    const chunks = [];
    let total = 0;
    for await (const chunk of req.body) {
      total += chunk.byteLength;
      if (total > MAX_UPLOAD_BYTES) return json({ error: "video exceeds 60 MB limit" }, 413);
      chunks.push(chunk);
    }
    if (!total) return json({ error: "empty video upload" }, 400);
    const buf = new Uint8Array(total);
    let offset = 0;
    for (const ch of chunks) {
      buf.set(ch, offset);
      offset += ch.byteLength;
    }
    const name = `${b.date}-${b.bookId.slice(0, 8)}-reel${i + 1}.mp4`;
    await env.BOOKS.put(`social/media/${name}`, buf, { httpMetadata: { contentType: "video/mp4" } });
    b.reels[i].video = `/social-media/${name}`;
    b.stage2 = null; // a new render needs a fresh approval
    await putJson(env, CURRENT, b);
    return json({ ok: true, video: b.reels[i].video });
  }
  return null;
}

// RFC 9110 single byte-range parser: returns null when no bytes= Range header is present,
// { ok: false } when unsatisfiable (416), or { ok: true, start, end, length }.
export function parseRange(rangeHeader, size) {
  if (!rangeHeader || !/^bytes=/i.test(rangeHeader.trim())) return null;
  const m = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if (!m || (m[1] === "" && m[2] === "") || size <= 0) return { ok: false };
  let start, end;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return { ok: false };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    if (!Number.isFinite(start) || start >= size) return { ok: false };
    if (m[2] === "") {
      end = size - 1;
    } else {
      const rawEnd = Number(m[2]);
      if (!Number.isFinite(rawEnd) || rawEnd < start) return { ok: false };
      end = Math.min(rawEnd, size - 1);
    }
  }
  return { ok: true, start, end, length: end - start + 1 };
}

// Public GET/HEAD: rendered reels (/social-media/* and /social/media/*) and demo book pages (/demo-page/*).
export async function serveMarketingMedia(p, req, env) {
  const m = p.match(/^\/social-media\/([A-Za-z0-9-]{8,80}\.mp4)$/)
    || p.match(/^\/social\/media\/([A-Za-z0-9_][A-Za-z0-9_.-]{0,120}\.mp4)$/);
  if (m && !m[1].includes("..")) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const key = `social/media/${m[1]}`;
    const isHead = req.method === "HEAD";
    const rh = req.headers.get("range");
    const baseHeaders = { "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600" };

    if (!rh && !isHead) {
      const o = await env.BOOKS.get(key);
      if (!o) return new Response("Not found", { status: 404 });
      return new Response(o.body, {
        headers: {
          ...baseHeaders,
          "Content-Type": o.httpMetadata?.contentType || "video/mp4",
          "Content-Length": String(o.size),
        },
      });
    }

    const meta = typeof env.BOOKS.head === "function" ? await env.BOOKS.head(key) : await env.BOOKS.get(key);
    if (!meta) return new Response(isHead ? null : "Not found", { status: 404 });
    const size = meta.size;
    const contentType = meta.httpMetadata?.contentType || "video/mp4";
    const parsed = parseRange(rh, size);

    if (!parsed) {
      const h = { ...baseHeaders, "Content-Type": contentType, "Content-Length": String(size) };
      if (isHead) return new Response(null, { headers: h });
      const o = await env.BOOKS.get(key);
      if (!o) return new Response("Not found", { status: 404 });
      return new Response(o.body, { headers: h });
    }

    if (!parsed.ok) {
      return new Response(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${size}` },
      });
    }

    const { start, end, length } = parsed;
    const h = {
      ...baseHeaders,
      "Content-Type": contentType,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(length),
    };
    if (isHead) return new Response(null, { status: 206, headers: h });

    const o = await env.BOOKS.get(key, { range: { offset: start, length } });
    if (!o) return new Response("Not found", { status: 404 });
    const body = o.body instanceof Uint8Array && o.body.byteLength === size && length < size
      ? o.body.subarray(start, end + 1)
      : o.body;
    return new Response(body, { status: 206, headers: h });
  }

  const d = p.match(/^\/demo-page\/([a-f0-9]{32})\/(\d{1,2})$/);
  if (d) {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const isHead = req.method === "HEAD";
    const o = await getJson(env, `orders/${d[1]}/order.json`);
    if (!o?.demo) return new Response(isHead ? null : "Not found", { status: 404 });
    const key = `orders/${d[1]}/p${d[2]}.img`;
    if (isHead && typeof env.BOOKS.head === "function") {
      const head = await env.BOOKS.head(key);
      if (!head) return new Response(null, { status: 404 });
      if (head.httpMetadata?.contentType) {
        return new Response(null, {
          headers: {
            "Content-Type": head.httpMetadata.contentType,
            "Content-Length": String(head.size),
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }
    const img = await env.BOOKS.get(key);
    if (!img) return new Response(isHead ? null : "Not found", { status: 404 });
    const storedType = img.httpMetadata?.contentType;
    if (storedType) {
      const h = { "Content-Type": storedType, "Cache-Control": "public, max-age=3600" };
      if (img.size != null) h["Content-Length"] = String(img.size);
      return new Response(isHead ? null : img.body, { headers: h });
    }
    const bytes = new Uint8Array(await img.arrayBuffer());
    const type = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0x52 ? "image/webp" : "image/jpeg";
    return new Response(isHead ? null : bytes, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=3600",
      },
    });
  }
  return null;
}

// Cron handler:
// - '0 7 * * *' and '30 18 * * *': post due pending queue items for today in Europe/Warsaw local time,
//   ONLY when bundle.stage2.approvedAt exists AND env.POSTING_ENABLED === 'on'.
// - '30 21 * * *': best-effort IG Reel insights into R2 social/learnings.json (errors recorded, never thrown).
// - Any other cron: no-op.
export async function handleScheduled(event, env) {
  const cron = event?.cron || "";
  const now = event?.scheduledTime ? new Date(event.scheduledTime).getTime() : Date.now();

  if (cron === "0 7 * * *" || cron === "30 18 * * *") {
    if (env.POSTING_ENABLED !== "on") return;
    const b = await getJson(env, CURRENT);
    if (!b?.stage2?.approvedAt) return;
    const { date: localDate, time: localTime } = warsawNow(now);
    const q = await readQueue(env);
    if (!q.items.length) return;
    const siteUrl = env.SITE_URL || "https://brave-buddies.anveshkotturi.workers.dev";
    let changed = false;

    for (const item of q.items) {
      if (item.status !== "pending") continue; // never retry a sent or failed item
      if (item.date !== localDate) continue;
      if (item.bookId && item.bookId !== b.bookId) continue;
      if (!item.slot || localTime < item.slot) continue;

      try {
        if (item.type === "reel") {
          if (!item.container) {
            const c = await createInstagramContainer(env, siteUrl, { name: item.name, caption: item.caption });
            item.container = c.container;
            item.createdAt = new Date(now).toISOString();
            item.result = { container: c.container, createdAt: item.createdAt };
            changed = true;
          } else {
            const r = await publishInstagramContainer(env, item.container);
            if (r.published) {
              item.status = "sent";
              item.sentAt = new Date(now).toISOString();
              item.result = r;
            } else if (item.createdAt && now - Date.parse(item.createdAt) > 23 * 3600 * 1000) {
              item.status = "failed";
              item.error = "instagram container timed out before FINISHED";
              item.result = { ...r, error: item.error };
            } else {
              item.result = r;
            }
            changed = true;
          }
        } else if (item.type === "photo") {
          const r = await postFacebookPhoto(env, siteUrl, {
            page: item.page,
            orderId: item.orderId || b.bookId,
            caption: item.caption,
          });
          item.status = "sent";
          item.sentAt = new Date(now).toISOString();
          item.result = r;
          changed = true;
        } else {
          throw new Error("unknown queue item type: " + item.type);
        }
      } catch (e) {
        const err = String(e?.message || e);
        item.status = "failed";
        item.error = err;
        item.result = { error: err };
        changed = true;
      }
    }

    if (changed) {
      await putJson(env, QUEUE, { date: q.date || b.date, bookId: q.bookId || b.bookId, items: q.items });
    }
    return;
  }

  if (cron === "30 21 * * *") {
    const fetchedAt = new Date(now).toISOString();
    try {
      const q = await readQueue(env);
      const prev = (await getJson(env, LEARNINGS)) || { reels: [] };
      const byId = new Map((Array.isArray(prev.reels) ? prev.reels : []).map((r) => [r.id, r]));
      const sentReels = q.items.filter((x) => x.type === "reel" && x.status === "sent");

      for (const item of sentReels) {
        const mediaId = item.result?.media_id || item.result?.id || null;
        if (!mediaId) {
          byId.set(item.id, {
            id: item.id,
            date: item.date,
            slot: item.slot,
            hook: item.hook || null,
            name: item.name,
            error: "missing media_id on sent reel",
            fetchedAt,
          });
          continue;
        }
        try {
          const metrics = await getInstagramReelInsights(env, mediaId);
          byId.set(item.id, {
            id: item.id,
            mediaId,
            date: item.date,
            slot: item.slot,
            hook: item.hook || null,
            name: item.name,
            metrics,
            error: null,
            fetchedAt,
          });
        } catch (err) {
          const prevEntry = byId.get(item.id);
          byId.set(item.id, {
            ...(prevEntry?.metrics ? { metrics: prevEntry.metrics } : {}),
            id: item.id,
            mediaId,
            date: item.date,
            slot: item.slot,
            hook: item.hook || null,
            name: item.name,
            error: String(err?.message || err),
            fetchedAt,
          });
        }
      }

      await putJson(env, LEARNINGS, {
        reels: [...byId.values()].slice(-100),
        lastRunAt: fetchedAt,
        lastError: null,
      });
    } catch (e) {
      try {
        const prev = (await getJson(env, LEARNINGS).catch(() => null)) || { reels: [] };
        await putJson(env, LEARNINGS, {
          ...prev,
          lastRunAt: fetchedAt,
          lastError: String(e?.message || e),
        });
      } catch {}
    }
  }
}
