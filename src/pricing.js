// Launch prices per market. Amounts are in the smallest currency unit (Stripe format).
// PLN and EUR prices include VAT.
export const MARKETS = {
  PL: { currency: "pln", amount: 3900, label: "39 zł", name: "Poland" },
  EU: { currency: "eur", amount: 999, label: "€9.99", name: "Europe" },
  US: { currency: "usd", amount: 1299, label: "$12.99", name: "United States" },
  CA: { currency: "cad", amount: 1699, label: "CA$16.99", name: "Canada" },
  AU: { currency: "aud", amount: 1999, label: "A$19.99", name: "Australia" },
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
