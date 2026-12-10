// Brave Buddies Studio: owner dashboard. Reads /api/admin/summary, acts via /api/admin/release and /api/admin/refund-note.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "bbStudioKey";
let key = localStorage.getItem(KEY) || "";
let data = null;
let view = "overview";
let engine = null;
let mkt = null;

const TITLES = {
  overview: ["OVERVIEW", "How the shop is doing"],
  orders: ["ORDERS", "Every book"],
  review: ["REVIEW", "Held for your eyes"],
  agents: ["AGENTS", "Who does what"],
  marketing: ["MARKETING", "Today's book, reels and posts"],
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
const BUNDLE_LABELS = { single: ["1x", ""], pack2: ["2-pack", "info"], pack3: ["3-pack", "warn"], pack5: ["5-pack", "ok"], credit: ["credit", "info"] };
function bundleInfo(o) {
  if (o.bundle && BUNDLE_LABELS[o.bundle]) return BUNDLE_LABELS[o.bundle];
  if (o.paidByCode) return BUNDLE_LABELS.credit;
  if (o.bookCount > 1) return [`${o.bookCount}-pack`, "warn"];
  if (!o.test) return BUNDLE_LABELS.single;
  return null;
}
function bundlePill(o) {
  const b = bundleInfo(o);
  return b ? `<span class="pill ${b[1]}">${esc(b[0])}</span>` : "";
}
function utmInfo(o) {
  if (!o.utm) return { label: "", detail: "" };
  if (typeof o.utm === "string") {
    const s = o.utm.trim();
    return { label: s, detail: s };
  }
  const source = o.utm.source || o.utm.campaign || "";
  const detail = [o.utm.source, o.utm.medium, o.utm.campaign, o.utm.content].filter(Boolean).join(" / ");
  return { label: source, detail };
}
const isProblem = (o) => o.review || o.status === "failed";
const isPaid = (o) => !o.test && o.amount > 0 && o.status && o.status !== "awaiting_payment";

function row(o, actions = "") {
  const bp = bundlePill(o);
  const u = utmInfo(o);
  return `<div class="item"><div><b>${esc(o.title || `${o.child || "?"}'s book`)}</b>${o.test ? ' <span class="pill">TEST</span>' : ""}${bp ? ` ${bp}` : ""}
    <div class="meta">${esc(o.child)}, ${esc(o.age)} · ${esc(o.worry)} · ${esc(o.market || "")}${u.label ? ` · utm:${esc(u.label)}` : ""} · ${ago(o.updatedAt || o.at)}${o.costUsd != null ? ` · AI $${o.costUsd.toFixed(2)}${o.pageTries != null ? ` (${esc(o.pageTries)} page tries)` : ""}` : ""}${o.imageModel ? ` · ${esc(o.imageModel)}` : ""}${o.bookCheck ? ` · Book check: ${o.bookCheck.driftPages.length ? "drift on page " + esc(o.bookCheck.driftPages.join(", ")) : "all pages match"}` : ""}</div></div>
    <div class="actions">${pill(o)}${o.pdfUrl ? `<a class="btn ghost" href="${esc(o.pdfUrl)}" target="_blank" rel="noopener">Open</a>` : ""}${actions}</div></div>`;
}

function renderGoal(goal) {
  const g = goal && typeof goal === "object" ? goal : {};
  const targetCopies = Number(g.targetCopies) || 500;
  const targetProfitPln = Number(g.targetProfitPln) || 10000;
  const paidOrders = Number(g.paidOrders) || 0;
  const copiesSold = Number(g.copiesSold) || 0;
  const grossPln = Number(g.grossPln) || 0;
  const estCostPln = Number(g.estCostPln) || 0;
  const estProfitPln = Number(g.estProfitPln) || 0;
  const copiesPct = Math.max(0, Math.min(100, Math.round((copiesSold / targetCopies) * 100)));
  const profitPct = Math.max(0, Math.min(100, Math.round((Math.max(0, estProfitPln) / targetProfitPln) * 100)));
  const fmtPln = (n) => `${Math.round(Number(n) || 0).toLocaleString("en")} PLN`;

  $("#goalMeta").textContent = `${paidOrders} paid orders · Gross ${fmtPln(grossPln)} · Est. cost ${fmtPln(estCostPln)}`;

  const byBundle = g.byBundle && typeof g.byBundle === "object" ? g.byBundle : {};
  const bundleOrder = ["single", "pack2", "pack3", "pack5"];
  const extraBundles = Object.keys(byBundle).filter((k) => !bundleOrder.includes(k));
  const bundleChips = [...bundleOrder, ...extraBundles].map((k) => {
    const raw = byBundle[k];
    const lbl = BUNDLE_LABELS[k]?.[0] || k;
    const orders = typeof raw === "number" ? raw : Number(raw?.orders) || 0;
    const copies = typeof raw === "number" ? raw : Number(raw?.copies) || 0;
    const gross = typeof raw === "object" && raw ? Number(raw.grossPln) || 0 : null;
    const detail = orders > 0
      ? `${orders} ord · ${copies} cp${gross != null ? ` · ${fmtPln(gross)}` : ""}`
      : "0";
    return `<span class="goal-chip${orders > 0 ? " active" : ""}"><b>${esc(lbl)}</b> ${esc(detail)}</span>`;
  }).join("");

  const byUtm = g.byUtm && typeof g.byUtm === "object" ? g.byUtm : {};
  const utmEntries = Object.entries(byUtm)
    .map(([src, raw]) => ({
      src,
      orders: typeof raw === "number" ? raw : Number(raw?.orders) || 0,
      copies: typeof raw === "number" ? raw : Number(raw?.copies) || 0,
      gross: typeof raw === "object" && raw ? Number(raw.grossPln) || 0 : null,
    }))
    .filter((x) => x.orders > 0 || x.copies > 0)
    .sort((a, b) => b.copies - a.copies || b.orders - a.orders)
    .slice(0, 6);

  const utmChips = utmEntries.length
    ? utmEntries
        .map(
          (x) =>
            `<span class="goal-chip active"><b>${esc(x.src)}</b> ${esc(x.orders)} ord · ${esc(x.copies)} cp${x.gross != null ? ` · ${esc(fmtPln(x.gross))}` : ""}</span>`
        )
        .join("")
    : `<span class="muted small">No attributed orders yet</span>`;

  $("#goalPanel").innerHTML = `
    <div class="goal-bars">
      <div class="goal-meter">
        <div class="goal-meter-head"><span>Copies sold</span><b>${esc(copiesSold.toLocaleString("en"))} / ${esc(targetCopies.toLocaleString("en"))} <span class="muted">(${esc(copiesPct)}%)</span></b></div>
        <div class="goal-track"><div class="goal-fill" style="width:${copiesPct}%"></div></div>
      </div>
      <div class="goal-meter">
        <div class="goal-meter-head"><span>Est. net profit</span><b>${esc(fmtPln(estProfitPln))} / ${esc(fmtPln(targetProfitPln))} <span class="muted">(${esc(profitPct)}%)</span></b></div>
        <div class="goal-track"><div class="goal-fill green" style="width:${profitPct}%"></div></div>
      </div>
    </div>
    <div class="goal-split">
      <div><div class="eyebrow">BUNDLE MIX</div><div class="goal-chips">${bundleChips}</div></div>
      <div><div class="eyebrow">TOP UTM SOURCES</div><div class="goal-chips">${utmChips}</div></div>
    </div>`;
}
const list = (arr, fn, empty) => (arr.length ? arr.map(fn).join("") : `<div class="empty">${empty}</div>`);
const reviewActions = (o) => `<button class="btn green" data-act="release" data-id="${esc(o.id)}">Send it</button><button class="btn ghost" data-act="hold" data-id="${esc(o.id)}">Hold</button>`;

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

  renderGoal(data.goal);

  const queue = [...review];
  const mb = mkt?.bundle;
  if (mb && (!mb.stage1 || !mb.stage2)) queue.unshift({ note: !mb.stage1 ? (mkt.book?.done ? "Today's demo book is ready for your approval." : "Today's demo book is being made.") : mb.reels.every((r) => r.video) ? "Today's reels and posts are ready for your approval." : "Book approved. Reels are being rendered.", goto: "marketing" });
  if (data.settings.stripe === "test") queue.push({ note: "Stripe is in test mode. Swap in the live key when you are ready to sell." });
  if (!data.settings.email) queue.push({ note: "Email is off. Customers get the book on the order page only." });
  $("#queue").innerHTML = list(queue, (x) => (x.note ? `<div class="item"><div>${esc(x.note)}</div><a class="btn ghost" href="#" data-goto="${x.goto || "settings"}">${x.goto ? "Open" : "Settings"}</a></div>` : row(x, reviewActions(x))), "Nothing waiting. Good.");
  $("#active").innerHTML = list(active, (x) => row(x), "No books in production right now.");
  $("#activity").innerHTML = list(o.slice(0, 12), (x) => row(x), "No orders yet.");

  const f = $("#orderFilter").value;
  const shown = o.filter((x) => f === "all" || (f === "paid" && isPaid(x)) || (f === "test" && x.test) || (f === "problem" && isProblem(x)));
  $("#orderTable").innerHTML = shown.length
    ? `<table><tr><th>WHEN</th><th>CHILD</th><th>WORRY</th><th>BUNDLE</th><th>UTM</th><th>MARKET</th><th>STATE</th><th class="num">PRICE</th><th class="num">AI COST</th><th></th></tr>${shown.map((x) => { const u = utmInfo(x); return `<tr><td>${ago(x.at)}</td><td>${esc(x.child)} (${esc(x.age)})${x.test ? ' <span class="pill">TEST</span>' : ""}</td><td>${esc(x.worry)}</td><td>${bundlePill(x) || "–"}</td><td>${u.label ? `<span class="utm-tag" title="${esc(u.detail)}">${esc(u.label)}</span>` : '<span class="muted">–</span>'}</td><td>${esc(x.market || "–")}</td><td>${pill(x)}</td><td class="num">${x.test ? "–" : x.bundle === "credit" || x.paidByCode ? "credit" : money(x.amount, x.currency)}</td><td class="num">${x.costUsd == null ? "–" : "$" + x.costUsd.toFixed(2)}</td><td>${x.pdfUrl ? `<a href="${esc(x.pdfUrl)}" target="_blank" rel="noopener">PDF</a>` : ""}${orderActions(x)}</td></tr>`; }).join("")}</table>`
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

  renderGoal(data.goal);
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
  renderMarketing();
  $("#updated").textContent = `Pages: ${s.imageModel} · Updated ` + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function renderMarketing() {
  const b = mkt?.bundle, bk = mkt?.book;
  const when = (x) => (x ? new Date(x.approvedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : "");
  $("#navMkt").textContent = b && (!b.stage1 || !b.stage2) ? "1" : "";
  if (!b) {
    $("#mktBookTitle").textContent = "No demo book yet";
    $("#mktBookMeta").textContent = "Makes one sample book (Mila, 5, scared of the dark) on the free picture model. About 1.2 PLN of AI. Nothing is posted.";
    $("#mktBookActs").innerHTML = `<button class="btn" data-act="mkt-demo">Make today's demo book</button>`;
    $("#mktPages").innerHTML = ""; $("#mktReels").innerHTML = ""; $("#mktPosts").innerHTML = ""; $("#mktS2Meta").textContent = ""; $("#mktS2Acts").innerHTML = "";
    return;
  }
  $("#mktBookTitle").textContent = bk?.title || "Mila's book (demo)";
  $("#mktBookMeta").textContent = `${b.date} · ${bk?.done ? (bk.review ? "Finished, inspector flagged pages" : "Finished") : bk?.status === "failed" ? "Failed: " + (bk.error || "") : bk?.step || bk?.status || "starting"}${bk?.costUsd != null ? ` · AI $${bk.costUsd.toFixed(2)}` : ""}${b.stage1 ? " · Approved " + when(b.stage1) : ""}`;
  $("#mktBookActs").innerHTML = (bk?.pdfUrl ? `<a class="btn ghost" href="${esc(bk.pdfUrl)}" target="_blank" rel="noopener">Open PDF</a>` : "") +
    (b.stage1 ? '<span class="pill ok">BOOK APPROVED</span>' : bk?.done ? ' <button class="btn green" data-act="mkt-approve" data-stage="1">Approve book</button>' : "") +
    (bk?.status === "failed" || b.date !== mkt.today ? ' <button class="btn ghost" data-act="mkt-demo" data-force="1">Make a new demo book</button>' : "");
  $("#mktPages").innerHTML = (bk?.pages || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(u)}" alt="Page ${i + 1}"></a>`).join("") || `<div class="empty">Pages appear here as they are painted.</div>`;
  const rendered = b.reels.every((r) => r.video);
  $("#mktS2Meta").textContent = !b.stage1 ? "Unlocks after you approve the book." : !rendered ? "Book approved. Reels are rendered on the laptop next (free)." : b.stage2 ? `Approved ${when(b.stage2)}. Auto-posting is not switched on yet, so nothing has gone out.` : "Check both reels and both posts, then approve.";
  $("#mktS2Acts").innerHTML = b.stage2 ? '<span class="pill ok">APPROVED</span>' : b.stage1 && rendered ? '<button class="btn green" data-act="mkt-approve" data-stage="2">Approve reels + posts</button>' : "";
  $("#mktReels").innerHTML = b.reels.map((r, i) => `<div class="media"><b>Reel ${i + 1} · ${esc(r.slot)} CET · IG + FB · hook: ${esc(r.hook)}</b>${r.video ? `<video controls playsinline preload="metadata" src="${esc(r.video)}"></video>` : `<div class="empty">Not rendered yet.</div>`}<pre>${esc(r.lines.join("\n") + "\n" + r.end)}</pre><span class="muted small">${esc(r.caption)}</span></div>`).join("");
  $("#mktPosts").innerHTML = b.posts.map((x, i) => { const u = bk?.pages?.[x.page]; return `<div class="media"><b>FB post ${i + 1} · ${esc(x.slot)} CET</b>${u ? `<img src="${esc(u)}" alt="">` : `<div class="empty">Picture appears when page ${x.page + 1} is painted.</div>`}<pre>${esc(x.caption)}</pre></div>`; }).join("");
}

