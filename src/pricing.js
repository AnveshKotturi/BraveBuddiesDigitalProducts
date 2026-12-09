// Launch prices per market. Amounts are in the smallest currency unit (Stripe format).
// PLN and EUR prices include VAT.
export const MARKETS = {
  PL: { currency: "pln", amount: 3900, label: "39 zł", name: "Poland" },
  EU: { currency: "eur", amount: 999, label: "€9.99", name: "Europe" },
  US: { currency: "usd", amount: 1299, label: "$12.99", name: "United States" },
  CA: { currency: "cad", amount: 1699, label: "CA$16.99", name: "Canada" },
  AU: { currency: "aud", amount: 1999, label: "A$19.99", name: "Australia" },
};

export const BUNDLES = {
  single: { key: "single", books: 1, name: "1 Personalised Book", badge: null },
  pack2: { key: "pack2", books: 2, name: "2-Book Brave Bundle", badge: null },
  pack3: { key: "pack3", books: 3, name: "3-Book Brave Bundle", badge: "Most popular" },
  pack5: { key: "pack5", books: 5, name: "5-Book Brave Bundle", badge: "Best value" },
};

export const BUNDLE_ORDER = ["single", "pack2", "pack3", "pack5"];

const BUNDLE_PRICES = {
  PL: {
    single: { amount: 3900, label: "39 zł" },
    pack2: { amount: 6400, label: "64 zł" },
    pack3: { amount: 8900, label: "89 zł" },
    pack5: { amount: 12900, label: "129 zł" },
  },
  EU: {
    single: { amount: 999, label: "€9.99" },
    pack2: { amount: 1699, label: "€16.99" },
    pack3: { amount: 2299, label: "€22.99" },
    pack5: { amount: 3299, label: "€32.99" },
  },
  US: {
    single: { amount: 1299, label: "$12.99" },
    pack2: { amount: 2199, label: "$21.99" },
    pack3: { amount: 2999, label: "$29.99" },
    pack5: { amount: 4299, label: "$42.99" },
  },
  CA: {
    single: { amount: 1699, label: "CA$16.99" },
    pack2: { amount: 2899, label: "CA$28.99" },
    pack3: { amount: 3899, label: "CA$38.99" },
    pack5: { amount: 5499, label: "CA$54.99" },
  },
  AU: {
    single: { amount: 1999, label: "A$19.99" },
    pack2: { amount: 3399, label: "A$33.99" },
    pack3: { amount: 4499, label: "A$44.99" },
    pack5: { amount: 6499, label: "A$64.99" },
  },
};

// Approximate FX rates to PLN for Studio goal reporting.
export const FX_TO_PLN = {
  pln: 1,
  eur: 4.3,
  usd: 4.0,
  cad: 2.9,
  aud: 2.6,
};

const EU = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT",
  "LV", "LT", "LU", "MT", "NL", "PT", "RO", "SK", "SI", "ES", "SE",
]);

export function marketForCountry(country) {
  const c = (country || "").toUpperCase();
  if (c === "PL") return "PL";
  if (EU.has(c)) return "EU";
  if (c === "CA") return "CA";
  if (c === "AU" || c === "NZ") return "AU";
  if (c === "US") return "US";
  return "EU";
}

// Selling policy: Brave Buddies sells worldwide EXCEPT Poland. Polish visitors see
// the international (EU) market and cannot check out. Set secret SELL_PL=on to lift
// the block temporarily (e.g. testing your own checkout from Poland), SELL_PL=off or
// absent to enforce it.
export function displayMarket(country) {
  const c = (country || "").toUpperCase();
  return c === "PL" ? "EU" : marketForCountry(c);
}

export function saleBlocked(countryCode, marketCode, env) {
  if (env && env.SELL_PL === "on") return false;
  const c = String(countryCode || "").toUpperCase();
  const m = String(marketCode || "").toUpperCase();
  return c === "PL" || m === "PL";
}

function formatSmallest(amountSmallest, currency) {
  const major = amountSmallest / 100;
  if (currency === "pln") {
    return amountSmallest % 100 === 0 ? `${major} zł` : `${major.toFixed(2)} zł`;
  }
  const sym = { eur: "€", usd: "$", cad: "CA$", aud: "A$" }[currency] || "";
  return `${sym}${major.toFixed(2)}`;
}

export function bundlePrice(marketCode, bundleKey = "single") {
  const mKey = MARKETS[marketCode] ? marketCode : "EU";
  const bKey = BUNDLES[bundleKey] ? bundleKey : "single";
  const market = MARKETS[mKey];
  const meta = BUNDLES[bKey];
  const price = BUNDLE_PRICES[mKey][bKey];
  const singleAmount = BUNDLE_PRICES[mKey].single.amount;
  const savingsPct = meta.books > 1 ? Math.round((1 - price.amount / (singleAmount * meta.books)) * 100) : 0;
  const perBookSmallest = Math.round(price.amount / meta.books);
  return {
    key: meta.key,
    market: mKey,
    currency: market.currency,
    amount: price.amount,
    label: price.label,
    books: meta.books,
    name: meta.name,
    badge: meta.badge,
    savingsPct,
    perBookLabel: `${formatSmallest(perBookSmallest, market.currency)}/book`,
  };
}

export function bundlesForMarket(marketCode) {
  return BUNDLE_ORDER.map((k) => bundlePrice(marketCode, k));
}

export function toPln(amountSmallest, currency) {
  const amt = Number(amountSmallest);
  if (!Number.isFinite(amt) || amt <= 0) return 0;
  const rate = FX_TO_PLN[String(currency || "").toLowerCase()];
  if (!rate) return 0;
  return Math.round((amt / 100) * rate * 100) / 100;
}
