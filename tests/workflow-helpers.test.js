import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

// Pure workflow helpers live in ../src/workflow-helpers.js (zero cloudflare:* imports), exported by @pipeline:
//   parseJson(text), extractAnswer(r), normaliseCharKeys(list, text), driftDiffs(differences)
const HELPERS_URL = new URL("../src/workflow-helpers.js", import.meta.url);
const hasHelpersFile = existsSync(HELPERS_URL);
const H = hasHelpersFile ? await import(HELPERS_URL.href) : {};

const skipHelper = (fn) =>
  !hasHelpersFile
    ? "pending swarm/pipeline: src/workflow-helpers.js not yet merged"
    : typeof H[fn] !== "function"
      ? `pending swarm/pipeline: ${fn} not exported from src/workflow-helpers.js`
      : false;

test("parseJson: parses plain JSON, markdown fences, <think> blocks and surrounding prose", { skip: skipHelper("parseJson") }, () => {
  assert.deepEqual(H.parseJson('{"approved":true}'), { approved: true });
  assert.deepEqual(H.parseJson('```json\n{"approved":true,"items":[1,2]}\n```'), { approved: true, items: [1, 2] });
  assert.deepEqual(H.parseJson('<think>Let me check {"draft":1} carefully</think>\n{"approved":false}'), { approved: false });
  assert.deepEqual(H.parseJson('Sure, here is the JSON:\n{"pass":true,"problems":[]}\nHope that helps!'), {
    pass: true,
    problems: [],
  });
});

test("parseJson: throws on non-JSON input", { skip: skipHelper("parseJson") }, () => {
  assert.throws(() => H.parseJson("definitely not json"));
});

test("extractAnswer: unwraps string, Workers AI response and ChatCompletions choices", { skip: skipHelper("extractAnswer") }, () => {
  assert.equal(H.extractAnswer('{"pass":true}'), '{"pass":true}');
  assert.equal(H.extractAnswer({ response: '{"pass":true}', usage: { total_tokens: 12 } }), '{"pass":true}');
  assert.equal(
    H.extractAnswer({ choices: [{ message: { content: '{"approved":true}' } }], usage: { total_tokens: 42 } }),
    '{"approved":true}'
  );
  const direct = H.extractAnswer({ approved: true, notes: [] });
  assert.deepEqual(direct, { approved: true, notes: [] });
});

test("extractAnswer: never returns the raw response envelope when content is null or missing", { skip: skipHelper("extractAnswer") }, () => {
  for (const env of [
    { choices: [{ message: { content: null, reasoning_content: "thinking..." } }], id: "chatcmpl-1", usage: { total_tokens: 900 } },
    { choices: [], id: "chatcmpl-2", usage: { total_tokens: 10 } },
    { response: null, usage: { total_tokens: 10 } },
    null,
    undefined,
  ]) {
    const out = H.extractAnswer(env);
    assert.ok(!out, `expected falsy for empty envelope, got ${JSON.stringify(out)}`);
  }
});

test("normaliseCharKeys: matches CAST by key/name/first word case-insensitively and merges buddies named in page text", { skip: skipHelper("normaliseCharKeys") }, () => {
  const keys = H.normaliseCharKeys(["JUNIPER", "Otis the owl", "Grandpa Willow", "UnknownHero"], "Juniper and Luna waved to Pepper.");
  assert.ok(Array.isArray(keys));
  for (const expected of ["juniper", "otis", "willow", "luna", "pepper"]) {
    assert.ok(keys.includes(expected), `missing expected cast key "${expected}" in ${JSON.stringify(keys)}`);
  }
  assert.ok(!keys.includes("UnknownHero") && !keys.includes("unknownhero"));
  assert.equal(new Set(keys).size, keys.length, "keys should be deduplicated");
});

test("driftDiffs: keeps real visual differences and filters match/same/consistent non-differences", { skip: skipHelper("driftDiffs") }, () => {
  assert.deepEqual(H.driftDiffs([]), []);
  assert.deepEqual(H.driftDiffs(null), []);
  const mixed = [
    { item: "hair", expected: "ginger", seen: "matches description, same ginger hair" },
    { item: "glasses", expected: "round glasses", seen: "consistent with reference" },
    { item: "jumper", expected: "blue jumper", seen: "bright red hoodie instead of blue jumper" },
  ];
  const real = H.driftDiffs(mixed);
  assert.equal(real.length, 1);
});

test("repairToolkit: keeps well-shaped tips, salvages wrong-key titles, falls back when empty", { skip: skipHelper("repairToolkit") }, () => {
  assert.deepEqual(
    H.repairToolkit([
      { title: "Count the stars", line: "Try counting." },
      { " ": "Follow the light", line: "Follow a lamp." },
      { title: "", line: "" },
      { title: "Extra", line: "Fourth item" },
    ]),
    [
      { title: "Count the stars", line: "Try counting." },
      { title: "Follow the light", line: "Follow a lamp." },
      { title: "Extra", line: "Fourth item" },
    ]
  );
  assert.deepEqual(H.repairToolkit(null, [{ title: "Breathe", line: "Slowly." }]), [{ title: "Breathe", line: "Slowly." }]);
  assert.deepEqual(H.repairToolkit([]), []);
  assert.deepEqual(H.repairToolkit([{ title: "only" }]), []);
});
