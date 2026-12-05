// Brave Buddies Studio: owner dashboard. Reads /api/admin/summary, acts via /api/admin/release and /api/admin/refund-note.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "bbStudioKey";
let key = localStorage.getItem(KEY) || "";
let data = null;
let view = "overview";
let engine = null;

const TITLES = {
  overview: ["OVERVIEW", "How the shop is doing"],
  orders: ["ORDERS", "Every book"],
  review: ["REVIEW", "Held for your eyes"],
  agents: ["AGENTS", "Who does what"],
  money: ["MONEY", "Revenue and AI cost"],
  settings: ["SETTINGS", "Setup and prices"],
};
const AGENTS = [
  ["Writer", "Writes a 12-page story around the child's worry, name and buddies.", /Writing/],
  ["Humanizer", "Rewrites the text so it reads like a person wrote it.", /Writing/],
  ["Art director", "Plans each picture from the final text: place, shot, who is in it, what each hand does.", /Writing/],
  ["Brief checker", "Checks every plan against the text before any picture is paid for.", /Writing/],
  ["Illustrator + inspector", "Paints each page from the character references, then a vision model checks hands, objects and the match with the text. One retry per page.", /Drawing|Painting/],
  ["Book maker", "Builds the 32-page PDF, stores it and emails the link.", /Binding/],
];

