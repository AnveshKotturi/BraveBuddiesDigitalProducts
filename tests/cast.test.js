import { test } from "node:test";
import assert from "node:assert/strict";
import { CAST, WORRIES, STYLE, castFor, castSheetPrompt } from "../src/cast.js";

test("every WORRIES cast key exists in CAST with no duplicates", () => {
  assert.ok(Object.keys(WORRIES).length >= 12);
  for (const [worry, entry] of Object.entries(WORRIES)) {
    assert.ok(typeof entry.label === "string" && entry.label.length > 0, `${worry}.label`);
    assert.ok(Array.isArray(entry.cast) && entry.cast.length >= 4, `${worry}.cast length`);
    assert.equal(new Set(entry.cast).size, entry.cast.length, `${worry}.cast has duplicates`);
    for (const key of entry.cast) {
      assert.ok(CAST[key], `${worry} references unknown CAST key "${key}"`);
    }
  }
});

test("CAST defines 12 complete characters", () => {
  assert.equal(Object.keys(CAST).length, 12);
  for (const [key, ch] of Object.entries(CAST)) {
    for (const field of ["name", "species", "look", "personality"]) {
      assert.ok(typeof ch[field] === "string" && ch[field].trim().length > 0, `${key}.${field}`);
    }
  }
});

test("STYLE is non-empty and forbids text/logos in illustrations", () => {
  assert.equal(typeof STYLE, "string");
  assert.ok(STYLE.trim().length > 100);
  assert.match(STYLE, /no text/i);
});

test("castFor returns hydrated cast entries for known worries and default cast for unknown", () => {
  for (const [worry, entry] of Object.entries(WORRIES)) {
    const c = castFor(worry);
    assert.deepEqual(c.map((x) => x.key), entry.cast);
    for (const member of c) {
      assert.equal(member.name, CAST[member.key].name);
      assert.equal(member.species, CAST[member.key].species);
      assert.equal(member.look, CAST[member.key].look);
    }
  }
  assert.deepEqual(castFor("unknown_worry").map((x) => x.key), ["juniper", "otis", "willow", "kiki"]);
  assert.deepEqual(castFor(undefined).map((x) => x.key), ["juniper", "otis", "willow", "kiki"]);
});

test("castSheetPrompt includes character name, look and shared STYLE", () => {
  const prompt = castSheetPrompt(CAST.juniper);
  assert.ok(prompt.includes(CAST.juniper.name));
  assert.ok(prompt.includes(CAST.juniper.look));
  assert.ok(prompt.includes(STYLE));
});
