import { test } from "node:test";
import assert from "node:assert/strict";
import { validateOrder, SKIN, HAIR_COLOUR, HAIR_STYLE, PRONOUNS } from "../src/validate.js";
import { WORRIES } from "../src/cast.js";

const good = (o = {}) => ({
  childName: "Mia",
  age: 5,
  pronoun: "she",
  worry: "dark",
  consent: true,
  market: "PL",
  ...o,
});
const check = (o) => validateOrder(good(o));

test("valid order passes and normalises fields", () => {
  const r = validateOrder(good({ favourites: ["dinosaurs"], dedication: "Love, Mum" }));
  assert.equal(r.ok, true);
  assert.equal(r.order.childName, "Mia");
  assert.equal(r.order.age, 5);
  assert.equal(r.order.pronoun, "she");
  assert.equal(r.order.worry, "dark");
  assert.equal(r.order.market, "PL");
  assert.deepEqual(r.order.favourites, ["dinosaurs"]);
  assert.equal(r.order.dedication, "Love, Mum");
});

test("name rules: Unicode letters, hyphens, apostrophes, spaces allowed; digits and symbols rejected", () => {
  for (const n of ["", "   ", "123", "-Mia", "'Mia", "M1a", "Mia!", "Mia@home", undefined, null]) {
    assert.equal(check({ childName: n }).ok, false, `expected reject for name=${String(n)}`);
  }
  for (const n of ["A", "Zoë", "Łukasz", "Mary-Jane", "O'Neil", "Anna Maria"]) {
    assert.equal(check({ childName: n }).ok, true, `expected accept for name=${n}`);
  }
});

test("name is cleaned of markup characters and truncated to 20 chars", () => {
  const r = check({ childName: "  Mia<script>  " });
  assert.equal(r.ok, true);
  assert.equal(r.order.childName, "Miascript");

  const long = check({ childName: "Abcdefghijklmnopqrstuvwxyz" });
  assert.equal(long.ok, true);
  assert.equal(long.order.childName, "Abcdefghijklmnopqrst");
  assert.equal(long.order.childName.length, 20);
});

test("age must be integer 3-8", () => {
  for (const a of [2, 9, 0, -1, 100, "2", "9", "abc", "", undefined, null]) {
    assert.equal(check({ age: a }).ok, false, `expected reject for age=${String(a)}`);
  }
  for (const a of [3, 4, 5, 6, 7, 8, "3", "6", "8"]) {
    const r = check({ age: a });
    assert.equal(r.ok, true, `expected accept for age=${String(a)}`);
    assert.equal(r.order.age, Number(a));
  }
});

test("pronoun must be a supported key", () => {
  for (const p of ["xe", "they/them", "SHE", "", undefined, null]) {
    assert.equal(check({ pronoun: p }).ok, false, `expected reject for pronoun=${String(p)}`);
  }
  for (const p of Object.keys(PRONOUNS)) {
    assert.equal(check({ pronoun: p }).ok, true, `expected accept for pronoun=${p}`);
  }
});

test("worry key must exist in WORRIES", () => {
  for (const w of ["nope", "spiders", "", undefined, null]) {
    assert.equal(check({ worry: w }).ok, false, `expected reject for worry=${String(w)}`);
  }
  for (const w of Object.keys(WORRIES)) {
    assert.equal(check({ worry: w }).ok, true, `expected accept for worry=${w}`);
  }
});

test("BLOCK words rejected case-insensitively across name, favourites and dedication", () => {
  assert.equal(check({ childName: "Killian" }).ok, false);
  assert.equal(check({ favourites: ["my toy GUN"] }).ok, false);
  assert.equal(check({ favourites: ["cats", "blood moon"] }).ok, false);
  assert.equal(check({ dedication: "No hate ever" }).ok, false);
  assert.equal(check({ dedication: "Weapon of joy" }).ok, false);
  assert.match(check({ favourites: ["nude"] }).error, /children's book/);
  assert.equal(check({ favourites: ["cats", "teddy bears"], dedication: "Sleep tight" }).ok, true);
});

test("consent must be strictly boolean true", () => {
  for (const c of [false, undefined, null, "true", "yes", 1, {}]) {
    const r = check({ consent: c });
    assert.equal(r.ok, false, `expected reject for consent=${String(c)}`);
    assert.match(r.error, /instant delivery/);
  }
});

test("appearance defaults and valid option preservation", () => {
  assert.deepEqual(check({}).order.appearance, {
    skin: "medium",
    hairColour: "dark brown",
    hairStyle: "short",
    glasses: false,
  });

  const custom = check({
    skin: "olive",
    hairColour: "ginger",
    hairStyle: "braids",
    glasses: "yes",
  }).order.appearance;
  assert.deepEqual(custom, {
    skin: "olive",
    hairColour: "ginger",
    hairStyle: "braids",
    glasses: true,
  });

  assert.equal(check({ glasses: true }).order.appearance.glasses, true);
  for (const g of [false, "no", "true", 1, undefined]) {
    assert.equal(check({ glasses: g }).order.appearance.glasses, false);
  }

  const invalid = check({
    skin: "purple",
    hairColour: "green",
    hairStyle: "mohawk",
  }).order.appearance;
  assert.deepEqual(invalid, {
    skin: "medium",
    hairColour: "dark brown",
    hairStyle: "short",
    glasses: false,
  });

  assert.ok(SKIN.length >= 6 && HAIR_COLOUR.length >= 6 && HAIR_STYLE.length >= 6);
});

test("market defaults to EU when unknown or omitted", () => {
  assert.equal(check({ market: "XX" }).order.market, "EU");
  assert.equal(check({ market: undefined }).order.market, "EU");
  for (const m of ["PL", "EU", "US", "CA", "AU"]) {
    assert.equal(check({ market: m }).order.market, m);
  }
});

test("clean() strips unsafe chars, collapses whitespace, caps favourites (3 x 40) and dedication (140)", () => {
  const r = check({
    favourites: ["  a <b>b</b>  \n\t  c ", "<>[]", "{x}", "two", "four"],
    dedication: "  hello   `world` $1 [ok] \\  " + "x".repeat(200),
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.order.favourites, ["a bb/b c", "x", "two"]);
  assert.equal(r.order.dedication.length, 140);
  assert.ok(r.order.dedication.startsWith("hello world 1 ok "));

  const stripped = check({ favourites: ["a`b$c\\d[e]f{g}h<i>j"] }).order.favourites[0];
  assert.equal(stripped, "abcdefghij");
  assert.equal(check({ favourites: ["y".repeat(90)] }).order.favourites[0].length, 40);
  assert.deepEqual(check({ favourites: "not-an-array" }).order.favourites, []);
  assert.equal(check({ dedication: undefined }).order.dedication, "");
});
