import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MARKETS, marketForCountry, displayMarket, saleBlocked } from "../src/pricing.js";

const EU_COUNTRIES = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU",
  "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "RO", "SK", "SI", "ES", "SE",
];

test("marketForCountry maps PL, EU members, US, CA, AU and NZ", () => {
  assert.equal(marketForCountry("PL"), "PL");
  assert.equal(marketForCountry("pl"), "PL");
  for (const c of EU_COUNTRIES) {
    assert.equal(marketForCountry(c), "EU", c);
    assert.equal(marketForCountry(c.toLowerCase()), "EU", c.toLowerCase());
  }
  assert.equal(marketForCountry("US"), "US");
  assert.equal(marketForCountry("us"), "US");
  assert.equal(marketForCountry("CA"), "CA");
  assert.equal(marketForCountry("ca"), "CA");
  assert.equal(marketForCountry("AU"), "AU");
  assert.equal(marketForCountry("au"), "AU");
  assert.equal(marketForCountry("NZ"), "AU");
  assert.equal(marketForCountry("nz"), "AU");
});

test("marketForCountry falls back to EU for unknown or missing country codes", () => {
  for (const c of ["GB", "CH", "NO", "JP", "BR", "IN", "XX", "", undefined, null]) {
    assert.equal(marketForCountry(c), "EU", `country=${String(c)}`);
  }
});

test("MARKETS amounts, currencies and labels match Stripe smallest-unit pricing", () => {
  assert.deepEqual(Object.keys(MARKETS).sort(), ["AU", "CA", "EU", "PL", "US"]);
  const expected = {
    PL: { currency: "pln", amount: 3900 },
    EU: { currency: "eur", amount: 999 },
    US: { currency: "usd", amount: 1299 },
    CA: { currency: "cad", amount: 1699 },
    AU: { currency: "aud", amount: 1999 },
  };
  for (const [key, exp] of Object.entries(expected)) {
    const m = MARKETS[key];
    assert.ok(m, `missing market ${key}`);
    assert.equal(m.currency, exp.currency, `${key}.currency`);
    assert.equal(m.amount, exp.amount, `${key}.amount`);
    assert.ok(Number.isInteger(m.amount) && m.amount > 0, `${key}.amount positive integer`);
    assert.ok(typeof m.label === "string" && m.label.length > 0, `${key}.label`);
    assert.ok(typeof m.name === "string" && m.name.length > 0, `${key}.name`);
  }
});

test("every market returned by marketForCountry exists in MARKETS", () => {
  for (const c of ["PL", "DE", "FR", "US", "CA", "AU", "NZ", "GB", "ZZ", ""]) {
    assert.ok(MARKETS[marketForCountry(c)], `unmapped market for ${c}`);
  }
});

test("displayMarket never shows the PL market (sell worldwide except Poland)", () => {
  assert.equal(displayMarket("PL"), "EU");
  assert.equal(displayMarket("pl"), "EU");
  assert.equal(displayMarket("DE"), "EU");
  assert.equal(displayMarket("US"), "US");
  assert.equal(displayMarket("CA"), "CA");
  assert.equal(displayMarket("AU"), "AU");
  assert.equal(displayMarket(undefined), "EU");
});

test("saleBlocked: PL visitors and PL-market orders are blocked unless SELL_PL=on", () => {
  assert.equal(saleBlocked("PL", "EU", {}), true, "visitor in Poland");
  assert.equal(saleBlocked("pl", null, {}), true, "case-insensitive");
  assert.equal(saleBlocked("DE", "PL", {}), true, "PL market order from abroad");
  assert.equal(saleBlocked("PL", "PL", {}), true, "both");
  assert.equal(saleBlocked("PL", "EU", { SELL_PL: "on" }), false, "SELL_PL=on lifts the block");
  assert.equal(saleBlocked("PL", "PL", { SELL_PL: "on" }), false, "SELL_PL=on lifts everything");
  assert.equal(saleBlocked("PL", "EU", { SELL_PL: "off" }), true, "explicit off enforces");
  assert.equal(saleBlocked("US", "US", {}), false, "US unaffected");
  assert.equal(saleBlocked("DE", "EU", {}), false, "EU unaffected");
  assert.equal(saleBlocked(undefined, "EU", {}), false, "unknown visitor allowed");
});

test("index.js actually imports displayMarket and saleBlocked (live smoke guard)", () => {
  const src = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const m = src.match(/^import \{([^}]*)\} from "\.\/pricing\.js";/m);
  assert.ok(m, "pricing.js import line present in index.js");
  assert.ok(m[1].includes("displayMarket"), "displayMarket must be imported");
  assert.ok(m[1].includes("saleBlocked"), "saleBlocked must be imported");
});
