// Marketing bundle: one demo book + its reels and Facebook posts, approved in two stages on /studio.
// Stage 1 approves the book only. Stage 2 approves the reels, posts and the 08:00 / 19:30 CET slots.
// Nothing here posts or lists anything: approvals are recorded for the posting step that comes later.
import { getJson, putJson } from "./store.js";

const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const CURRENT = "social/current.json";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());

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

async function bookState(env, id) {
  if (!id) return null;
  const st = (await getJson(env, `orders/${id}/status.json`)) || {};
  const pages = [];
  for (let i = 0; i < 12; i++) if (await env.BOOKS.head(`orders/${id}/p${i}.img`)) pages.push(`/demo-page/${id}/${i}`);
  const c = await getJson(env, `orders/${id}/cost.json`);
  return {
    id, status: st.status, step: st.step, review: Boolean(st.review), title: st.title || null, error: st.error || null,
    pdfUrl: st.pdfKey ? `/book/${st.pdfKey}` : null, pages, costUsd: c?.usd ?? null,
    done: Boolean(st.pdfKey) && (st.status === "ready" || st.review),
  };
}

// Admin routes (the caller has checked x-admin-key). start(id) launches the book workflow.
export async function handleMarketing(p, req, env, url, start) {
  if (p === "/api/admin/marketing") {
    const b = await getJson(env, CURRENT);
    return json({ bundle: b, book: await bookState(env, b?.bookId), today: today() });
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
    const book = await bookState(env, b.bookId);
    if (body.stage === 1) {
      if (!book?.done) return json({ error: "The book is not finished yet." }, 400);
      b.stage1 = { approvedAt: new Date().toISOString() };
    } else if (body.stage === 2) {
      if (!b.stage1) return json({ error: "Approve the book first." }, 400);
      if (b.reels.some((r) => !r.video)) return json({ error: "The reels are not rendered yet." }, 400);
      b.stage2 = { approvedAt: new Date().toISOString(), posting: "not switched on yet: nothing has been posted" };
    } else return json({ error: "stage must be 1 or 2" }, 400);
    await putJson(env, CURRENT, b);
    return json({ ok: true, bundle: b });
  }

  // Laptop renderer uploads finished reels here: POST /api/admin/marketing/upload?reel=0 (body = mp4 bytes)
  if (p === "/api/admin/marketing/upload") {
    const b = await getJson(env, CURRENT);
    const i = Number(url.searchParams.get("reel"));
    if (!b || !b.reels[i]) return json({ error: "unknown reel" }, 400);
    const name = `${b.date}-${b.bookId.slice(0, 8)}-reel${i + 1}.mp4`;
    await env.BOOKS.put(`social/media/${name}`, req.body, { httpMetadata: { contentType: "video/mp4" } });
    b.reels[i].video = `/social-media/${name}`;
    b.stage2 = null; // a new render needs a fresh approval
    await putJson(env, CURRENT, b);
    return json({ ok: true, video: b.reels[i].video });
  }
  return null;
}

// Public GETs: rendered reels, and page pictures of demo books only (fictional child, made for marketing).
export async function serveMarketingMedia(p, req, env) {
  const m = p.match(/^\/social-media\/([A-Za-z0-9-]{8,80}\.mp4)$/);
  if (m) {
    const key = `social/media/${m[1]}`;
    const rh = req.headers.get("range");
    const r = rh && rh.match(/bytes=(\d+)-(\d*)/);
    const o = r ? await env.BOOKS.get(key, { range: r[2] ? { offset: +r[1], length: +r[2] - +r[1] + 1 } : { offset: +r[1] } }) : await env.BOOKS.get(key);
    if (!o) return new Response("Not found", { status: 404 });
    const h = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600" };
    if (r) {
      const start = +r[1], end = o.range?.length ? start + o.range.length - 1 : o.size - 1;
      h["Content-Range"] = `bytes ${start}-${end}/${o.size}`;
      h["Content-Length"] = String(end - start + 1);
      return new Response(o.body, { status: 206, headers: h });
    }
    h["Content-Length"] = String(o.size);
    return new Response(o.body, { headers: h });
  }
  const d = p.match(/^\/demo-page\/([a-f0-9]{32})\/(\d{1,2})$/);
  if (d) {
    const o = await getJson(env, `orders/${d[1]}/order.json`);
    if (!o?.demo) return new Response("Not found", { status: 404 });
    const img = await env.BOOKS.get(`orders/${d[1]}/p${d[2]}.img`);
    if (!img) return new Response("Not found", { status: 404 });
    const bytes = new Uint8Array(await img.arrayBuffer());
    const type = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0x52 ? "image/webp" : "image/jpeg";
    return new Response(bytes, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600" } });
  }
  return null;
}