async function api(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-admin-key": key }, body: JSON.stringify(body || {}) });
  if (r.status === 403) throw new Error("forbidden");
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

const money = (amount, cur) => (cur ? new Intl.NumberFormat("en", { style: "currency", currency: cur.toUpperCase() }).format(amount / 100) : "–");
const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const state = (o) => {
  if (o.review) return ["Needs review", "warn"];
  if (o.status === "ready") return ["Delivered", "ok"];
  if (o.status === "failed") return ["Failed", "bad"];
  if (o.status === "generating") return [o.step || "Making", "info"];
  return ["Awaiting payment", ""];
};
const pill = (o) => { const [t, c] = state(o); return `<span class="pill ${c}">${esc(t)}</span>`; };
const isProblem = (o) => o.review || o.status === "failed";
const isPaid = (o) => !o.test && o.amount > 0 && o.status && o.status !== "awaiting_payment";

function row(o, actions = "") {
  return `<div class="item"><div><b>${esc(o.title || `${o.child || "?"}'s book`)}</b>${o.test ? ' <span class="pill">TEST</span>' : ""}
    <div class="meta">${esc(o.child)}, ${esc(o.age)} · ${esc(o.worry)} · ${esc(o.market || "")} · ${ago(o.updatedAt || o.at)}${o.costUsd != null ? ` · AI $${o.costUsd.toFixed(2)}${o.pageTries != null ? ` (${o.pageTries} page tries)` : ""}` : ""}${o.imageModel ? ` · ${esc(o.imageModel)}` : ""}${o.bookCheck ? ` · Book check: ${o.bookCheck.driftPages.length ? "drift on page " + o.bookCheck.driftPages.join(", ") : "all pages match"}` : ""}</div></div>
    <div class="actions">${pill(o)}${o.pdfUrl ? `<a class="btn ghost" href="${esc(o.pdfUrl)}" target="_blank" rel="noopener">Open</a>` : ""}${actions}</div></div>`;
}
const list = (arr, fn, empty) => (arr.length ? arr.map(fn).join("") : `<div class="empty">${empty}</div>`);
const reviewActions = (o) => `<button class="btn green" data-act="release" data-id="${o.id}">Send it</button><button class="btn ghost" data-act="hold" data-id="${o.id}">Hold</button>`;

function totals(orders) {
  const paid = orders.filter(isPaid);
  const byCur = {};
  for (const o of paid) byCur[o.currency] = (byCur[o.currency] || 0) + o.amount;
  const costs = orders.filter((o) => o.costUsd != null);
  const aiCost = costs.reduce((s, o) => s + o.costUsd, 0);
  return { paid, byCur, aiCost, avgCost: costs.length ? aiCost / costs.length : null, costed: costs.length };
}

function render() {
  if (!data) return;
  const o = data.orders;
  const t = totals(o);
  const review = o.filter((x) => x.review);
  const active = o.filter((x) => x.status === "generating" && !x.review);
  const week = o.filter((x) => isPaid(x) && Date.now() - new Date(x.at) < 7 * 864e5).length;
  const delivered = o.filter((x) => x.status === "ready" && !x.review).length;
  const revenue = Object.entries(t.byCur).map(([c, a]) => money(a, c)).join(" + ") || "0";
  $("#navReview").textContent = review.length || "";

  $("#kpis").innerHTML = [
    ["Paid orders", t.paid.length, `${week} this week`],
    ["Revenue", revenue, "before Stripe fees"],
    ["Delivered", delivered, `${o.filter((x) => x.status === "failed").length} failed`],
    ["AI cost / book", t.avgCost == null ? "–" : `$${t.avgCost.toFixed(2)}`, `estimate over ${t.costed} books`],
  ].map(([l, v, s]) => `<div class="kpi"><small>${l}</small><b>${esc(v)}</b><small>${esc(s)}</small></div>`).join("");

  const queue = [...review];
  if (data.settings.stripe === "test") queue.push({ note: "Stripe is in test mode. Swap in the live key when you are ready to sell." });
  if (!data.settings.email) queue.push({ note: "Email is off. Customers get the book on the order page only." });
  $("#queue").innerHTML = list(queue, (x) => (x.note ? `<div class="item"><div>${esc(x.note)}</div><a class="btn ghost" href="#" data-goto="settings">Settings</a></div>` : row(x, reviewActions(x))), "Nothing waiting. Good.");
  $("#active").innerHTML = list(active, (x) => row(x), "No books in production right now.");
  $("#activity").innerHTML = list(o.slice(0, 12), (x) => row(x), "No orders yet.");

  const f = $("#orderFilter").value;
  const shown = o.filter((x) => f === "all" || (f === "paid" && isPaid(x)) || (f === "test" && x.test) || (f === "problem" && isProblem(x)));
  $("#orderTable").innerHTML = shown.length
    ? `<table><tr><th>WHEN</th><th>CHILD</th><th>WORRY</th><th>MARKET</th><th>STATE</th><th class="num">PRICE</th><th class="num">AI COST</th><th></th></tr>${shown.map((x) => `<tr><td>${ago(x.at)}</td><td>${esc(x.child)} (${esc(x.age)})${x.test ? ' <span class="pill">TEST</span>' : ""}</td><td>${esc(x.worry)}</td><td>${esc(x.market)}</td><td>${pill(x)}</td><td class="num">${x.test ? "–" : money(x.amount, x.currency)}</td><td class="num">${x.costUsd == null ? "–" : "$" + x.costUsd.toFixed(2)}</td><td>${x.pdfUrl ? `<a href="${esc(x.pdfUrl)}" target="_blank" rel="noopener">PDF</a>` : ""}${orderActions(x)}</td></tr>`).join("")}</table>`
    : `<div class="empty">No orders match.</div>`;

  $("#reviewList").innerHTML = list(review, (x) => row(x, reviewActions(x)), "No books are waiting for review.");

  const steps = {};
  for (const x of active) steps[x.step] = (steps[x.step] || 0) + 1;
  $("#agents").innerHTML = AGENTS.map(([n, d, s], i) => {
    const busy = Object.entries(steps).filter(([k]) => s.test(k)).reduce((a, [, v]) => a + v, 0);
    return `<div class="agent"><span class="n">0${i + 1}</span><b>${n}</b><span class="muted small">${d}</span><span class="pill ${busy ? "info" : ""}">${busy ? `${busy} working` : "idle"}</span></div>`;
  }).join("");

  const cost = t.aiCost;
  $("#moneyKpis").innerHTML = [
    ["Revenue", revenue, `${t.paid.length} paid books`],
    ["AI cost (all books)", `$${cost.toFixed(2)}`, "includes tests"],
    ["AI cost / book", t.avgCost == null ? "–" : `$${t.avgCost.toFixed(2)}`, "estimate"],
    ["Stripe fees", "see Stripe", "≈1.5–3.25% + fixed"],
  ].map(([l, v, s]) => `<div class="kpi"><small>${l}</small><b>${esc(v)}</b><small>${esc(s)}</small></div>`).join("");
  const mk = {};
  for (const x of t.paid) { const k = x.market || "?"; mk[k] = mk[k] || { n: 0, a: 0, c: x.currency }; mk[k].n++; mk[k].a += x.amount; }
  $("#byMarket").innerHTML = Object.keys(mk).length
    ? `<table><tr><th>MARKET</th><th class="num">BOOKS</th><th class="num">REVENUE</th></tr>${Object.entries(mk).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.n}</td><td class="num">${money(v.a, v.c)}</td></tr>`).join("")}</table>`
    : `<div class="empty">No paid orders yet.</div>`;

  const s = data.settings;
  const chk = (ok, label, note) => `<div class="item"><div><b>${label}</b><div class="meta">${esc(note)}</div></div><span class="pill ${ok === true ? "ok" : ok === "warn" ? "warn" : "bad"}">${ok === true ? "OK" : ok === "warn" ? "CHECK" : "MISSING"}</span></div>`;
  $("#checks").innerHTML = [
    chk(s.stripe === "live" ? true : s.stripe === "test" ? "warn" : false, "Stripe", s.stripe === "live" ? "Live payments" : s.stripe === "test" ? "Test mode: no real money" : "No key set"),
    chk(s.seller, "Seller details", "Shown on terms and privacy pages"),
    chk(s.email ? true : "warn", "Delivery email", s.email ? "Resend is set" : "Optional: RESEND_API_KEY + EMAIL_FROM"),
    chk(s.webhook ? true : "warn", "Stripe webhook", s.webhook ? "Set" : "Optional: order page already confirms payment"),
    chk(true, "Story models", s.textModel),
    chk(true, "Picture models", `${s.imageModel} · refs ${s.refModel}`),
    chk(true, "Inspector", `${s.visionModel} · ${s.maxAttempts} tries per page · review ${s.reviewFlagged ? "on" : "off"}`),
  ].join("");
  $("#prices").innerHTML = `<table><tr><th>MARKET</th><th class="num">PRICE</th></tr>${Object.entries(data.markets).map(([k, m]) => `<tr><td>${esc(m.name || k)}</td><td class="num">${esc(m.label)}</td></tr>`).join("")}</table>`;

  renderSystem();
  $("#updated").textContent = `Pages: ${s.imageModel} · Updated ` + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// Retry for failed, stuck, queued or held books (paid or test); Cancel for running or queued ones.
function orderActions(x) {
  const canRetry = (x.status === "failed" || x.status === "generating" || x.status === "queued" || x.review) && (x.test || x.amount > 0);
  const canCancel = x.status === "generating" || x.status === "queued";
  return (canRetry ? ` <button class="btn ghost" data-act="retry" data-id="${x.id}">Retry</button>` : "") +
    (canCancel ? ` <button class="btn ghost" data-act="cancel" data-id="${x.id}">Cancel</button>` : "");
}

function renderSystem() {
  const e = engine;
  const item = (title, note, right) => `<div class="item"><div><b>${title}</b><div class="meta">${note}</div></div><div class="actions">${right}</div></div>`;
  $("#system").innerHTML = [
    item("Live version", esc(e?.version || "unknown") + " · pages: " + esc(e?.imageModel || data.settings.imageModel), `<button class="btn ghost" id="reloadApp">Reload dashboard</button>`),
    item("Engine", e ? (e.paused ? `Paused. New orders get a "back soon" message.${e.queued ? ` ${e.queued} waiting.` : ""}` : "Running. New orders start straight away.") : "unknown",
      e ? `<button class="btn ${e.paused ? "green" : "ghost"}" data-act="engine" data-paused="${e.paused ? "false" : "true"}">${e.paused ? "Resume" : "Pause"}</button>` : ""),
  ].join("");
  const errs = data.orders.filter((x) => x.status === "failed" && x.error).slice(0, 5);
  const credits = errs.find((x) => /2021|unified billing credits/i.test(x.error));
  $("#health").innerHTML =
    item("AI Gateway credits", credits ? `Last image call said credits ran out (${ago(credits.updatedAt || credits.at)}). Add credits: Cloudflare dashboard, AI, AI Gateway.` : "No credit errors in recent books. (Checked from saved errors, no paid call.)",
      `<span class="pill ${credits ? "bad" : "ok"}">${credits ? "EMPTY" : "OK"}</span>`) +
    (errs.length ? errs.map((x) => item(`${esc(x.child || "?")} · ${ago(x.updatedAt || x.at)}`, esc(x.error), orderActions(x))).join("") : item("Workflow errors", "None in recent books.", ""));
  $("#keys").innerHTML = e
    ? (e.canSetKeys ? "" : item("Key editing is off", "One-time setup: in Cloudflare, My Profile, API Tokens, create a token with only Account / Workers Scripts / Edit for this account. Then run <code>npx.cmd wrangler secret put CF_API_TOKEN</code> in the project folder and paste it.", "")) +
      e.keys.map((k) => item(esc(k.name), esc(k.label), `<span class="pill ${k.set ? "ok" : "bad"}">${k.set ? "SET" : "MISSING"}</span>${e.canSetKeys ? ` <button class="btn ghost" data-act="key" data-name="${k.name}">${k.set ? "Replace" : "Add"}</button>` : ""}`)).join("")
    : "";
}

async function reloadApp() {
  try {
    if ("serviceWorker" in navigator) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
  } finally {
    location.replace("/studio/?r=" + Date.now());
  }
}

async function load() {
  try {
    [data, engine] = await Promise.all([api("/api/admin/summary"), api("/api/admin/engine").catch(() => null)]);
    $("#live").style.color = "var(--green)";
    render();
  } catch (e) {
    if (e.message === "forbidden") return logout("That key did not work.");
    $("#live").style.color = "var(--red)";
    $("#updated").textContent = "Offline. Retrying…";
  }
}

function show(v) {
  view = v;
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  document.querySelectorAll(".view").forEach((s) => (s.hidden = s.dataset.view !== v));
  $("#viewEyebrow").textContent = TITLES[v][0];
  $("#viewTitle").textContent = TITLES[v][1];
}

function logout(msg) {
  localStorage.removeItem(KEY);
  key = "";
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#loginErr").textContent = msg || "";
}

async function start() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  await load();
}

$("#loginForm").addEventListener("submit", (e) => {
  e.preventDefault();
  key = $("#key").value.trim();
  if (!key) return;
  localStorage.setItem(KEY, key);
  start();
});
$("#logout").addEventListener("click", () => logout());
$("#refresh").addEventListener("click", load);
$("#orderFilter").addEventListener("change", render);
document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => show(b.dataset.view)));
document.addEventListener("click", async (e) => {
  const g = e.target.closest("[data-goto]");
  if (g) { e.preventDefault(); show(g.dataset.goto); return; }
  if (e.target.closest("#reloadApp")) return reloadApp();
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  if (act === "engine" || act === "retry" || act === "cancel" || act === "key") {
    try {
      if (act === "engine") {
        const pause = b.dataset.paused === "true";
        if (!confirm(pause ? "Pause the engine? New orders will see a 'back soon' message and paid ones wait in a queue." : "Resume the engine? Waiting orders start now.")) return;
        await api("/api/admin/engine", { paused: pause });
      } else if (act === "retry") {
        if (!confirm("Make this book again from the start? This costs about one book of AI.")) return;
        await api("/api/admin/retry", { id: b.dataset.id });
      } else if (act === "cancel") {
        if (!confirm("Stop making this book? The order will show as failed.")) return;
        await api("/api/admin/cancel", { id: b.dataset.id });
      } else {
        const name = b.dataset.name;
        const value = prompt(`Paste the new value for ${name}. It is sent to Cloudflare and never shown again.`);
        if (!value) return;
        if (name === "ADMIN_KEY" && !confirm("Changing ADMIN_KEY logs you out. Continue?")) return;
        await api("/api/admin/key", { name, value });
        alert(`${name} saved. It takes effect within a minute.`);
        if (name === "ADMIN_KEY") return logout("Key changed. Log in with the new key.");
      }
      await load();
    } catch (err) {
      alert("That did not work: " + err.message);
    }
    return;
  }
  const release = b.dataset.act === "release";
  if (!confirm(release ? "Send this book to the customer?" : "Hold this book? It will show as failed so you can remake it or refund in Stripe.")) return;
  b.disabled = true;
  try {
    await api(release ? "/api/admin/release" : "/api/admin/refund-note", { id: b.dataset.id });
    await load();
  } catch (err) {
    alert("That did not work: " + err.message);
    b.disabled = false;
  }
});

setInterval(() => { if (key && !document.hidden) load(); }, 30000);
document.addEventListener("visibilitychange", () => { if (key && !document.hidden) load(); });
if ("serviceWorker" in navigator) { const had = navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) location.reload(); }); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/studio/sw.js", { scope: "/studio/" }).catch(() => {});
if (key) start();
