// Prepaid multi-book bundle codes and credit redemption.
// Zero cloudflare:* imports so Node tests can import this module directly.
import { getJson, putJson } from "./store.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 unambiguous chars (no 0/O/1/I)
const CODE_RE = /^BB-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
const YEAR_MS = 365 * 24 * 3600 * 1000;

export function generateBundleCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let p1 = "";
  let p2 = "";
  for (let i = 0; i < 4; i++) p1 += ALPHABET[bytes[i] & 31];
  for (let i = 4; i < 8; i++) p2 += ALPHABET[bytes[i] & 31];
  return `BB-${p1}-${p2}`;
}

export function normaliseCode(s) {
  if (typeof s !== "string") return null;
  const c = s.trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}

async function codeExists(env, code) {
  const key = `credits/${code}.json`;
  if (typeof env.BOOKS.head === "function") return Boolean(await env.BOOKS.head(key));
  return Boolean(await env.BOOKS.get(key));
}

async function generateUniqueCode(env) {
  for (let i = 0; i < 16; i++) {
    const code = generateBundleCode();
    if (!(await codeExists(env, code))) return code;
  }
  throw new Error("Could not generate a unique bundle code");
}

// Idempotently mints prepaid credits for a paid multi-book bundle order.
export async function ensureBundleCredits(env, orderId, order) {
  const bookCount = Number(order?.bookCount || 1);
  if (bookCount <= 1) return null;

  const existing = await getJson(env, `orders/${orderId}/bundle.json`);
  if (existing?.code) {
    const credit = await getJson(env, `credits/${existing.code}.json`);
    return {
      code: existing.code,
      total: existing.total,
      remaining: credit ? credit.remaining : existing.total,
      expiresAt: existing.expiresAt,
    };
  }

  const total = bookCount - 1;
  const code = await generateUniqueCode(env);
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + YEAR_MS).toISOString();

  await putJson(env, `credits/${code}.json`, {
    code,
    sourceOrderId: orderId,
    market: order.market || "EU",
    total,
    remaining: total,
    usedBy: [],
    createdAt,
    expiresAt,
  });
  await putJson(env, `orders/${orderId}/bundle.json`, {
    code,
    total,
    expiresAt,
  });

  return { code, total, remaining: total, expiresAt };
}

export async function getBundleCredit(env, rawCode) {
  const code = normaliseCode(rawCode);
  if (!code) {
    return { valid: false, code: null, remaining: 0, total: 0, expiresAt: null, error: "Invalid code format. Expected BB-XXXX-XXXX." };
  }
  const doc = await getJson(env, `credits/${code}.json`);
  if (!doc) {
    return { valid: false, code, remaining: 0, total: 0, expiresAt: null, error: "Code not found." };
  }
  if (doc.expiresAt && Date.parse(doc.expiresAt) <= Date.now()) {
    return { valid: false, code, remaining: doc.remaining || 0, total: doc.total || 0, expiresAt: doc.expiresAt, error: "This code has expired." };
  }
  if (!(doc.remaining > 0)) {
    return { valid: false, code, remaining: 0, total: doc.total || 0, expiresAt: doc.expiresAt || null, error: "All books on this code have already been used." };
  }
  return {
    valid: true,
    code,
    remaining: doc.remaining,
    total: doc.total,
    expiresAt: doc.expiresAt || null,
  };
}

export async function redeemBundleCredit(env, rawCode, newOrderId) {
  const code = normaliseCode(rawCode);
  if (!code) return { ok: false, error: "Invalid code format. Expected BB-XXXX-XXXX." };
  const doc = await getJson(env, `credits/${code}.json`);
  if (!doc) return { ok: false, error: "Code not found." };
  if (doc.expiresAt && Date.parse(doc.expiresAt) <= Date.now()) {
    return { ok: false, error: "This code has expired." };
  }
  const usedBy = Array.isArray(doc.usedBy) ? [...doc.usedBy] : [];
  if (usedBy.includes(newOrderId)) {
    return { ok: false, error: "This order has already redeemed a credit." };
  }
  if (!(doc.remaining > 0)) {
    return { ok: false, error: "All books on this code have already been used." };
  }
  const remaining = doc.remaining - 1;
  usedBy.push(newOrderId);
  await putJson(env, `credits/${code}.json`, {
    ...doc,
    remaining,
    usedBy,
  });
  return { ok: true, code, remaining, total: doc.total };
}

// Restores a single credit if book workflow launch fails after redemption.
export async function refundBundleCredit(env, rawCode, orderId) {
  const code = normaliseCode(rawCode);
  if (!code) return false;
  const doc = await getJson(env, `credits/${code}.json`);
  if (!doc) return false;
  const usedBy = Array.isArray(doc.usedBy) ? doc.usedBy : [];
  if (!usedBy.includes(orderId)) return false;
  const nextUsedBy = usedBy.filter((id) => id !== orderId);
  const remaining = Math.min(doc.total || 0, (doc.remaining || 0) + 1);
  await putJson(env, `credits/${code}.json`, {
    ...doc,
    remaining,
    usedBy: nextUsedBy,
  });
  return true;
}

// Mints a complimentary credit code for creator outreach or gifting (admin-only).
export async function createAdminCredit(env, count, note = "") {
  const total = Math.max(1, Math.min(10, Math.floor(Number(count) || 3)));
  const code = await generateUniqueCode(env);
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + YEAR_MS).toISOString();
  const cleanNote = String(note || "").replace(/\s+/g, " ").trim().slice(0, 120);

  await putJson(env, `credits/${code}.json`, {
    code,
    sourceOrderId: "admin-grant",
    market: "PL",
    total,
    remaining: total,
    usedBy: [],
    note: cleanNote,
    createdAt,
    expiresAt,
  });

  return { code, total, remaining: total, note: cleanNote, expiresAt };
}
