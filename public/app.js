(async () => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isSafeDemoUrl = (u) => typeof u === "string" && /^\/demo-page\/[a-zA-Z0-9_-]+\/\d+$/.test(u);

  // Capture UTM parameters from URL into sessionStorage and reuse across reloads.
  function readUtm() {
    const params = new URLSearchParams(location.search);
    const map = [
      ["utm_source", "source"],
      ["utm_medium", "medium"],
      ["utm_campaign", "campaign"],
      ["utm_content", "content"],
    ];
    const fromUrl = {};
    for (const [qKey, key] of map) {
      const v = params.get(qKey);
      if (v && v.trim()) fromUrl[key] = v.trim().slice(0, 40);
    }
    if (Object.keys(fromUrl).length) {
      try {
        sessionStorage.setItem("bb_utm", JSON.stringify(fromUrl));
      } catch {}
      return fromUrl;
    }
    let saved = {};
    try {
      const raw = sessionStorage.getItem("bb_utm");
      if (raw) saved = JSON.parse(raw) || {};
    } catch {}
    const cleaned = {};
    for (const [, key] of map) {
      if (typeof saved[key] === "string" && saved[key].trim()) {
        cleaned[key] = saved[key].trim().slice(0, 40);
      }
    }
    return Object.keys(cleaned).length ? cleaned : null;
  }

  const utm = readUtm();

  // Non-blocking sample book preview fetch.
  (async () => {
    const section = $("sampleSection");
    if (!section) return;
    try {
      const r = await fetch("/api/sample");
      if (!r.ok) return;
      const s = await r.json();
      if (!s || !s.live || !Array.isArray(s.pages)) return;
      const validPages = s.pages.filter(isSafeDemoUrl);
      const cover = isSafeDemoUrl(s.cover) ? s.cover : validPages[0];
      if (!cover) return;
      const rest = validPages.filter((p) => p !== cover);
      const previewPages = (rest.length ? rest : validPages).slice(0, 4);
      if (!previewPages.length) return;
      const title = s.title || "Peek inside a real Brave Buddies book";
      $("sampleTitle").textContent = title;
      $("sampleCover").innerHTML = `<img src="${esc(cover)}" alt="${esc(title)} — Cover" loading="lazy" /><span class="sample-cap">Cover</span>`;
      $("samplePages").innerHTML = previewPages
        .map(
          (u, i) =>
            `<figure class="sample-page"><img src="${esc(u)}" alt="${esc(title)} — Page preview ${i + 1}" loading="lazy" /></figure>`
        )
        .join("");
      section.hidden = false;
    } catch {}
  })();

  let cfg;
  try {
    cfg = await fetch("/api/config").then((r) => r.json());
  } catch {
    return;
  }

  const seller = $("seller");
  if (seller && cfg.seller) seller.textContent = cfg.seller;
  const form = $("orderForm");
  if (!form) return;

  if (cfg.sellable === false) {
    const notice = document.createElement("p");
    notice.style.cssText =
      "margin:14px 0;padding:10px 14px;border-radius:10px;background:rgba(255,200,80,.12);border:1px solid rgba(255,200,80,.35);font-size:14px";
    notice.textContent =
      "Heads up: Brave Buddies isn't available in Poland for now — we sell worldwide (outside Poland).";
    form.parentNode.insertBefore(notice, form);
  }

  $("worryChips").innerHTML = (cfg.worries || [])
    .map((w) => `<span class="chip">${esc(w.label)}</span>`)
    .join("");
  $("w").innerHTML = (cfg.worries || [])
    .map((w) => `<option value="${esc(w.key)}">${esc(w.label)}</option>`)
    .join("");
  $("m").innerHTML = Object.entries(cfg.markets || {})
    .map(([k, m]) => `<option value="${esc(k)}">${esc(m.name || k)} (${esc(m.label)})</option>`)
    .join("");
  $("m").value = cfg.market;

  function getBundles(marketCode) {
    const byM = cfg.bundlesByMarket;
    if (byM && Array.isArray(byM[marketCode]) && byM[marketCode].length) return byM[marketCode];
    if (cfg.bundles && !Array.isArray(cfg.bundles) && Array.isArray(cfg.bundles[marketCode]) && cfg.bundles[marketCode].length) {
      return cfg.bundles[marketCode];
    }
    if (marketCode === cfg.market && Array.isArray(cfg.bundles) && cfg.bundles.length) return cfg.bundles;
    const m = cfg.markets?.[marketCode];
    if (!m) return [];
    return [
      {
        key: "single",
        books: 1,
        label: m.label,
        amount: m.amount,
        perBookLabel: m.label,
        savingsPct: 0,
        badge: "",
        name: "1 Book",
      },
    ];
  }

  const initialBundles = getBundles(cfg.market);
  let selectedBundle = initialBundles.some((b) => b.key === "pack3")
    ? "pack3"
    : initialBundles[0]?.key || "single";
  let activeCredit = null;

  function currentBundles() {
    return getBundles($("m").value);
  }

  function currentBundleObj() {
    const list = currentBundles();
    return list.find((b) => b.key === selectedBundle) || list[0];
  }

  function updateHeroPrice() {
    const m = cfg.markets?.[$("m").value] || cfg.markets?.[cfg.market];
    if (!m) return;
    const list = currentBundles();
    const prefix = list.length > 1 ? `From ${m.label}` : m.label;
    $("heroPrice").textContent = `${prefix} · PDF ready in about 10–15 minutes`;
  }

  function updatePayButton() {
    const btn = $("payBtn");
    if (activeCredit) {
      btn.textContent = `Use 1 credit & make the book (${activeCredit.remaining} left)`;
      return;
    }
    const b = currentBundleObj();
    if (!b) {
      btn.textContent = "Make the book";
      return;
    }
    if (b.books > 1) {
      btn.textContent = `Pay ${b.label} — ${b.name || `${b.books}-Book Brave Bundle`}`;
    } else {
      btn.textContent = `Pay ${b.label} and make the book`;
    }
  }

  function renderBundles() {
    const list = currentBundles();
    if (!list.some((b) => b.key === selectedBundle)) {
      selectedBundle = list[0]?.key || "single";
    }
    const grid = $("bundleGrid");
    grid.innerHTML = list
      .map((b) => {
        const isSel = b.key === selectedBundle;
        const cls = [
          "bundle-card",
          isSel ? "selected" : "",
          b.key === "pack3" ? "popular" : "",
          b.key === "pack5" ? "best" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const badgeText =
          b.badge || (b.key === "pack3" ? "Most popular" : b.key === "pack5" ? "Best value" : "");
        const title = b.name || (b.books === 1 ? "1 Book" : `${b.books}-Book Pack`);
        const per = b.books > 1 && b.perBookLabel ? `${b.perBookLabel} / book` : "1 personalised book";
        const save = b.savingsPct > 0 ? `<span class="bundle-save">Save ${esc(b.savingsPct)}%</span>` : "";
        return `<label class="${cls}">
          <input class="sr-only" type="radio" name="bundle" value="${esc(b.key)}"${isSel ? " checked" : ""} />
          ${badgeText ? `<span class="bundle-badge">${esc(badgeText)}</span>` : ""}
          <span class="bundle-name">${esc(title)}</span>
          <span class="bundle-price">${esc(b.label)}</span>
          <span class="bundle-per">${esc(per)}</span>
          ${save}
        </label>`;
      })
      .join("");
    updateHeroPrice();
    updatePayButton();
  }

  $("bundleGrid").addEventListener("change", (e) => {
    const input = e.target;
    if (input && input.name === "bundle") {
      selectedBundle = input.value;
      renderBundles();
    }
  });

  $("m").onchange = () => {
    renderBundles();
  };

  renderBundles();

  if (!cfg.open) {
    $("closedNote").hidden = false;
    $("payBtn").disabled = true;
  }

  // Collapsible bundle/gift code redemption.
  const redeemToggle = $("redeemToggle");
  const redeemPanel = $("redeemPanel");
  const creditCodeInput = $("creditCode");
  const applyCodeBtn = $("applyCodeBtn");
  const clearCodeBtn = $("clearCodeBtn");
  const creditStatus = $("creditStatus");
  const bundleWrap = $("bundleWrap");

  function setCreditStatus(msg, ok) {
    if (!msg) {
      creditStatus.hidden = true;
      creditStatus.textContent = "";
      creditStatus.className = "credit-status";
      return;
    }
    creditStatus.textContent = msg;
    creditStatus.className = `credit-status ${ok ? "ok" : "bad"}`;
    creditStatus.hidden = false;
  }

  function clearCredit() {
    activeCredit = null;
    clearCodeBtn.hidden = true;
    bundleWrap.classList.remove("dimmed");
    setCreditStatus("", false);
    updatePayButton();
  }

  async function applyCreditCode(raw) {
    const code = String(raw ?? creditCodeInput.value).trim().toUpperCase();
    creditCodeInput.value = code;
    if (!code) {
      clearCredit();
      setCreditStatus("Enter a bundle or gift code (e.g. BB-XXXX-XXXX).", false);
      return;
    }
    applyCodeBtn.disabled = true;
    applyCodeBtn.textContent = "Checking…";
    try {
      const r = await fetch(`/api/credit/${encodeURIComponent(code)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.valid || !(j.remaining > 0)) {
        activeCredit = null;
        clearCodeBtn.hidden = true;
        bundleWrap.classList.remove("dimmed");
        setCreditStatus(j.error || "That code wasn't found or has no books left.", false);
        updatePayButton();
        return;
      }
      activeCredit = {
        code: j.code || code,
        remaining: Number(j.remaining),
        total: Number(j.total || j.remaining),
        expiresAt: j.expiresAt || null,
      };
      creditCodeInput.value = activeCredit.code;
      clearCodeBtn.hidden = false;
      bundleWrap.classList.add("dimmed");
      setCreditStatus(
        `Code ${activeCredit.code} applied — ${activeCredit.remaining} of ${activeCredit.total} books left.`,
        true
      );
      updatePayButton();
    } catch {
      activeCredit = null;
      clearCodeBtn.hidden = true;
      bundleWrap.classList.remove("dimmed");
      setCreditStatus("Could not verify that code right now. Please try again.", false);
      updatePayButton();
    } finally {
      applyCodeBtn.disabled = false;
      applyCodeBtn.textContent = "Apply";
    }
  }

  redeemToggle.addEventListener("click", () => {
    const opening = redeemPanel.hidden;
    redeemPanel.hidden = !opening;
    redeemToggle.setAttribute("aria-expanded", String(opening));
    if (opening) creditCodeInput.focus();
  });

  applyCodeBtn.addEventListener("click", () => applyCreditCode());
  clearCodeBtn.addEventListener("click", () => {
    creditCodeInput.value = "";
    clearCredit();
  });
  creditCodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyCreditCode();
    }
  });

  // Auto-fill and apply ?code=BB-... if present in location.search.
  const urlCode = new URLSearchParams(location.search).get("code");
  if (urlCode && urlCode.trim()) {
    redeemPanel.hidden = false;
    redeemToggle.setAttribute("aria-expanded", "true");
    creditCodeInput.value = urlCode.trim().toUpperCase();
    applyCreditCode(urlCode);
    if (!location.hash) {
      $("order")?.scrollIntoView({ behavior: "smooth" });
    }
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!cfg.open) return;
    const f = new FormData(form);
    const body = Object.fromEntries(f.entries());
    body.favourites = [body.fav1, body.fav2, body.fav3];
    body.glasses = f.has("glasses");
    body.consent = f.has("consent");
    if (utm) body.utm = utm;

    $("err").hidden = true;
    $("payBtn").disabled = true;
    $("payBtn").textContent = "One moment…";

    try {
      if (activeCredit) {
        body.code = activeCredit.code;
        delete body.bundle;
        const r = await fetch("/api/redeem", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not redeem that code.");
        const next =
          typeof j.page === "string" && j.page.startsWith("/order.html")
            ? j.page
            : `/order.html?id=${encodeURIComponent(j.id || "")}`;
        location.href = next;
      } else {
        body.bundle = selectedBundle;
        const r = await fetch("/api/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Something went wrong.");
        location.href = j.url;
      }
    } catch (err) {
      $("err").textContent = err.message;
      $("err").hidden = false;
      $("payBtn").disabled = false;
      updatePayButton();
    }
  };
})();
