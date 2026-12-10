// Social publishing. TikTok: own app via Content Posting API (Direct Post, FILE_UPLOAD).
// Instagram: official Instagram API, Unified login (Facebook Login for Business; IG account must be linked to a Page).
//   Secrets IG_APP_ID (Meta app ID), IG_APP_SECRET (Meta app secret), optional IG_CONFIG_ID.
//   Connect once via POST /social/instagram/login-link (x-admin-key header), then open the returned one-time URL.
//   Long-lived token (~60 days) in R2 social/instagram-token.json, refreshed by the daily cron.
// Videos live in R2 under social/media/<name>.mp4 and are served at /social/media/<name>.mp4 and /social-media/<name>.mp4.
import { getJson, putJson } from "./store.js";
import { safeEqual } from "./admin.js";
import { serveMarketingMedia } from "./marketing.js";

const TT = "https://open.tiktokapis.com";
const TOKEN_KEY = "social/tiktok-token.json";
const IG_NONCE_KEY = "social/instagram-nonce.json";
const IG_SCOPES = "instagram_basic,instagram_content_publish,instagram_manage_insights,read_insights,pages_show_list,pages_read_engagement,pages_manage_posts,business_management";
const json = (d, s = 200) => Response.json(d, { status: s, headers: { "Cache-Control": "no-store" } });
const redirectUri = (url) => `${url.origin}/social/tiktok/callback`;
const originOf = (url) => (typeof url === "string" ? new URL(url).origin : url.origin);
const isAdmin = async (req, env) => {
  const k = req.headers.get("x-admin-key");
  return Boolean(env.ADMIN_KEY && k) && (await safeEqual(k, env.ADMIN_KEY));
};

