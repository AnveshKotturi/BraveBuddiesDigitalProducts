(async () => {
  const $ = (id) => document.getElementById(id);
  const cfg = await fetch("/api/config").then((r) => r.json());
  const seller = $("seller");
  if (seller && cfg.seller) seller.textContent = cfg.seller;
  const form = $("orderForm");
  if (!form) return;

  $("worryChips").innerHTML = cfg.worries.map((w) => `<span class="chip">${w.label}</span>`).join("");
  $("w").innerHTML = cfg.worries.map((w) => `<option value="${w.key}">${w.label}</option>`).join("");
  $("m").innerHTML = Object.entries(cfg.markets).map(([k, m]) => `<option value="${k}">${m.label} (${m.name})</option>`).join("");
  $("m").value = cfg.market;
  $("heroPrice").textContent = `${cfg.markets[cfg.market].label} · PDF ready in minutes`;
  const label = () => ($("payBtn").textContent = `Pay ${cfg.markets[$("m").value].label} and make the book`);
  $("m").onchange = label;
  label();
  if (!cfg.open) {
    $("closedNote").hidden = false;
    $("payBtn").disabled = true;
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const body = Object.fromEntries(f.entries());
    body.favourites = [body.fav1, body.fav2, body.fav3];
    body.glasses = f.has("glasses");
    body.consent = f.has("consent");
    $("err").hidden = true;
    $("payBtn").disabled = true;
    $("payBtn").textContent = "One moment…";
    try {
      const r = await fetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Something went wrong.");
      location.href = j.url;
    } catch (err) {
      $("err").textContent = err.message;
      $("err").hidden = false;
      $("payBtn").disabled = false;
      label();
    }
  };
})();
