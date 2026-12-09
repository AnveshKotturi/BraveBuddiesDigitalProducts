// Local AI provider (free): the single seam for model calls.
// Default: Workers AI via env.AI (unchanged). With AI_PROVIDER=local everything runs on the laptop:
//   text + vision -> Ollama (http://127.0.0.1:11434), pictures -> the studio server (http://127.0.0.1:8001, Z-Image Turbo).
// Nothing here can spend money. Z-Image takes no reference pictures, so local runs drop refs (quality trade-off).
// No cloudflare:* imports, so plain Node can run it (tools/local-run + tests).
const DEFAULT_OLLAMA = "http://127.0.0.1:11434";
const DEFAULT_STUDIO = "http://127.0.0.1:8001";
const MAX_STUDIO_PROMPT = 4000; // studio_server.py: prompt max_length=4000

export function ai(env) {
  return env?.AI_PROVIDER === "local" ? localShim(env) : env?.AI;
}

export function localShim(env = {}) {
  const ollama = String(env.LOCAL_OLLAMA_URL || DEFAULT_OLLAMA).replace(/\/+$/, "");
  const studio = String(env.LOCAL_STUDIO_URL || DEFAULT_STUDIO).replace(/\/+$/, "");
  const numCtx = Number(env.LOCAL_NUM_CTX || 8192);
  const keepAlive = env.LOCAL_KEEP_ALIVE ?? 0;
  const log = env.LOCAL_LOG ? (...a) => console.log("[local-ai]", ...a) : () => {};

  const image = async (prompt, width, height, seed) => {
    const body = { prompt: clipPrompt(String(prompt || "")), width, height, seed: Number.isFinite(seed) ? seed : null };
    const t0 = Date.now();
    log(`image ${body.width}x${body.height} seed=${body.seed} via studio`);
    const r = await fetch(`${studio}/image`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`local studio /image ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!bytes.length) throw new Error("local studio /image returned an empty picture");
    log(`image done in ${((Date.now() - t0) / 1000).toFixed(0)}s (${bytes.length} bytes)`);
    return { image: b64(bytes) };
  };

  return {
    async run(model, input) {
      if (input && input.multipart) {
        // FLUX-style call: the workflow passes a FormData stream; parse it and forward to Z-Image.
        const fd = await new Response(input.multipart.body, {
          headers: { "content-type": input.multipart.contentType || "multipart/form-data" },
        }).formData();
        const width = clampDim(fd.get("width"), 1024);
        const height = clampDim(fd.get("height"), 1024);
        const seed = Number(fd.get("seed"));
        return image(fd.get("prompt"), width, height, Number.isFinite(seed) ? seed : null);
      }
      if (input && Array.isArray(input.messages)) return chat(env, ollama, model, input, numCtx, keepAlive, log);
      if (input && typeof input.prompt === "string") {
        // GPT-Image-style call: {prompt, size, quality, images[]}. Refs are ignored (Z-Image has none).
        const [width, height] = parseSize(input.size);
        return image(input.prompt, width, height, null);
      }
      throw new Error(`local provider: unsupported input for ${model}`);
    },
  };
}

async function chat(env, ollama, model, input, numCtx, keepAlive, log) {
  const messages = toOllamaMessages(input.messages);
  // qwen3-vl:4b ignores think:false and spends hidden thinking first, so /no_think trims it and extra
  // num_predict headroom keeps the real answer from being cut off (done_reason "length"). Text models respect think:false.
  const vision = messages.some((m) => Array.isArray(m.images) && m.images.length);
  if (vision) for (const m of messages) if (m.images && !m.content.startsWith("/no_think")) m.content = "/no_think\n" + m.content;
  const maxTokens = Number.isFinite(input.max_tokens) ? input.max_tokens : 2000;
  const body = {
    model,
    messages,
    stream: true, // streaming keeps slow generations alive on every runtime's fetch timeouts
    think: false,
    options: {
      temperature: Number.isFinite(input.temperature) ? input.temperature : 0.7,
      num_ctx: numCtx,
      num_predict: maxTokens + (vision ? 1200 : 0),
    },
    keep_alive: keepAlive,
  };
  if (input.response_format?.type === "json_object") body.format = "json";
  const t0 = Date.now();
  log(`chat ${model} (${messages.length} msg${messages.some((m) => m.images) ? ", vision" : ""})`);
  const r = await fetch(`${ollama}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Ollama /api/chat ${r.status} for ${model}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
  const text = await readNdjson(r);
  log(`chat ${model} done in ${((Date.now() - t0) / 1000).toFixed(0)}s (${text.length} chars)`);
  return { response: text };
}

// Convert Workers-AI-style messages to Ollama's shape: content string + images[] (raw base64).
function toOllamaMessages(messages) {
  const out = [];
  for (const m of messages || []) {
    const role = m?.role === "assistant" || m?.role === "system" ? m.role : "user";
    if (typeof m?.content === "string") {
      out.push({ role, content: m.content });
      continue;
    }
    if (Array.isArray(m?.content)) {
      let text = "";
      const images = [];
      for (const part of m.content) {
        if (part?.type === "text" && typeof part.text === "string") text += (text ? "\n" : "") + part.text;
        else if (part?.type === "image_url") {
          const url = String(part.image_url?.url || "");
          if (url.startsWith("data:")) {
            const comma = url.indexOf(",");
            if (comma >= 0) images.push(url.slice(comma + 1));
          }
        }
      }
      const msg = { role, content: text || "(see image)" };
      if (images.length) msg.images = images;
      out.push(msg);
    }
  }
  return out;
}

// Read Ollama's NDJSON stream and concatenate message.content chunks.
async function readNdjson(r) {
  if (!r.body) {
    const j = await r.json().catch(() => null);
    return j?.message?.content || j?.response || "";
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let out = "";
  const take = (line) => {
    const s = line.trim();
    if (!s) return;
    let j;
    try { j = JSON.parse(s); } catch { return; }
    if (j.error) throw new Error(String(j.error));
    if (typeof j.message?.content === "string") out += j.message.content;
    else if (typeof j.response === "string") out += j.response;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      take(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
    }
  }
  take(buf);
  return out;
}

const clampDim = (raw, fallback) => {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 256 && n <= 2048 ? n : fallback;
};

const parseSize = (size) => {
  const m = String(size || "").match(/^(\d+)\s*x\s*(\d+)$/);
  return m ? [clampDim(m[1], 1024), clampDim(m[2], 1024)] : [1024, 1024];
};

// studio_server.py caps prompts at 4000 chars; keep the head and the style tail.
function clipPrompt(p) {
  return p.length <= MAX_STUDIO_PROMPT - 100 ? p : p.slice(0, 2900) + " ... " + p.slice(-950);
}

function b64(u) {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