// Retry for failed, stuck, queued or held books (paid or test); Cancel for running or queued ones.
function orderActions(x) {
  const canRetry = (x.status === "failed" || x.status === "generating" || x.status === "queued" || x.review) && (x.test || x.amount > 0);
  const canCancel = x.status === "generating" || x.status === "queued";
  return (canRetry ? ` <button class="btn ghost" data-act="retry" data-id="${esc(x.id)}">Retry</button>` : "") +
    (canCancel ? ` <button class="btn ghost" data-act="cancel" data-id="${esc(x.id)}">Cancel</button>` : "");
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
      e.keys.map((k) => item(esc(k.name), esc(k.label), `<span class="pill ${k.set ? "ok" : "bad"}">${k.set ? "SET" : "MISSING"}</span>${e.canSetKeys ? ` <button class="btn ghost" data-act="key" data-name="${esc(k.name)}">${k.set ? "Replace" : "Add"}</button>` : ""}`)).join("")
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

async function loadMarketing() {
  if (!key || view !== "marketing") return;
  mkt = await api("/api/admin/marketing").catch(() => mkt);
  if (data) render();
  else renderMarketing();
}

async function load() {
  try {
    [data, engine, mkt] = await Promise.all([
      api("/api/admin/summary"),
      api("/api/admin/engine").catch(() => null),
      view === "marketing" ? api("/api/admin/marketing").catch(() => null) : Promise.resolve(mkt),
    ]);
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
  if (v === "marketing") loadMarketing();
}

function logout(msg) {
  localStorage.removeItem(KEY);
  key = "";
  data = null;
  engine = null;
  mkt = null;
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
  if (act === "mkt-demo" || act === "mkt-approve") {
    try {
      if (act === "mkt-demo") {
        if (!confirm("Make the demo book now? About 1.2 PLN of AI on the free picture model. Nothing is posted.")) return;
        await api("/api/admin/marketing/demo", { force: b.dataset.force === "1" });
      } else {
        const s2 = b.dataset.stage === "2";
        if (!confirm(s2 ? "Approve both reels and both posts for 08:00 and 19:30? Auto-posting is not switched on yet, so nothing goes out." : "Approve this book? It does not go live. Next the reels and posts get made.")) return;
        await api("/api/admin/marketing/approve", { stage: s2 ? 2 : 1 });
      }
      await load();
    } catch (err) { alert("That did not work: " + err.message); }
    return;
  }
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

setInterval(() => { if (key && document.visibilityState === "visible") load(); }, 90000);
document.addEventListener("visibilitychange", () => { if (key && document.visibilityState === "visible") load(); });
if ("serviceWorker" in navigator) { const had = navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) location.reload(); }); }
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/studio/sw.js", { scope: "/studio/" }).catch(() => {});
if (key) start();
