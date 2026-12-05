// Social publishing. TikTok: own app via Content Posting API (Direct Post, FILE_UPLOAD).
// Instagram: hands a public video URL to the Make scenario webhook (MAKE_IG_WEBHOOK).
// Videos live in R2 under social/media/<name>.mp4 and are served at /social/media/<name>.mp4.
import { getJson, putJson } from "./store.js";

const TT = "https://open.tiktokapis.com";
const TOKEN_KEY = "social/tiktok-token.json";
const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const redirectUri = (url) => `${url.origin}/social/tiktok/callback`;
const isAdmin = (req, env, url) => env.ADMIN_KEY && (req.headers.get("x-admin-key") || url.searchParams.get("key")) === env.ADMIN_KEY;

async function tokenRequest(env, params) {
  const r = await fetch(`${TT}/v2/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, ...params }),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error("tiktok token error: " + JSON.stringify(d));
  const now = Date.now();
  const t = { access_token: d.access_token, refresh_token: d.refresh_token, open_id: d.open_id, scope: d.scope,
    expires_at: now + (d.expires_in - 120) * 1000, refresh_expires_at: now + d.refresh_expires_in * 1000 };
  await putJson(env, TOKEN_KEY, t);
  return t;
}

async function accessToken(env) {
  const t = await getJson(env, TOKEN_KEY);
  if (!t) throw new Error("TikTok not connected: open /social/tiktok/login?key=ADMIN_KEY");
  if (Date.now() < t.expires_at) return t.access_token;
  return (await tokenRequest(env, { grant_type: "refresh_token", refresh_token: t.refresh_token })).access_token;
}

const ttApi = async (env, path, body) => {
  const r = await fetch(`${TT}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(env)}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body || {}),
  });
  return r.json();
};

async function postTikTok(env, { name, caption, privacy }) {
  const obj = await env.BOOKS.get(`social/media/${name}`);
  if (!obj) throw new Error("video not found in R2: social/media/" + name);
  const bytes = await obj.arrayBuffer();
  const size = bytes.byteLength;
  if (size > 64 * 1024 * 1024) throw new Error("video over 64 MB; single-chunk upload only");
  const info = await ttApi(env, "/v2/post/publish/creator_info/query/");
  const allowed = info.data?.privacy_level_options || [];
  // Unaudited apps can only post SELF_ONLY; pick what the account allows.
  const level = allowed.includes(privacy) ? privacy : allowed.includes("PUBLIC_TO_EVERYONE") && !privacy ? "PUBLIC_TO_EVERYONE" : "SELF_ONLY";
  const init = await ttApi(env, "/v2/post/publish/video/init/", {
    post_info: { title: (caption || "").slice(0, 2200), privacy_level: level, is_aigc: true, disable_comment: false },
    source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: size, total_chunk_count: 1 },
  });
  if (!init.data?.upload_url) throw new Error("tiktok init error: " + JSON.stringify(init.error || init));
  const up = await fetch(init.data.upload_url, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(size), "Content-Range": `bytes 0-${size - 1}/${size}` },
    body: bytes,
  });
  if (!up.ok) throw new Error(`tiktok upload failed ${up.status}: ${await up.text()}`);
  return { publish_id: init.data.publish_id, privacy_level: level, creator: info.data?.creator_username };
}

export async function handleSocial(req, env, url) {
  const p = url.pathname;
  try {
    if (p.startsWith("/social/media/") && req.method === "GET") {
      const o = await env.BOOKS.get(`social/media/${p.slice(14)}`);
      if (!o) return new Response("not found", { status: 404 });
      return new Response(o.body, { headers: { "Content-Type": "video/mp4", "Content-Length": String(o.size), "Cache-Control": "public, max-age=3600" } });
    }
    if (p === "/social/tiktok/callback") {
      const st = await getJson(env, "social/tiktok-state.json");
      if (!st || st.state !== url.searchParams.get("state") || Date.now() > st.exp) return new Response("bad state", { status: 400 });
      if (!url.searchParams.get("code")) return new Response("TikTok said: " + (url.searchParams.get("error_description") || "no code"), { status: 400 });
      const t = await tokenRequest(env, { grant_type: "authorization_code", code: url.searchParams.get("code"), redirect_uri: redirectUri(url) });
      return new Response(`TikTok connected (scopes: ${t.scope}). You can close this tab.`);
    }
    if (!isAdmin(req, env, url)) return new Response("forbidden", { status: 403 });
    if (p === "/social/tiktok/login") {
      if (!env.TIKTOK_CLIENT_KEY) return new Response("TIKTOK_CLIENT_KEY secret missing", { status: 500 });
      const state = crypto.randomUUID();
      await putJson(env, "social/tiktok-state.json", { state, exp: Date.now() + 10 * 60 * 1000 });
      const q = new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY, scope: "user.info.basic,video.publish,video.upload",
        response_type: "code", redirect_uri: redirectUri(url), state });
      return Response.redirect(`https://www.tiktok.com/v2/auth/authorize/?${q}`, 302);
    }
    if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
    const body = await req.json().catch(() => ({}));
    if (!/^[\w.-]+\.mp4$/.test(body.name || "")) return json({ error: "name must be a file in social/media/, e.g. v01.mp4" }, 400);
    if (p === "/social/tiktok/post") return json(await postTikTok(env, body));
    if (p === "/social/tiktok/status") return json(await ttApi(env, "/v2/post/publish/status/fetch/", { publish_id: body.publish_id }));
    if (p === "/social/instagram/post") {
      if (!env.MAKE_IG_WEBHOOK) return json({ error: "MAKE_IG_WEBHOOK secret missing" }, 500);
      const r = await fetch(env.MAKE_IG_WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ video_url: `${url.origin}/social/media/${body.name}`, caption: body.caption || "" }) });
      return json({ sent: r.ok, status: r.status, make: await r.text() });
    }
    return new Response("not found", { status: 404 });
  } catch (e) {
    return json({ error: String(e.message || e) }, 500);
  }
}