async function tokenRequest(env, params) {
  const r = await fetch(`${TT}/v2/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, ...params }),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error("tiktok token error: " + JSON.stringify(d));
  const now = Date.now();
  const t = {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    open_id: d.open_id,
    scope: d.scope,
    expires_at: now + (d.expires_in - 120) * 1000,
    refresh_expires_at: now + d.refresh_expires_in * 1000,
  };
  await putJson(env, TOKEN_KEY, t);
  return t;
}

async function accessToken(env) {
  const t = await getJson(env, TOKEN_KEY);
  if (!t) throw new Error("TikTok not connected: request /social/tiktok/login with x-admin-key");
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

// Instagram via "API setup with Unified login" (Facebook Login for Business). Newer Meta apps
// no longer offer the Instagram-Login setup. IG_APP_ID = the Meta app ID, IG_APP_SECRET = the
// Meta app secret (App settings > Basic). Optional IG_CONFIG_ID = Login for Business configuration id.
const IG = "https://graph.facebook.com";
const IG_V = "v23.0";
const IG_TOKEN = "social/instagram-token.json";
const igRedirect = (url) => `${originOf(url)}/social/instagram/callback`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function igGet(path, params) {
  const r = await fetch(`${IG}/${IG_V}/${path}?${new URLSearchParams(params)}`);
  const d = await r.json();
  if (d.error) throw new Error("instagram: " + (d.error.message || JSON.stringify(d.error)));
  return d;
}
async function igPost(path, params) {
  const r = await fetch(`${IG}/${IG_V}/${path}`, { method: "POST", body: new URLSearchParams(params) });
  const d = await r.json();
  if (d.error) throw new Error("instagram: " + (d.error.message || JSON.stringify(d.error)));
  return d;
}

// Exchange for a long-lived user token (~60 days; system-user configs never expire), then find the
// Instagram business account linked to one of the user's Facebook Pages.
async function igSaveLong(env, shortToken, prev) {
  const l = await igGet("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: env.IG_APP_ID,
    client_secret: env.IG_APP_SECRET,
    fb_exchange_token: shortToken,
  });
  let expires_at;
  if (Number(l.expires_in) > 0) {
    expires_at = Date.now() + Number(l.expires_in) * 1000;
  } else {
    const dbg = await igGet("debug_token", {
      input_token: l.access_token,
      access_token: `${env.IG_APP_ID}|${env.IG_APP_SECRET}`,
    });
    if (dbg.data?.is_valid === false) throw new Error("instagram: exchanged token is invalid");
    const expSec = dbg.data?.expires_at;
    expires_at = expSec === 0 ? null : Number(expSec) > 0 ? Number(expSec) * 1000 : Date.now() + 60 * 864e5;
  }
  // Page tokens from a long-lived user token do not expire; refetched on every refresh anyway.
  const pages = await igGet("me/accounts", {
    fields: "id,name,access_token,instagram_business_account{id,username}",
    access_token: l.access_token,
  });
  const list = (pages.data || []).filter((x) => x.instagram_business_account);
  const p = list.find((x) => prev && x.instagram_business_account.id === prev.user_id)
    || list.find((x) => /brave\s*buddies/i.test(x.name)) || list[0];
  if (!p) throw new Error("no Instagram business account linked to your Facebook Pages");
  const t = {
    access_token: l.access_token,
    user_id: p.instagram_business_account.id,
    username: p.instagram_business_account.username,
    page: p.name,
    page_id: p.id,
    page_token: p.access_token,
    expires_at,
  };
  await putJson(env, IG_TOKEN, t);
  return t;
}

// Resolve token for IG Graph calls: do not refuse to post when only the user token expired if page_token exists.
async function igAuth(env) {
  const t = await getJson(env, IG_TOKEN);
  if (!t) return null;
  const userExpired = Boolean(t.expires_at && Date.now() > t.expires_at);
  if (userExpired && !t.page_token) {
    throw new Error("Instagram token expired: POST /social/instagram/login-link with x-admin-key");
  }
  return { ...t, token: userExpired ? t.page_token : t.access_token };
}

// Called by the daily cron: refresh when under 20 days are left (token must be at least 24 h old).
export async function refreshInstagram(env) {
  const t = await getJson(env, IG_TOKEN);
  if (!t || !t.expires_at || t.expires_at - Date.now() > 20 * 864e5) return;
  try {
    await igSaveLong(env, t.access_token, t);
  } catch (e) {
    const err = String(e?.message || e);
    await putJson(env, IG_TOKEN, { ...t, last_refresh_error: err, last_refresh_error_at: new Date().toISOString() });
    throw e;
  }
}

export async function createInstagramContainer(env, url, { name, caption }) {
  const t = await igAuth(env);
  if (!t) throw new Error("Instagram not connected: POST /social/instagram/login-link with x-admin-key");
  if (!(await env.BOOKS.head(`social/media/${name}`))) throw new Error("video not found in R2: social/media/" + name);
  const c = await igPost(`${t.user_id}/media`, {
    media_type: "REELS",
    video_url: `${originOf(url)}/social/media/${name}`,
    caption: (caption || "").slice(0, 2200),
    share_to_feed: "true",
    access_token: t.token,
  });
  return { container: c.id, account: t.username };
}

export async function publishInstagramContainer(env, container) {
  const id = typeof container === "object" && container ? container.container : container;
  if (!id) throw new Error("container id is required");
  const t = await igAuth(env);
  if (!t) throw new Error("Instagram not connected: POST /social/instagram/login-link with x-admin-key");
  const s = await igGet(id, { fields: "status_code,status", access_token: t.token });
  if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
    throw new Error("instagram processing failed: " + (s.status || s.status_code));
  }
  if (s.status_code !== "FINISHED") {
    return { published: false, container: id, status_code: s.status_code || "IN_PROGRESS", status: s.status || null };
  }
  const p = await igPost(`${t.user_id}/media_publish`, { creation_id: id, access_token: t.token });
  return { published: true, id: p.id, media_id: p.id, container: id, account: t.username };
}

async function postInstagram(env, url, { name, caption }) {
  const { container } = await createInstagramContainer(env, url, { name, caption });
  const pollMs = env.IG_POLL_MS != null ? Number(env.IG_POLL_MS) : 6000;
  for (let i = 0; i < 8; i++) {
    if (pollMs > 0) await sleep(pollMs);
    const r = await publishInstagramContainer(env, container);
    if (r.published) return r;
  }
  return { published: false, container, note: "still processing; call /social/instagram/publish with this container" };
}

// Facebook Page Reel (same video, same caption): start upload, Facebook fetches the file by URL, then publish.
export async function postFacebook(env, url, { name, caption }) {
  const t = await getJson(env, IG_TOKEN);
  if (!t?.page_token) throw new Error("Facebook Page not connected: POST /social/instagram/login-link with x-admin-key again");
  if (!(await env.BOOKS.head(`social/media/${name}`))) throw new Error("video not found in R2: social/media/" + name);
  const s = await igPost(`${t.page_id}/video_reels`, { upload_phase: "start", access_token: t.page_token });
  const up = await fetch(`https://rupload.facebook.com/video-upload/${IG_V}/${s.video_id}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${t.page_token}`, file_url: `${originOf(url)}/social/media/${name}` },
  });
  const u = await up.json().catch(() => ({}));
  if (!u.success) throw new Error("facebook upload failed: " + JSON.stringify(u));
  const f = await igPost(`${t.page_id}/video_reels`, {
    upload_phase: "finish",
    video_id: s.video_id,
    video_state: "PUBLISHED",
    description: (caption || "").slice(0, 2200),
    access_token: t.page_token,
  });
  return { published: !!f.success, video_id: s.video_id, page: t.page };
}

