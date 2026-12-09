// Pure helpers for BookWorkflow (kept free of cloudflare:* imports so Node tests can import them directly).
import { CAST } from "./cast.js";

export function coerceArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

export function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Strip <think>...</think> (including truncated/orphan blocks) before parsing JSON.
export function parseJson(text) {
  if (typeof text !== "string") throw new SyntaxError("Expected JSON string");
  const clean = text
    .replace(/<think\b[^>]*>[\s\S]*?(?:<\/think>|$)/gi, "")
    .replace(/^[\s\S]*?<\/think>/i, "")
    .trim()
    .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1")
    .trim();
  if (!clean) throw new SyntaxError("Empty JSON input");
  try {
    return JSON.parse(clean);
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start === -1 || end <= start) throw new SyntaxError("No JSON object found");
    return JSON.parse(clean.slice(start, end + 1));
  }
}

// Extract the model's answer as a non-empty string or a plain object — never the raw response envelope.
export function extractAnswer(r) {
  if (typeof r === "string") return r.trim() ? r : null;
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const isEnvelope =
    "response" in r ||
    "choices" in r ||
    "result" in r ||
    "usage" in r ||
    "tool_calls" in r ||
    r.object === "chat.completion";
  if (isEnvelope) {
    let v =
      r.response ??
      r.result?.response ??
      r.choices?.[0]?.message?.content ??
      r.result?.choices?.[0]?.message?.content;
    if (Array.isArray(v)) {
      v = v.map((p) => (typeof p === "string" ? p : typeof p?.text === "string" ? p.text : "")).join("");
    }
    if (typeof v === "string") return v.trim() ? v : null;
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
    return null;
  }
  return Object.keys(r).length ? r : null;
}

function matchCastKey(raw, cast = CAST) {
  const t = String(raw ?? "").trim().toLowerCase();
  if (!t) return null;
  if (Object.prototype.hasOwnProperty.call(cast, t)) return t;
  const first = t.split(/[^a-z0-9]+/).filter(Boolean)[0];
  for (const [k, c] of Object.entries(cast)) {
    const name = String(c?.name ?? "").trim().toLowerCase();
    const nameFirst = name.split(/[^a-z0-9]+/).filter(Boolean)[0];
    if (t === name || (first && (first === k.toLowerCase() || first === nameFirst))) return k;
  }
  return null;
}

// Normalise AI character keys case-insensitively (by key, full name or first word) and merge buddies named in page text.
export function normaliseCharKeys(list, text = "", cast = CAST) {
  const out = [];
  const add = (k) => {
    if (k && Object.prototype.hasOwnProperty.call(cast, k) && !out.includes(k)) out.push(k);
  };
  const items =
    typeof list === "string" ? list.split(/[,;]/) : Array.isArray(list) ? list : [];
  for (const item of items) {
    const raw = typeof item === "string" ? item : item?.key ?? item?.name ?? "";
    add(matchCastKey(raw, cast));
  }
  const body = String(text ?? "");
  if (body) {
    const hits = [];
    for (const [k, c] of Object.entries(cast)) {
      const escaped = String(c?.name ?? "")
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s+/g, "\\s+");
      if (!escaped) continue;
      const m = new RegExp(`\\b${escaped}\\b`, "i").exec(body);
      if (m) hits.push([m.index, k]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (const [, k] of hits) add(k);
  }
  return out;
}

// Keep humanized toolkit tips well-shaped: {title, line} strings only.
// Some models put the title under a wrong key ({" ": "Follow the light"}), so salvage any other string value.
export function repairToolkit(raw, fallback = []) {
  const items = (Array.isArray(raw) ? raw : [])
    .map((t) => {
      const title = String(t?.title ?? t?.name ?? "").trim();
      const line = String(t?.line ?? t?.text ?? "").trim();
      const extra = !title && line ? Object.values(t || {}).find((v) => typeof v === "string" && v.trim() && v !== line) : "";
      return { title: title || String(extra || "").trim(), line };
    })
    .filter((t) => t.title && t.line)
    .slice(0, 3);
  if (items.length) return items;
  return (Array.isArray(fallback) ? fallback : [])
    .map((t) => ({ title: String(t?.title ?? "").trim(), line: String(t?.line ?? "").trim() }))
    .filter((t) => t.title && t.line)
    .slice(0, 3);
}

const PLACEHOLDER_RE =
  /^(none|n\/a|na|null|nothing|no\s+differences?(\s+found)?|all\s+(items?\s+)?(match(es)?|same|consistent|correct)|ok|good)\.?$/i;
const SAME_RE =
  /\b(match(es|ed|ing)?|same|consistent|identical|unchanged|correct|accurate|as\s+(described|expected))\b/i;
const DIFF_RE =
  /\b(not|no|n't|never|mismatch(es|ed)?|inconsistent|differ(s|ent|ence|ently)?|instead|rather\s+than|wrong|missing|absent|lack(s|ing)?|added|extra|chang(ed|es)|opposite|unlike)\b/i;
const ABSENT_RE = /^(none|nothing|no\b|without\b|absent\b)/i;

const normVal = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\b(a|an|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function isSameText(s) {
  const t = String(s ?? "").trim();
  if (!t || PLACEHOLDER_RE.test(t)) return true;
  return SAME_RE.test(t) && !DIFF_RE.test(t);
}

// Keep only book-check difference entries that genuinely describe a visual difference.
export function driftDiffs(differences) {
  const list = Array.isArray(differences)
    ? differences
    : coerceArray(differences?.differences ?? differences);
  return list.filter((d) => {
    if (typeof d === "string") return !isSameText(d);
    if (!d || typeof d !== "object") return false;
    const item = String(d.item ?? "").trim();
    const exp = String(d.expected ?? "").trim();
    const seen = String(d.seen ?? "").trim();
    if (item && PLACEHOLDER_RE.test(item)) return false;
    if (!exp && !seen) {
      const fallback = item || Object.values(d).filter((v) => typeof v === "string").join(" ");
      return !isSameText(fallback);
    }
    if (!seen || /^(n\/a|na|null|unknown)\.?$/i.test(seen)) return false;
    const nExp = normVal(exp);
    const nSeen = normVal(seen);
    if (nExp && nExp === nSeen) return false;
    if (exp && ABSENT_RE.test(exp) && ABSENT_RE.test(seen)) return false;
    if (SAME_RE.test(seen) && !DIFF_RE.test(seen)) return false;
    return true;
  });
}
