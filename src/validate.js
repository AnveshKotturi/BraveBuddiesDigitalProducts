import { WORRIES } from "./cast.js";
import { MARKETS, BUNDLES } from "./pricing.js";

export const SKIN = ["light", "fair", "medium", "olive", "brown", "dark brown"];
export const HAIR_COLOUR = ["blonde", "light brown", "dark brown", "black", "red", "ginger"];
export const HAIR_STYLE = ["short", "long", "curly", "braids", "buzz cut", "ponytail"];
export const PRONOUNS = { she: "she/her", he: "he/him", they: "they/them" };

const BLOCK = /(sex|porn|nude|naked|kill|blood|gun|weapon|drug|suicide|nazi|hate)/i;
const UTM_KEYS = ["source", "medium", "campaign", "content"];

function clean(s, max) {
  return String(s ?? "")
    .replace(/[<>{}\[\]\\`$]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function cleanUtm(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  let count = 0;
  for (const k of UTM_KEYS) {
    const v = raw[k];
    if (typeof v !== "string" && typeof v !== "number") continue;
    const c = String(v).trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
    if (c) {
      out[k] = c;
      count++;
    }
  }
  return count > 0 ? out : null;
}

// Returns { ok: true, order } or { ok: false, error }
export function validateOrder(body) {
  const name = clean(body.childName, 20);
  if (!/^[\p{L}][\p{L}' -]{0,19}$/u.test(name)) return { ok: false, error: "Please enter the child's first name (letters only)." };
  const age = parseInt(body.age, 10);
  if (!(age >= 3 && age <= 8)) return { ok: false, error: "Age must be between 3 and 8." };
  if (!PRONOUNS[body.pronoun]) return { ok: false, error: "Please choose how the story should refer to your child." };
  if (!WORRIES[body.worry]) return { ok: false, error: "Please choose what the story should help with." };
  const favourites = (Array.isArray(body.favourites) ? body.favourites : [])
    .map((f) => clean(f, 40))
    .filter(Boolean)
    .slice(0, 3);
  const dedication = clean(body.dedication, 140);
  const all = [name, ...favourites, dedication].join(" ");
  if (BLOCK.test(all)) return { ok: false, error: "Some of the text can't be used in a children's book. Please change it." };
  const appearance = {
    skin: SKIN.includes(body.skin) ? body.skin : "medium",
    hairColour: HAIR_COLOUR.includes(body.hairColour) ? body.hairColour : "dark brown",
    hairStyle: HAIR_STYLE.includes(body.hairStyle) ? body.hairStyle : "short",
    glasses: body.glasses === true || body.glasses === "yes",
  };
  const market = MARKETS[body.market] ? body.market : "EU";
  const hasBundle = body.bundle !== undefined && body.bundle !== null && body.bundle !== "";
  if (hasBundle && !BUNDLES[body.bundle]) {
    return { ok: false, error: "Please choose a valid bundle option." };
  }
  const bundle = hasBundle ? body.bundle : "single";
  const utm = cleanUtm(body.utm);
  if (body.consent !== true) return { ok: false, error: "Please tick the box to confirm instant delivery." };
  return {
    ok: true,
    order: { childName: name, age, pronoun: body.pronoun, worry: body.worry, favourites, dedication, appearance, market, bundle, utm },
  };
}