// Facebook Page photo post from a demo book page (/demo-page/<orderId>/<page>).
export async function postFacebookPhoto(env, url, { page, orderId, caption }) {
  const t = await getJson(env, IG_TOKEN);
  if (!t?.page_token || !t?.page_id) {
    throw new Error("Facebook Page not connected: POST /social/instagram/login-link with x-admin-key again");
  }
  if (!/^[a-f0-9]{32}$/.test(String(orderId || ""))) throw new Error("invalid demo orderId");
  const pageNum = Number(page);
  if (!Number.isInteger(pageNum) || pageNum < 0 || pageNum >= 12) throw new Error("invalid demo page number");
  const ord = await getJson(env, `orders/${orderId}/order.json`);
  if (!ord?.demo) throw new Error("not a demo book order: " + orderId);
  if (!(await env.BOOKS.head(`orders/${orderId}/p${pageNum}.img`))) {
    throw new Error(`demo page not found in R2: orders/${orderId}/p${pageNum}.img`);
  }
  const res = await igPost(`${t.page_id}/photos`, {
    url: `${originOf(url)}/demo-page/${orderId}/${pageNum}`,
    caption: (caption || "").slice(0, 2200),
    published: "true",
    access_token: t.page_token,
  });
  return { published: true, photo_id: res.id, post_id: res.post_id || res.id, page: t.page };
}

// Simple IG insights for a published Reel media id.
export async function getInstagramReelInsights(env, mediaId) {
  const t = await igAuth(env);
  if (!t) throw new Error("Instagram not connected");
  const res = await igGet(`${mediaId}/insights`, {
    metric: "views,reach,likes,comments,shares,saved",
    access_token: t.token,
  });
  const metrics = {};
  for (const m of res.data || []) {
    metrics[m.name] = m.values?.[0]?.value ?? m.total_value?.value ?? null;
  }
  return metrics;
}

