import { test } from "node:test";
import assert from "node:assert/strict";
import { ai, localShim } from "../src/local.js";

const captureFetch = (responder) => {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    let body = null;
    try { body = init.body ? JSON.parse(init.body) : null; } catch { body = init.body; }
    calls.push({ url: String(url), init, body });
    return responder(String(url), init);
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
};

const ndjson = (chunks) =>
  new Response(
    chunks.map((c) => JSON.stringify({ message: { role: "assistant", content: c }, done: false })).join("\n") +
      "\n" + JSON.stringify({ done: true }) + "\n"
  );

test("ai(env): returns env.AI by default, the local shim only when AI_PROVIDER=local", () => {
  const fake = { run: () => "cloud" };
  assert.equal(ai({ AI: fake }), fake);
  const shim = ai({ AI: fake, AI_PROVIDER: "local" });
  assert.notEqual(shim, fake);
  assert.equal(typeof shim.run, "function");
});

test("local shim: chat goes to Ollama with think:false, format:json, num_ctx and returns {response}", async () => {
  const { calls, restore } = captureFetch(() => ndjson(['{"ok":', "true}"]));
  try {
    const out = await localShim({}).run("qwen3:8b", {
      messages: [{ role: "system", content: "sys" }, { role: "user", content: "ask" }],
      max_tokens: 8000,
      temperature: 0.8,
      response_format: { type: "json_object" },
    });
    assert.deepEqual(out, { response: '{"ok":true}' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://127.0.0.1:11434/api/chat");
    assert.equal(calls[0].body.stream, true);
    assert.equal(calls[0].body.think, false);
    assert.equal(calls[0].body.format, "json");
    assert.equal(calls[0].body.options.num_ctx, 8192);
    assert.equal(calls[0].body.options.num_predict, 8000);
    assert.equal(calls[0].body.options.temperature, 0.8);
    assert.equal(calls[0].body.keep_alive, 0);
    assert.equal(calls[0].body.messages[0].role, "system");
  } finally { restore(); }
});

test("local shim: vision messages carry raw base64 images to Ollama", async () => {
  const img = Buffer.from([1, 2, 3, 4]).toString("base64");
  const { calls, restore } = captureFetch(() => ndjson(['{"description":"a fox"}']));
  try {
    const out = await localShim({}).run("qwen3-vl:4b", {
      messages: [{ role: "user", content: [
        { type: "text", text: "describe" },
        { type: "image_url", image_url: { url: `data:image/png;base64,${img}` } },
      ] }],
      max_tokens: 300,
      temperature: 0,
    });
    assert.deepEqual(out, { response: '{"description":"a fox"}' });
    assert.equal(calls[0].body.messages[0].content, "/no_think\ndescribe");
    assert.deepEqual(calls[0].body.messages[0].images, [img]);
    assert.equal(calls[0].body.options.num_predict, 1500); // max_tokens 300 + 1200 vision headroom for hidden thinking
    assert.equal(calls[0].body.format, undefined); // no response_format -> no forced JSON
  } finally { restore(); }
});

test("local shim: pictures go to the studio server and come back as base64", async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const { calls, restore } = captureFetch(() => new Response(png, { status: 200 }));
  try {
    const out = await localShim({}).run("local/z-image", { prompt: "a fox", size: "1024x1024", quality: "medium", output_format: "jpeg" });
    assert.equal(calls[0].url, "http://127.0.0.1:8001/image");
    assert.deepEqual(calls[0].body, { prompt: "a fox", width: 1024, height: 1024, seed: null });
    assert.deepEqual([...Buffer.from(out.image, "base64")], [...png]);
  } finally { restore(); }
});

test("local shim: FLUX multipart calls are parsed and forwarded to the studio server", async () => {
  const fd = new FormData();
  fd.append("prompt", "character reference sheet");
  fd.append("width", "512");
  fd.append("height", "512");
  fd.append("seed", "42");
  const req = new Response(fd);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  const { calls, restore } = captureFetch(() => new Response(png, { status: 200 }));
  try {
    const out = await localShim({}).run("@cf/black-forest-labs/flux-2-klein-4b", {
      multipart: { body: req.body, contentType: req.headers.get("content-type") },
    });
    assert.equal(calls[0].url, "http://127.0.0.1:8001/image");
    assert.equal(calls[0].body.prompt, "character reference sheet");
    assert.equal(calls[0].body.width, 512);
    assert.equal(calls[0].body.height, 512);
    assert.equal(calls[0].body.seed, 42);
    assert.ok(out.image);
  } finally { restore(); }
});

test("local shim: prompts longer than the studio limit are clipped, head and style tail kept", async () => {
  const long = "A".repeat(2500) + "MIDDLE" + "B".repeat(2500) + " STYLE TAIL";
  const { calls, restore } = captureFetch(() => new Response(new Uint8Array([1]), { status: 200 }));
  try {
    await localShim({}).run("local/z-image", { prompt: long, size: "1024x1024" });
    const p = calls[0].body.prompt;
    assert.ok(p.length <= 4000, `clipped length ${p.length}`);
    assert.ok(p.startsWith("AAAA"));
    assert.ok(p.endsWith("STYLE TAIL"));
    assert.ok(p.includes(" ... "));
  } finally { restore(); }
});

test("local shim: studio and ollama errors surface with status and model", async () => {
  let c = captureFetch(() => new Response("model not found", { status: 404 }));
  try {
    await assert.rejects(
      localShim({}).run("nope:1b", { messages: [{ role: "user", content: "hi" }] }),
      /Ollama \/api\/chat 404 for nope:1b/
    );
  } finally { c.restore(); }
  c = captureFetch(() => new Response("bad prompt", { status: 422 }));
  try {
    await assert.rejects(
      localShim({}).run("local/z-image", { prompt: "x", size: "1024x1024" }),
      /local studio \/image 422/
    );
  } finally { c.restore(); }
});

test("local shim: NDJSON stream errors and unsupported input are rejected", async () => {
  const errStream = new Response('{"error":"out of memory"}\n');
  const c = captureFetch(() => errStream);
  try {
    await assert.rejects(
      localShim({}).run("qwen3:8b", { messages: [{ role: "user", content: "hi" }] }),
      /out of memory/
    );
  } finally { c.restore(); }
  await assert.rejects(localShim({}).run("mystery", { foo: 1 }), /unsupported input/);
});