export async function handleSocial(req, env, url) {
  const p = url.pathname;
  try {
    if (p.startsWith("/social/media/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405 });
      return (await serveMarketingMedia(p, req, env)) || new Response(req.method === "HEAD" ? null : "Not found", { status: 404 });
    }
    if (p === "/social/tiktok/callback") {
      const st = await getJson(env, "social/tiktok-state.json");
      const given = url.searchParams.get("state") || "";
      if (!st || Date.now() > st.exp) {
        if (st) await env.BOOKS.delete("social/tiktok-state.json");
        return new Response("bad state", { status: 400 });
      }
      if (!given || !(await safeEqual(st.state, given))) return new Response("bad state", { status: 400 });
      await env.BOOKS.delete("social/tiktok-state.json");
      if (!url.searchParams.get("code")) {
        return new Response("TikTok said: " + (url.searchParams.get("error_description") || "no code"), { status: 400 });
      }
      const t = await tokenRequest(env, { grant_type: "authorization_code", code: url.searchParams.get("code"), redirect_uri: redirectUri(url) });
      return new Response(`TikTok connected (scopes: ${t.scope}). You can close this tab.`);
    }
    if (p === "/social/instagram/callback") {
      const st = await getJson(env, "social/instagram-state.json");
      const given = url.searchParams.get("state") || "";
      if (!st || Date.now() > st.exp) {
        if (st) await env.BOOKS.delete("social/instagram-state.json");
        return new Response("bad state", { status: 400 });
      }
      if (!given || !(await safeEqual(st.state, given))) return new Response("bad state", { status: 400 });
      await env.BOOKS.delete("social/instagram-state.json");
      const code = (url.searchParams.get("code") || "").replace(/#_$/, "");
      if (!code) return new Response("Instagram said: " + (url.searchParams.get("error_description") || "no code"), { status: 400 });
      const s = await igGet("oauth/access_token", {
        client_id: env.IG_APP_ID,
        client_secret: env.IG_APP_SECRET,
        redirect_uri: igRedirect(url),
        code,
      });
      const t = await igSaveLong(env, s.access_token);
      return new Response(`Instagram connected as @${t.username} (Page: ${t.page}). You can close this tab.`);
    }
    if (p === "/social/instagram/login") {
      if (req.method !== "GET") return new Response("method not allowed", { status: 405 });
      const n = url.searchParams.get("n");
      let ok = false;
      if (n) {
        const saved = await getJson(env, IG_NONCE_KEY);
        if (!saved || Date.now() > saved.exp) {
          if (saved) await env.BOOKS.delete(IG_NONCE_KEY);
        } else if (await safeEqual(saved.nonce, n)) {
          await env.BOOKS.delete(IG_NONCE_KEY);
          ok = true;
        }
      } else {
        ok = await isAdmin(req, env);
      }
      if (!ok) return new Response("forbidden", { status: 403 });
      if (!env.IG_APP_ID || !env.IG_APP_SECRET) return new Response("IG_APP_ID / IG_APP_SECRET secrets missing", { status: 500 });
      const state = crypto.randomUUID();
      await putJson(env, "social/instagram-state.json", { state, exp: Date.now() + 10 * 60 * 1000 });
      const q = new URLSearchParams({
        client_id: env.IG_APP_ID,
        redirect_uri: igRedirect(url),
        response_type: "code",
        state,
        ...(env.IG_CONFIG_ID ? { config_id: env.IG_CONFIG_ID } : { scope: IG_SCOPES }),
      });
      return Response.redirect(`https://www.facebook.com/${IG_V}/dialog/oauth?${q}`, 302);
    }

    if (!(await isAdmin(req, env))) return new Response("forbidden", { status: 403 });

    if (p === "/social/instagram/login-link") {
      if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
      const nonce = crypto.randomUUID();
      await putJson(env, IG_NONCE_KEY, { nonce, exp: Date.now() + 60 * 1000 });
      return json({ url: `/social/instagram/login?n=${nonce}` });
    }
    if (p === "/social/instagram/status") {
      const t = await getJson(env, IG_TOKEN);
      return json(t ? {
        connected: true,
        account: t.username,
        facebook_page: t.page_token ? t.page : null,
        expires: t.expires_at ? new Date(t.expires_at).toISOString() : null,
        user_token_expired: Boolean(t.expires_at && Date.now() > t.expires_at),
        last_refresh_error: t.last_refresh_error || null,
        ...(t.last_refresh_error_at ? { last_refresh_error_at: t.last_refresh_error_at } : {}),
      } : { connected: false });
    }
    if (p === "/social/tiktok/login") {
      if (!env.TIKTOK_CLIENT_KEY) return new Response("TIKTOK_CLIENT_KEY secret missing", { status: 500 });
      const state = crypto.randomUUID();
      await putJson(env, "social/tiktok-state.json", { state, exp: Date.now() + 10 * 60 * 1000 });
      const q = new URLSearchParams({
        client_key: env.TIKTOK_CLIENT_KEY,
        scope: "user.info.basic,video.publish,video.upload",
        response_type: "code",
        redirect_uri: redirectUri(url),
        state,
      });
      return Response.redirect(`https://www.tiktok.com/v2/auth/authorize/?${q}`, 302);
    }
    if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
    const body = await req.json().catch(() => ({}));
    if (p === "/social/instagram/publish") {
      if (!(await getJson(env, IG_TOKEN))) {
        return json({ error: "Instagram not connected: POST /social/instagram/login-link with x-admin-key" }, 400);
      }
      if (!body.container) return json({ error: "container is required" }, 400);
      return json(await publishInstagramContainer(env, body.container));
    }
    if (p === "/social/tiktok/status") {
      return json(await ttApi(env, "/v2/post/publish/status/fetch/", { publish_id: body.publish_id }));
    }
    if (p === "/social/facebook/photo") {
      return json(await postFacebookPhoto(env, url, body));
    }
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,120}\.mp4$/.test(body.name || "") || body.name.includes("..")) {
      return json({ error: "name must be a file in social/media/, e.g. v01.mp4" }, 400);
    }
    if (p === "/social/tiktok/post") return json(await postTikTok(env, body));
    if (p === "/social/facebook/post") return json(await postFacebook(env, url, body));
    if (p === "/social/instagram/post") { // body.facebook === true also posts the same Reel to the Facebook Page
      const ig = await postInstagram(env, url, body);
      const fb = body.facebook ? await postFacebook(env, url, body).catch((e) => ({ error: String(e.message || e) })) : undefined;
      return json(fb ? { instagram: ig, facebook: fb } : ig);
    }
    return new Response("not found", { status: 404 });
  } catch (e) {
    return json({ error: String(e.message || e) }, 500);
  }
}
