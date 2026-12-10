// Durable book maker: each step is retried on its own, so one failed picture doesn't restart the book.
import { WorkflowEntrypoint } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { CAST, WORRIES, STYLE, castFor, castSheetPrompt } from "./cast.js";
import { PRONOUNS } from "./validate.js";
import { buildPdf } from "./pdf.js";
import { getJson, putJson } from "./store.js";
import {
  parseJson,
  extractAnswer,
  normaliseCharKeys,
  driftDiffs,
  repairToolkit,
  coerceArray,
  escapeHtml,
} from "./workflow-helpers.js";
import { ai } from "./local.js";

export { parseJson, extractAnswer, normaliseCharKeys, driftDiffs, repairToolkit, coerceArray, escapeHtml };

const PAGES = 12;
const DEFAULT_FLUX_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const HUMANIZE =
  "Write like a real picture-book author reading aloud to one child, not like an AI. Rules: " +
  "concrete, specific details from this child's world; vary sentence length; natural dialogue with contractions; small funny or odd moments. " +
  "Never state the lesson ('Maya learned that...', 'and that was okay', 'she realised...'); show it through what she does. " +
  "No 'not X but Y' contrasts, no lists of three, no dramatic one-line fragments, no em or en dashes, no repeated sentence openings. " +
  "Avoid these words: magical, journey, embark, gently (more than once), softly (more than once), whispered (more than once), suddenly, " +
  "heart (figurative), warmth, sense of, realised, vibrant, tapestry, testament, delve, crucial. " +
  "Don't open the book with the place name or the child's age.";

const RETRY = { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" }, timeout: "5 minutes" };
const LONG = { ...RETRY, timeout: "15 minutes" };

const splitModels = (spec) =>
  String(spec || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

function jsonAnswer(r) {
  const ans = extractAnswer(r);
  if (ans === null) return null;
  const j = typeof ans === "string" ? parseJson(ans) : ans;
  return j && typeof j === "object" && !Array.isArray(j) ? j : null;
}

function isFatalAiError(e) {
  const status = Number(e?.status ?? e?.statusCode ?? 0);
  if (status === 401 || status === 402 || status === 403) return true;
  const m = String(e?.message || e || "");
  return (
    /Insufficient unified billing credits/i.test(m) ||
    (/AiGatewayError/i.test(m) && /\b2021\b/.test(m)) ||
    /\b(status|http|code|error)[:\s]+(401|402|403)\b/i.test(m) ||
    /\b(401|403)\s+(Unauthorized|Forbidden)\b/i.test(m) ||
    /unauthori[sz]ed|forbidden|invalid[\s_-]*api[\s_-]*key|authentication[\s_-]*(failed|error)|account_not_authorized/i.test(m)
  );
}

function throwIfFatalAi(e) {
  if (e instanceof NonRetryableError) throw e;
  if (isFatalAiError(e)) throw new NonRetryableError(String(e?.message || e).slice(0, 300));
}

async function inChunks(count, size, fn) {
  const out = [];
  for (let s = 0; s < count; s += size) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(size, count - s) }, (_, k) => fn(s + k))
    );
    out.push(...batch);
  }
  return out;
}

function defaultCoverScene(o) {
  return `${o.childName} with the Brave Buddies in cosy Willowbrook Hollow under warm lantern light`;
}

function wordsFor(age) {
  if (age <= 4) return "25-35 words per page (about 350 words in total), very simple sentences, gentle repetition and a refrain";
  if (age <= 6) return "40-55 words per page (about 550 words in total), simple sentences, a little humour";
  return "60-75 words per page (about 800 words in total), richer vocabulary, a small mystery to solve";
}

function childLook(o) {
  const a = o.appearance || {};
  return `a ${o.age}-year-old child with ${a.skin || "warm"} skin, ${a.hairColour || "brown"} ${a.hairStyle || "soft"} hair${a.glasses ? ", round glasses" : ""}, wearing cosy star-print pyjamas`;
}

async function writeStory(env, o) {
  const cast = castFor(o.worry);
  const castText = cast.map((c) => `- ${c.key}: ${c.name} the ${c.species}. ${c.personality}.`).join("\n");
  const system =
    "You are a warm, experienced children's picture-book author. Write calm bedtime stories for ages 3-8. " +
    "Never frightening or shaming, no violence, no villains, no medical or therapy claims, no brands, no real people. " +
    "The child is the hero and solves the problem with the Buddies' help; grown-ups are loving and safe. " +
    "Show the feeling as normal and give one or two coping ideas a child can copy at bedtime, then end sleepy and safe. " +
    HUMANIZE + " " +
    "Reply with JSON only.";
  const prompt =
    `Write a ${PAGES}-page picture book as JSON: {"title": string (max 8 words, includes the child's name), ` +
    `"coverScene": string, "pages": [{"text": string, "setting": string, "scene": string, "shot": string, "mustShow": [string], "characters": [cast keys]}] x${PAGES}, "closingLine": string, ` +
    `"toolkit": [{"title": string (2-4 words), "line": string (one sentence a parent can say)}] x3 (the coping ideas used in the story)}.\n` +
    `Structure: pages 1-2 cosy setup, 3-4 the worry appears, 5-9 the Buddies help and ${o.childName} tries the ideas, 10-11 ${o.childName} is brave on their own, 12 calm and sleepy.\n` +
    `Child: ${o.childName}, age ${o.age}, pronouns ${PRONOUNS[o.pronoun]}.\n` +
    `The story helps with: ${WORRIES[o.worry]?.label || o.worry}.\n` +
    `Things ${o.childName} loves (weave in naturally): ${(o.favourites || []).join(", ") || "none given"}.\n` +
    `Setting: Willowbrook Hollow, a cosy woodland village where the Brave Buddies live.\n` +
    `Buddies to use (4-5 of them, each with a clear moment):\n${castText}\n` +
    `Character rule: no named characters are allowed beyond ${o.childName}, the listed Buddies above, and unnamed family roles (such as Mum, Dad or Grandma). Never invent extra named people, pets, classmates or creatures.\n` +
    `Length: ${wordsFor(o.age)}. Use ${o.childName}'s name often. "setting" names one real place for the page (e.g. "indoors: ${o.childName}'s bedroom", "outdoors: garden path at dusk"); everything in "scene" must physically belong there. ` +
    `Grandpa Willow is a big tree: he only appears outdoors or seen through a window, never inside. Woodland friends visit indoors only as guests (on the windowsill, on the bed); outdoor things like paths, stones, grass and trees never appear inside a room. ` +
    `"scene" is a short illustration brief (action, mood) that matches the text exactly. ` +
    `"shot" varies across pages (close-up, wide landscape, from behind, low angle, cosy interior, bird's-eye) and shows characters DOING something together, not posing. ` +
    `"mustShow" lists 1-3 concrete objects or actions from the text that the picture must contain, with where they are (e.g. "dinosaur backpack worn on ${o.childName}'s back"). Never mention an object in the text that the picture can't show. 1-3 Buddies per page.`;
  let story = null;
  let lastErr = new Error("TEXT_MODEL is empty");
  for (const model of splitModels(env.TEXT_MODEL)) {
    try {
      const r = await ai(env).run(model, {
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        max_tokens: 8000,
        temperature: 0.8,
        response_format: { type: "json_object" },
      });
      const cand = jsonAnswer(r);
      if (Array.isArray(cand?.pages) && cand.pages.length >= PAGES && cand.pages.slice(0, PAGES).every((p) => p && typeof p.text === "string" && p.text.trim())) {
        story = cand;
        break;
      }
      lastErr = new Error("story incomplete from " + model);
    } catch (e) {
      throwIfFatalAi(e);
      lastErr = e;
    }
  }
  if (!story) throw lastErr;
  story.coverScene = (typeof story.coverScene === "string" && story.coverScene.trim()) || defaultCoverScene(o);
  story.pages = story.pages.slice(0, PAGES).map((p) => ({
    ...p,
    characters: normaliseCharKeys(p.characters, p.text),
  }));
  story.cast = cast.map((c) => `${c.name} the ${c.species}`);
  const used = new Set(cast.map((c) => c.key));
  story.others = Object.entries(CAST).filter(([k]) => !used.has(k)).slice(0, 6).map(([, c]) => `${c.name} the ${c.species}`);
  return story;
}

// Third pass: an art director plans each picture from the FINAL text, so the picture shows exactly what the words say.
async function artDirect(env, story, o, castKeys) {
  const castText = castKeys.map((k) => `${k}: ${CAST[k].name} the ${CAST[k].species}`).join("; ");
  const ask =
    "You are the art director of a children's picture book. For each page below, plan ONE illustration that shows exactly the moment the words describe. " +
    "List every concrete thing the words mention that can be seen (objects, where they are, what the child is doing with hands and body, light, colours, expressions). " +
    "Hands: say exactly what each of the child's two hands is doing (e.g. \"right hand holds the T-Rex book, left hand tucks the blanket under her chin\"); at most two hand actions per picture, put any other props on the bed, floor or table instead of in hands. One moment per picture. " +
    "Do not add anything the words don't mention except natural background for the setting. Things inside a room stay plausible for that room; " +
    "Grandpa Willow is a tree and can only be outdoors or seen through a window. " +
    `The child is ${o.childName}, age ${o.age}. Buddy keys: ${castText}. ` +
    "First write a scene bible: every place used on more than one page gets ONE fixed description (layout and where things stand, key furniture or landmarks, colours, light and time of day) that every page set there must reuse exactly. " +
    "Make it concrete, with exact colours and patterns: wall colour, floor and rug, which wall the window is on, and for a bedroom the bed frame, sheets, duvet, pillow and blanket (colour and pattern) and what stands left and right of the bed. " +
    "Give each place ONE fixed viewpoint (for example \"from the doorway, bed against the back wall, window on the left\"); every page in that place keeps that side of the room and only moves closer or further. " +
    "Also list recurring props: any object that appears on more than one page (a blanket, a night light, a toy, a lantern) gets ONE fixed look (colour, pattern, size) used every time. " +
    "Give every page a time of day and light that follows the story in order (for example late afternoon, then dusk, then lamp-lit evening, then night with the night light); never jump back to daylight unless the words say so. " +
    'Return JSON: {"places": [{"id": short slug, "name": string, "layout": string, "props": string, "light": string, "view": string}], ' +
    '"props": [{"id": short slug, "name": string, "look": string}], ' +
    '"pages": [{"place": place id or "", "time": string, "props": [prop ids visible], "setting": string, "shot": string, "scene": string (one or two sentences), ' +
    '"mustShow": [3-6 short strings, each one visible detail with its position], "characters": [buddy keys visible]}]} with exactly ' +
    story.pages.length + " items, in order.\n\n" +
    story.pages.map((p, i) => `Page ${i + 1}: ${p.text}`).join("\n");
  let lastErr = new Error("artDirect failed on all models");
  for (const model of splitModels(env.TEXT_MODEL)) {
    try {
      const r = await ai(env).run(model, { messages: [{ role: "user", content: ask }], max_tokens: 6000, temperature: 0.3, response_format: { type: "json_object" } });
      const j = jsonAnswer(r);
      if (Array.isArray(j?.pages) && j.pages.length === story.pages.length && j.pages.every((x) => x && typeof x.scene === "string" && x.scene.trim())) {
        return {
          ...story,
          places: Array.isArray(j.places) ? j.places : [],
          props: Array.isArray(j.props) ? j.props : [],
          pages: story.pages.map((p, i) => ({
            ...p,
            ...j.pages[i],
            text: p.text,
            characters: normaliseCharKeys(j.pages[i].characters, p.text),
          })),
        };
      }
      lastErr = new Error("artDirect incomplete from " + model);
    } catch (e) {
      throwIfFatalAi(e);
      lastErr = e;
    }
  }
  throw lastErr;
}

// Fourth pass (text only, cheap): a second reviewer checks every brief against its words BEFORE any picture is paid for.
async function checkBriefs(env, story, _o) {
  const ask =
    "You check illustration briefs for a children's picture book before any picture is drawn. For each page, compare the brief with the words. " +
    "Fix the brief so that: the child's two hands each have one clear job (or rest naturally) and no more than two things are held; every visible thing in the words (objects, where they are, actions, hands, light, colours, expressions, who is present) is in mustShow; " +
    "nothing in the brief contradicts or goes beyond the words; the setting is physically plausible (no outdoor things growing indoors; Grandpa Willow is a tree, outdoors only or seen through a window); " +
    "only buddies the words mention are in characters. Read the pages in order and keep them logically continuous: what changed on one page stays changed on the next (a lamp switched on stays on, a toy put down stays where it was, a friend who left is not there), time only moves forward, and nobody is in two places at once. Keep good briefs unchanged. " +
    'Return JSON {"pages": [{"setting", "shot", "scene", "mustShow": [3-6 strings], "characters": [keys]}]} with exactly ' + story.pages.length + " items.\n\n" +
    story.pages
      .map((p, i) => `Page ${i + 1} WORDS: ${p.text}\nBRIEF: ${JSON.stringify({ setting: p.setting, shot: p.shot, scene: p.scene, mustShow: p.mustShow, characters: p.characters })}`)
      .join("\n\n");
  let lastErr = new Error("checkBriefs failed on all models");
  for (const model of splitModels(env.TEXT_MODEL)) {
    try {
      const r = await ai(env).run(model, { messages: [{ role: "user", content: ask }], max_tokens: 6000, temperature: 0.1, response_format: { type: "json_object" } });
      const j = jsonAnswer(r);
      if (Array.isArray(j?.pages) && j.pages.length === story.pages.length && j.pages.every((x) => x && typeof x.scene === "string" && x.scene.trim())) {
        // The checker may only fix a brief; the scene bible fields (place, time, props) stay as the art director set them.
        return {
          ...story,
          pages: story.pages.map((p, i) => ({
            ...p,
            ...j.pages[i],
            text: p.text,
            place: p.place,
            time: p.time,
            props: p.props,
            characters: normaliseCharKeys(j.pages[i].characters, p.text),
          })),
        };
      }
      lastErr = new Error("checkBriefs incomplete from " + model);
    } catch (e) {
      throwIfFatalAi(e);
      lastErr = e;
    }
  }
  throw lastErr;
}

// Scene bible fallback: if the art director gave no places, group pages by their setting text.
function placesFor(story) {
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const places = (story.places || []).filter((x) => x && x.id);
  if (places.length) return { places, pages: story.pages };
  const count = {};
  for (const p of story.pages) if (p.setting) count[slug(p.setting)] = (count[slug(p.setting)] || 0) + 1;
  const made = {};
  const pages = story.pages.map((p) => {
    const id = p.setting ? slug(p.setting) : "";
    if (!id || count[id] < 2) return p;
    made[id] ||= { id, name: p.setting, layout: "", props: "", light: "" };
    return { ...p, place: id };
  });
  return { places: Object.values(made), pages };
}

// Second pass: an editor rewrites only the words, keeping every fact and visible object.
async function humanizeStory(env, story, o) {
  const draft = { title: story.title, pages: story.pages.map((p) => p.text), closingLine: story.closingLine, toolkit: story.toolkit };
  const ask =
    "You are the editor of a children's picture book. Rewrite the text below so it sounds like a real author wrote it. " + HUMANIZE +
    ` Keep every event, name, object and the order of pages; do not introduce any new named characters beyond ${o.childName}, the existing Buddies and unnamed family roles; keep each page about the same length; the child is ${o.childName}, age ${o.age}. ` +
    "Return JSON with exactly the same shape: {title, pages: [string], closingLine, toolkit: [{title, line}]}.\n\n" + JSON.stringify(draft);
  let lastErr = new Error("humanizeStory failed on all models");
  for (const model of splitModels(env.TEXT_MODEL)) {
    try {
      const r = await ai(env).run(model, { messages: [{ role: "user", content: ask }], max_tokens: 6000, temperature: 0.7, response_format: { type: "json_object" } });
      const j = jsonAnswer(r);
      if (Array.isArray(j?.pages) && j.pages.length === story.pages.length && j.pages.every((x) => typeof x === "string" && x.length > 20)) {
        const clean = (x) => String(x).replace(/\s*[\u2013\u2014]\s*/g, ", ");
        return {
          ...story,
          title: clean(j.title || story.title),
          closingLine: clean(j.closingLine || story.closingLine),
          toolkit: repairToolkit(j.toolkit, repairToolkit(story.toolkit)),
          pages: story.pages.map((p, i) => {
            const text = clean(j.pages[i]);
            return { ...p, text, characters: normaliseCharKeys(p.characters, text) };
          }),
        };
      }
      lastErr = new Error("humanizeStory incomplete from " + model);
    } catch (e) {
      throwIfFatalAi(e);
      lastErr = e;
    }
  }
  throw lastErr;
}

const ANATOMY =
  "Anatomically correct: every person has exactly two arms, two hands with five fingers each, two legs; animals have the right number of legs; " +
  "no extra or missing limbs, no duplicated characters, no merged bodies, no text or letters.";

const b64 = (u) => {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

const mimeOf = (u) => (u[0] === 0x89 && u[1] === 0x50 ? "image/png" : "image/jpeg");
const dataUri = (u) => `data:${mimeOf(u)};base64,${b64(u)}`;

// One text call that must answer JSON matching `accept`; returns the parsed object or null.
async function askText(env, ask, max_tokens = 2000, accept = null) {
  for (const model of splitModels(env.TEXT_MODEL)) {
    try {
      const r = await ai(env).run(model, { messages: [{ role: "user", content: ask }], max_tokens, temperature: 0, response_format: { type: "json_object" } });
      const j = jsonAnswer(r);
      if (j && (accept ? accept(j) : Object.keys(j).length > 0)) return j;
    } catch (e) {
      throwIfFatalAi(e);
    }
  }
  return null;
}

// One vision call that must answer JSON matching `accept`; returns the parsed object or null.
async function askVision(env, ask, img, max_tokens = 400, accept = null) {
  if (!img) return null;
  for (const model of splitModels(env.VISION_MODEL)) {
    try {
      const r = await ai(env).run(model, {
        messages: [{ role: "user", content: [{ type: "text", text: ask }, { type: "image_url", image_url: { url: dataUri(img) } }] }],
        max_tokens,
        temperature: 0,
      });
      const j = jsonAnswer(r);
      if (j && (accept ? accept(j) : Object.keys(j).length > 0)) return j;
    } catch (e) {
      throwIfFatalAi(e);
    }
  }
  return null;
}

// Character bible: a literal description of what a reference picture actually shows, reused in every page prompt.
async function describeRef(env, img, who) {
  const j = await askVision(
    env,
    `This is the reference picture for ${who} in a children's picture book. Describe exactly what is visible so an illustrator can redraw them identically: ` +
      "body shape and size, exact colours of skin, fur or feathers, hair or ears, eyes, every piece of clothing or accessory with its colour, and any markings. " +
      'Literal facts only, no story, no style words, max 70 words. Reply with JSON only: {"description": string}.',
    img,
    300,
    (x) => typeof x.description === "string" && x.description.trim().length > 0
  );
  return typeof j?.description === "string" ? j.description.trim().slice(0, 600) : "";
}

// Vision check of one finished picture. Returns { pass, problems: [] }.
async function inspect(env, img, checklist) {
  const ask =
    "You inspect pictures for a children's book. Only report real, clearly visible failures of the items below; " +
    "ignore colours, clothing details, art style and anything not listed. Count limbs carefully. Reply with JSON only: {\"pass\": boolean, \"problems\": [short strings]}. pass is true only if every item is satisfied.\n" +
    checklist.map((c, i) => `${i + 1}. ${c}`).join("\n");
  for (const model of splitModels(env.VISION_MODEL)) {
    try {
      const r = await ai(env).run(model, {
        messages: [{ role: "user", content: [{ type: "text", text: ask }, { type: "image_url", image_url: { url: dataUri(img) } }] }],
        max_tokens: 400,
        temperature: 0,
      });
      const j = jsonAnswer(r);
      if (j && typeof j.pass === "boolean") return { pass: j.pass, problems: coerceArray(j.problems) };
    } catch (e) {
      throwIfFatalAi(e);
    }
  }
  return { pass: false, problems: ["inspection unavailable"], unchecked: true };
}

async function flux(env, prompt, refs = [], size = 1024, model = env.IMAGE_MODEL || env.REF_MODEL || DEFAULT_FLUX_MODEL) {
  const targetModel = model || DEFAULT_FLUX_MODEL;
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", String(size));
  form.append("height", String(size));
  refs.slice(0, 4).forEach((b, i) => form.append(`input_image_${i}`, new Blob([b], { type: "image/jpeg" })));
  if (String(targetModel).includes("flux-2-dev")) form.append("steps", "28");
  form.append("seed", String(Math.floor(Math.random() * 1e9)));
  const fr = new Response(form);
  let out;
  try {
    out = await ai(env).run(targetModel, { multipart: { body: fr.body, contentType: fr.headers.get("content-type") } });
  } catch (e) {
    throwIfFatalAi(e);
    throw e;
  }
  if (!out?.image) throw new Error(`flux: no image in response from ${targetModel}`);
  const bin = atob(out.image);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// Page pictures: OpenAI GPT Image 2 on Workers AI. Up to 16 reference images as data URIs.
// Docs show the result as an image URL, either top-level "image" or nested "result.image"; base64 / data URI handled too.
// Estimated USD per picture, from Cloudflare / OpenAI list prices (2026-12). GPT Image 2 also bills each reference picture as input.
const PAGE_PRICE = (model = "", quality = "medium") => {
  const m = String(model || "");
  return m.includes("klein-4b") ? 0.002 : m.includes("klein-9b") ? 0.016 : m.includes("flux-2-dev") ? 0.08 : quality === "low" ? 0.03 : 0.08;
};
const isFlux = (model) => String(model || "").includes("flux");

// One picture from whichever model this book uses. FLUX.2 takes at most 4 references, GPT Image 2 up to 16.
async function drawPicture(env, model, prompt, refs, quality = "medium") {
  if (isFlux(model)) return flux(env, prompt, refs.filter(Boolean).slice(0, 4), 1024, model);
  return gptImage(env, prompt, refs, model, quality);
}

async function gptImage(env, prompt, refs = [], model = env.IMAGE_MODEL, quality = "medium") {
  const input = { prompt, size: "1024x1024", quality, output_format: "jpeg" };
  const imgs = refs.filter(Boolean).slice(0, 16).map(dataUri);
  if (imgs.length) input.images = imgs;
  let out;
  try {
    out = await ai(env).run(model, input);
  } catch (e) {
    throwIfFatalAi(e);
    throw e;
  }
  const img = out?.image ?? out?.result?.image ?? out?.data?.[0]?.b64_json;
  if (!img || typeof img !== "string") throw new Error("gpt-image-2: no image in response " + JSON.stringify(out).slice(0, 200));
  if (/^https?:/.test(img)) {
    const r = await fetch(img);
    if (!r.ok) throw new Error(`gpt-image-2: image fetch ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  const bin = atob(img.replace(/^data:[^,]*,/, ""));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

const getBytes = async (env, key) => {
  const o = await env.BOOKS.get(key);
  return o ? new Uint8Array(await o.arrayBuffer()) : null;
};

export class BookWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const { id, email } = event.payload;
    const env = this.env;
    const status = (d) => putJson(env, `orders/${id}/status.json`, d);
    // Rough cost per book (USD), from Cloudflare list prices: GPT Image 2 medium 1024 page ~0.055 (estimate), klein 512px ~0.016, text pass ~0.005, vision check ~0.002.
    // Place pictures: GPT Image 2 low quality, ~0.02 each (estimate, confirm on the first test).
    const cost = { pages: 0, refs: 0, places: 0, text: 4, vision: 0, saveAt: null };
    // Test orders can name a cheaper picture model (order.imageModel / order.refModel); paying orders always use IMAGE_MODEL.
    let pageModel = env.IMAGE_MODEL || DEFAULT_FLUX_MODEL;
    let refModel = env.REF_MODEL || (isFlux(pageModel) ? pageModel : DEFAULT_FLUX_MODEL);
    const saveCost = () =>
      env.BOOKS.put(
        `orders/${id}/cost.json`,
        JSON.stringify({
          ...cost,
          imageModel: pageModel,
          refModel,
          at: new Date().toISOString(),
          usd: env.AI_PROVIDER === "local" ? 0 : +(
            cost.pages * PAGE_PRICE(pageModel) +
            cost.refs * (String(refModel || "").includes("klein-4b") ? 0.001 : 0.016) +
            cost.places * PAGE_PRICE(pageModel, "low") +
            cost.text * 0.005 +
            cost.vision * 0.002
          ).toFixed(3),
        })
      );
    try {
      const o = await getJson(env, `orders/${id}/order.json`);
      if (!o || typeof o !== "object") {
        throw new NonRetryableError(`Order ${id} not found (missing order.json)`);
      }
      const okModel = (m) => typeof m === "string" && /^(@cf\/black-forest-labs\/flux-2-|openai\/gpt-image-)/.test(m);
      if (o.test && okModel(o.imageModel)) pageModel = o.imageModel;
      if (o.test && okModel(o.refModel) && isFlux(o.refModel)) refModel = o.refModel;
      if (!refModel || !isFlux(refModel)) refModel = isFlux(pageModel) ? pageModel : DEFAULT_FLUX_MODEL;

      await status({ status: "generating", step: "Writing the story" });
      const baseCast = castFor(o.worry).map((c) => c.key);
      const draft = await step.do("story", LONG, () => writeStory(env, o));
      const edited = await step.do("humanize", LONG, () => humanizeStory(env, draft, o));
      const planned = await step.do("art-direction", LONG, () => artDirect(env, edited, o, baseCast));
      const checked = await step.do("brief-check", LONG, () => checkBriefs(env, planned, o));
      const story = {
        ...checked,
        coverScene: (typeof checked.coverScene === "string" && checked.coverScene.trim()) || defaultCoverScene(o),
        ...placesFor(checked),
      };

      await status({ status: "generating", step: "Drawing the characters" });
      const cast = [
        ...new Set([
          ...baseCast,
          ...story.pages.flatMap((pg) => normaliseCharKeys(pg.characters, pg.text)),
        ]),
      ];
      for (const k of cast) {
        const made = await step.do(`cast-${k}`, RETRY, async () => {
          if (await env.BOOKS.head(`cast/${k}.img`)) return false;
          await env.BOOKS.put(`cast/${k}.img`, await flux(env, castSheetPrompt({ key: k, ...CAST[k] }) + " " + ANATOMY, [], 512, refModel));
          return true;
        });
        if (made) cost.refs++;
      }
      const look = childLook(o);
      await step.do("child", RETRY, async () => {
        const img = await flux(env, `Character reference sheet of the child hero: ${look}. Full body, friendly smile, plain cream background, single character only. ${ANATOMY} ${STYLE}`, [], 512, refModel);
        await env.BOOKS.put(`orders/${id}/child.img`, img);
        return true;
      });
      cost.refs++;

      // Character bible (A): literal descriptions of the reference pictures. Buddies are cached in R2 for good, the child per order.
      const bible = await step.do("character-bible", RETRY, async () => {
        const out = { buddies: {}, child: "", made: 0 };
        for (const k of cast) {
          const key = `cast/${k}.desc.txt`;
          const have = await env.BOOKS.get(key);
          if (have) { out.buddies[k] = await have.text(); continue; }
          const d = await describeRef(env, await getBytes(env, `cast/${k}.img`), `${CAST[k].name} the ${CAST[k].species}`);
          out.made++;
          if (d) { await env.BOOKS.put(key, d); out.buddies[k] = d; }
        }
        out.child = await describeRef(env, await getBytes(env, `orders/${id}/child.img`), `the child hero, ${o.childName}`);
        out.made++;
        return out;
      });
      cost.vision += bible.made;
      const childLit = bible.child ? ` Exactly as in reference picture 1: ${bible.child}` : "";
      const buddyLit = (k) => (bible.buddies[k] ? ` [${bible.buddies[k]}]` : "");
      const places = Object.fromEntries((story.places || []).filter((x) => x && x.id).map((x) => [x.id, x]));
      const propsById = Object.fromEntries((story.props || []).filter((x) => x && x.id).map((x) => [x.id, x]));
      await saveCost();

      // Scene bible as pictures: one empty background per place used on 2+ pages, passed to every page set there.
      await status({ status: "generating", step: "Drawing the places" });
      const placeUse = {};
      for (const pg of story.pages) if (places[pg.place]) placeUse[pg.place] = (placeUse[pg.place] || 0) + 1;
      const plates = {};
      for (const pid of Object.keys(placeUse).filter((k) => placeUse[k] >= 2).slice(0, 5)) {
        const pl = places[pid];
        const key = `orders/${id}/place-${pid.replace(/[^a-z0-9-]/gi, "")}.img`;
        const made = await step.do(`place-${pid}`, { ...RETRY, timeout: "10 minutes" }, async () => {
          if (await env.BOOKS.head(key)) return false;
          const prompt =
            `Empty establishing shot of a storybook location, wide view showing the whole layout, no people and no animals: ${pl.name}. ` +
            `${pl.view ? "Viewpoint: " + pl.view + ". " : ""}` +
            `${pl.layout ? "Layout: " + pl.layout + ". " : ""}${pl.props ? "Props: " + pl.props + ". " : ""}Soft, even, neutral light; any window shows a plain pale sky (each page adds its own time of day). ` +
            `Everything physically belongs in this place. No text or letters. ${STYLE}`;
          await env.BOOKS.put(key, await drawPicture(env, pageModel, prompt, [], "low"));
          return true;
        });
        if (made) cost.places++;
        plates[pid] = key;
        // Room bible: a literal description of the plate, used in every page prompt, the page check and the book check.
        const desc = await step.do(`place-${pid}-desc`, RETRY, async () => {
          const k = `${key}.desc.txt`;
          const old = await env.BOOKS.get(k);
          if (old) return { text: await old.text(), calls: 0 };
          const j = await askVision(
            env,
            "This is the empty background for one place in a children's picture book. Describe it literally so an illustrator can redraw the same place: " +
              "wall colour, floor and rug, window position and curtains, every piece of furniture with its colour and where it stands (left, right, back), and for a bed the frame, sheets, duvet, pillow and blanket colours and patterns. " +
              'Literal facts only, max 80 words. Reply with JSON only: {"description": string}.',
            await getBytes(env, key),
            300,
            (x) => typeof x.description === "string" && x.description.trim().length > 0
          );
          const d = typeof j?.description === "string" ? j.description.trim().slice(0, 700) : "";
          if (d) await env.BOOKS.put(k, d);
          return { text: d, calls: 1 };
        });
        pl.seen = desc.text;
        cost.vision += desc.calls;
      }
      const anchors = {}; // place id -> first page in that place that passed inspection
      await saveCost();

      const coverScene = story.coverScene || defaultCoverScene(o);
      const jobs = [
        {
          scene: coverScene,
          shot: "warm cover composition with space at the bottom",
          must: [],
          props: [],
          chars: normaliseCharKeys(baseCast, coverScene).slice(0, 4),
        },
        ...story.pages.map((pg) => ({
          scene: pg.scene || pg.text,
          setting: pg.setting || "",
          place: places[pg.place] || null,
          placeId: places[pg.place] ? pg.place : "",
          time: pg.time || "",
          props: coerceArray(pg.props).map((k) => propsById[k]).filter(Boolean).slice(0, 4),
          shot: pg.shot || "",
          must: coerceArray(pg.mustShow).slice(0, 6),
          text: pg.text,
          chars: normaliseCharKeys(pg.characters, pg.text).slice(0, 4),
        })),
      ];
      const passes = [];
      const pageQa = [];
      for (let i = 0; i < jobs.length; i++) {
        await status({ status: "generating", step: `Painting page ${i + 1} of ${jobs.length}` });
        if (i === 4 && env.REVIEW_FLAGGED !== "off") {
          const checkedFails = [1, 2, 3].filter((idx) => pageQa[idx] && !pageQa[idx].pass && !pageQa[idx].unchecked);
          if (checkedFails.length >= 2) {
            const earlyFlagged = [0, 1, 2, 3].filter((idx) => pageQa[idx] && !pageQa[idx].pass && !pageQa[idx].unchecked);
            await status({ status: "generating", step: "Final quality check by our team", review: true, flaggedPages: earlyFlagged, stoppedEarly: true });
            await env.BOOKS.put(`review/${id}`, JSON.stringify({ id, title: story.title, flagged: earlyFlagged, stoppedEarly: true, at: new Date().toISOString() }));
            await saveCost();
            return;
          }
        }
        const res = await step.do(`page-${i}`, LONG, async () => {
          const j = jobs[i];
          const childRef = {
            img: await getBytes(env, `orders/${id}/child.img`),
            role: `${o.childName}, the child hero (copy face, hair, skin and clothes)`,
          };
          const plateBytes = j.placeId && plates[j.placeId] ? await getBytes(env, plates[j.placeId]) : null;
          const plateRef = plateBytes
            ? { img: plateBytes, role: "the place itself: copy its walls, layout, furniture, landmarks, colours and props; do NOT copy its light or sky; keep the same side of the room" }
            : null;
          const anchorPage = j.placeId ? anchors[j.placeId] : undefined;
          const anchorBytes = anchorPage !== undefined ? await getBytes(env, `orders/${id}/p${anchorPage}.img`) : null;
          const anchorRef = anchorBytes
            ? { img: anchorBytes, role: "an earlier page in this same place: match its background, furniture, bedding, props, colours and art style; ignore the characters and their poses" }
            : null;
          const buddyRefs = [];
          for (const k of j.chars) {
            buddyRefs.push({
              key: k,
              img: await getBytes(env, `cast/${k}.img`),
              role: `${CAST[k].name} the ${CAST[k].species} (copy exactly)`,
            });
          }
          let cand;
          if (isFlux(pageModel)) {
            // FLUX takes at most 4 references: child, buddies named in text, place plate, anchor (dropped when 2+ characters), then any remaining buddies.
            const namedSet = new Set(j.text ? normaliseCharKeys([], j.text) : j.chars);
            const textBuddies = buddyRefs.filter((b) => namedSet.has(b.key));
            const extraBuddies = buddyRefs.filter((b) => !namedSet.has(b.key));
            const keepAnchor = j.chars.length < 2;
            cand = [
              childRef,
              ...textBuddies,
              ...(plateRef ? [plateRef] : []),
              ...(keepAnchor && anchorRef ? [anchorRef] : []),
              ...extraBuddies,
            ];
          } else {
            cand = [
              childRef,
              ...(plateRef ? [plateRef] : []),
              ...(anchorRef ? [anchorRef] : []),
              ...buddyRefs,
            ];
          }
          const used = cand.filter((c) => c && c.img).slice(0, isFlux(pageModel) ? 4 : 16);
          const refs = used.map((c) => c.img);
          const refText = `Reference pictures, in order: ${used.map((c, n) => `picture ${n + 1} = ${c.role}`).join("; ")}. `;
          const who = j.chars.map((k) => `${CAST[k].name} (${CAST[k].look})${buddyLit(k)}`).join("; ");
          const placeText =
            (j.place
              ? `This place appears on other pages too; draw it the same every time: ${j.place.name}.${j.place.layout ? " Layout: " + j.place.layout + "." : ""}${j.place.props ? " Props: " + j.place.props + "." : ""}${j.place.light ? " Light: " + j.place.light + "." : ""}${j.place.view ? " Viewpoint: " + j.place.view + "." : ""}${j.place.seen ? " It looks exactly like this: " + j.place.seen : ""} `
              : "") +
            (j.time ? `Time of day on this page: ${j.time}. The sky in any window or outdoors, the lamps and the shadows must show this time, whatever the reference pictures show. ` : "") +
            (j.props.length ? `Recurring objects, drawn the same on every page: ${j.props.map((p) => `${p.name} (${p.look})`).join("; ")}. ` : "");
          const checklist = [
            "DEFECT CHECK: no person has MORE than two arms or two hands, and no hand or arm is floating, fused or growing from the wrong place. Arms or hands hidden behind the body or sleeves are fine.",
            "DEFECT CHECK: no animal or person has extra heads, extra legs, extra tails, or bodies merged together.",
            "DEFECT CHECK: the child appears at most once (no duplicate copies of the same child).",
            "DEFECT CHECK: no animal character appears twice (for example two foxes or two owls when the story has one).",
            ...j.chars.map((k) => `PRESENT: a ${CAST[k].species} character is in the picture.`),
            ...j.must.map((m) => `MATCHES THE TEXT: ${m}.`),
            "DEFECT CHECK: no readable text, letters or watermark.",
            ...(j.setting
              ? [`LOGIC CHECK: everything makes physical sense for the setting "${j.setting}" (no garden path, stones, grass or trees growing inside a room; nothing floating or impossible).`]
              : []),
            ...(j.place ? [`SAME PLACE: the background is clearly ${j.place.name}, not a different kind of place.`] : []),
            ...(j.place?.seen ? [`SAME ROOM DETAILS: walls, window, furniture, bed and bedding colours and patterns match this description (ignore light and parts out of frame): ${j.place.seen}`] : []),
          ];
          let best = null;
          let avoid = "";
          let tries = 0;
          let vision = 0;
          const rank = (qa) => (qa.pass ? -1 : qa.unchecked ? 1e6 : qa.problems.length);
          for (let a = 0; a < Number(env.MAX_ATTEMPTS || 2); a++) {
            const prompt =
              `Full-page storybook scene, ${j.shot || "wide shot"}, detailed background (not a character sheet, not a plain backdrop). ` +
              `${j.setting ? "Setting: " + j.setting + ". Everything in the picture belongs in this setting and makes physical sense. " : ""}${placeText}${j.scene}. ` +
              `${j.text ? 'Illustrate exactly this moment from the story: "' + j.text + '" ' : ""}` +
              `The child hero is ${look}.${childLit}${who ? " Also in the scene: " + who + "." : ""}` +
              `${j.must.length ? " The picture must clearly show: " + j.must.join("; ") + "." : ""} ` +
              `${refText}Keep every character exactly as in the reference images. ${ANATOMY}${avoid} ${STYLE}`;
            tries++;
            const img = await drawPicture(env, pageModel, prompt, refs);
            const qa = await inspect(env, img, checklist);
            vision++;
            if (!best || rank(qa) < rank(best.qa)) best = { img, qa, attempt: a + 1 };
            if (qa.pass) break;
            if (!qa.unchecked && qa.problems.length) {
              avoid = " Fix these problems from the last try: " + qa.problems.slice(0, 4).join("; ") + ".";
            }
          }
          const img = best.img;
          await env.BOOKS.put(`orders/${id}/qa-p${i}.json`, JSON.stringify({ attempt: best.attempt, ...best.qa }));
          await env.BOOKS.put(`orders/${id}/p${i}.img`, img);
          return { pass: best.qa.pass, unchecked: Boolean(best.qa.unchecked), tries, vision };
        });
        passes[i] = res.pass;
        pageQa[i] = { pass: res.pass, unchecked: Boolean(res.unchecked) };
        if (res.pass && jobs[i].placeId && anchors[jobs[i].placeId] === undefined) anchors[jobs[i].placeId] = i;
        cost.pages += res.tries;
        cost.vision += res.vision || 0;
        await saveCost(); // live cost for the studio dashboard
      }

      // Whole-book consistency check (C): every page against the character bible. Drifting or unchecked pages go to the review queue.
      await status({ status: "generating", step: "Checking the whole book" });
      const drift = await step.do("book-check", LONG, async () => {
        const checks = await inChunks(jobs.length, 4, async (i) => {
          const img = await getBytes(env, `orders/${id}/p${i}.img`);
          if (!img) return { called: 0, unchecked: true, entry: { page: i, status: "unchecked", unchecked: true, differences: ["unchecked"] } };
          const items = [
            `The child hero looks like this on every page: ${look}.${bible.child ? " " + bible.child : ""} Check hair colour and style, skin tone, glasses or none, and clothes.`,
            ...jobs[i].chars.filter((k) => bible.buddies[k]).map((k) => `${CAST[k].name} the ${CAST[k].species}, if visible, looks like: ${bible.buddies[k]}`),
            ...(jobs[i].place
              ? [`The background is ${jobs[i].place.name}${jobs[i].place.layout ? ": " + jobs[i].place.layout : ""}${jobs[i].place.props ? "; " + jobs[i].place.props : ""}${jobs[i].place.seen ? ". It looks like: " + jobs[i].place.seen : ""}. Report a clearly different room, different bedding colours or patterns, a moved window or landscape, or clearly different furniture or wall colours.`]
              : []),
            ...jobs[i].props.map((p) => `${p.name}, if visible, looks like: ${p.look}`),
          ];
          const j = await askVision(
            env,
            "You check that characters and rooms look the same on every page of a picture book. Compare the picture with these descriptions and report ONLY clear differences you are sure of, that a child would notice " +
              "(wrong hair colour or style, different skin tone, glasses added or missing, different clothes or colours, a buddy with a different colour or species, a clearly different room). " +
              "Slightly lighter or darker shades of the same hair, skin or clothes colour are the SAME; so are missing small details (buttons, cuffs, shoes) and things hidden by pose. Ignore pose, angle, lighting and small details. " +
              'Do NOT include matching items. If everything matches, return {"differences": []}. Reply with JSON only: {"differences": [{"item": string, "expected": string, "seen": string}]}.\n' +
              items.map((x, n) => `${n + 1}. ${x}`).join("\n"),
            img,
            600,
            (x) => Array.isArray(x.differences)
          );
          if (!j) {
            return { called: 1, unchecked: true, entry: { page: i, status: "unchecked", unchecked: true, differences: ["unchecked"] } };
          }
          const diffs = driftDiffs(j.differences);
          return {
            called: 1,
            unchecked: false,
            entry: diffs.length ? { page: i, differences: diffs.slice(0, 4) } : null,
          };
        });
        const calls = checks.reduce((n, c) => n + c.called, 0);
        const unchecked = checks.filter((c) => c.unchecked).length;
        const out = checks.map((c) => c.entry).filter(Boolean);
        await env.BOOKS.put(`orders/${id}/bookcheck.json`, JSON.stringify({ calls, unchecked, drift: out, at: new Date().toISOString() }));
        return { calls, unchecked, drift: out };
      });
      cost.vision += drift.calls;
      await saveCost();

      // Final release review (D): last gate before anything reaches the owner or the customer.
      // 1) each picture against its own page text; 2) the whole book against the order and any customer notes/replies.
      await status({ status: "generating", step: "Final release review" });
      const release = await step.do("release-review", LONG, async () => {
        const pageChecks = await inChunks(jobs.length, 4, async (i) => {
          const img = await getBytes(env, `orders/${id}/p${i}.img`);
          const text = i === 0 ? story.title : story.pages[i - 1]?.text;
          if (!img || !text) {
            return { called: 0, unchecked: true, entry: { page: i, status: "unchecked", unchecked: true, problems: ["unchecked"] } };
          }
          const j = await askVision(
            env,
            "You are the final reviewer of a children's picture book. Read the words printed on this page and look at its picture. " +
              "Does the picture clearly show what the words describe (who is there, where they are, what they are doing, the time of day)? " +
              "Also check it is safe and gentle for a child aged 3 to 8: nothing frightening, violent or inappropriate, no brand logos, no text. " +
              'Report only problems you are sure of. Reply with JSON only: {"matches": boolean, "safe": boolean, "problems": [short strings]}.\n\nWords on this page: ' + text,
            img,
            500,
            (x) => typeof x.matches === "boolean" && typeof x.safe === "boolean"
          );
          if (!j) {
            return { called: 1, unchecked: true, entry: { page: i, status: "unchecked", unchecked: true, problems: ["unchecked"] } };
          }
          if (j.matches === false || j.safe === false) {
            const probs = coerceArray(j.problems).slice(0, 4);
            return { called: 1, unchecked: false, entry: { page: i, problems: probs.length ? probs : ["failed page release check"] } };
          }
          return { called: 1, unchecked: false, entry: null };
        });
        const calls = pageChecks.reduce((n, c) => n + c.called, 0);
        const unchecked = pageChecks.filter((c) => c.unchecked).length;
        const pages = pageChecks.map((c) => c.entry).filter(Boolean);
        const notesObj = await env.BOOKS.get(`orders/${id}/customer-notes.json`);
        const notes = notesObj ? await notesObj.json().catch(() => []) : [];
        const brief = {
          childName: o.childName, age: o.age, pronoun: o.pronoun, worry: o.worry, favourites: o.favourites, appearance: o.appearance,
          dedication: o.dedication, customerNotes: Array.isArray(notes) ? notes.slice(-10) : [],
        };
        const book = { title: story.title, pages: story.pages.map((p) => p.text), closingLine: story.closingLine, toolkit: story.toolkit };
        const t = await askText(
          env,
          "You are the final reviewer before a personalised children's book is sent to the customer. Compare the finished book with what the customer asked for. " +
            "Check: the child's name, age and pronoun are right everywhere; the story is about the requested worry and helps with it gently; the favourite things appear; " +
            "every request in the customer notes/replies is honoured; nothing is frightening, unsafe, shaming or unsuitable for a 3 to 8 year old; no brand names; no personal data beyond what the customer gave; " +
            "the text reads warm and natural, like a real author, not robotic or repetitive; the pages follow on logically. " +
            'Report only problems you are sure of. Reply with JSON only: {"approved": boolean, "problems": [short strings]}.\n\nCUSTOMER REQUEST: ' +
            JSON.stringify(brief) + "\n\nFINISHED BOOK: " + JSON.stringify(book),
          4000,
          (x) => typeof x.approved === "boolean"
        );
        const result = {
          calls,
          textCalls: 1,
          unchecked,
          pages,
          order: t
            ? { approved: t.approved === true, problems: coerceArray(t.problems).slice(0, 8) }
            : { approved: false, problems: ["reviewer did not answer"] },
          at: new Date().toISOString(),
        };
        await env.BOOKS.put(`orders/${id}/release-review.json`, JSON.stringify(result));
        return result;
      });
      cost.vision += release.calls;
      cost.text += release.textCalls || 0;
      await saveCost();

      await status({ status: "generating", step: "Binding the book" });
      const pdfKey = await step.do("pdf", RETRY, async () => {
        const images = [];
        for (let i = 0; i < jobs.length; i++) images.push(await getBytes(env, `orders/${id}/p${i}.img`));
        const child = await getBytes(env, `orders/${id}/child.img`);
        const friends = [];
        for (const k of cast) friends.push({ name: CAST[k].name, species: CAST[k].species, img: await getBytes(env, `cast/${k}.img`) });
        const pdf = await buildPdf({ order: o, story, images, child, friends, env });
        const key = `books/${id}/${crypto.randomUUID().replace(/-/g, "")}.pdf`;
        await env.BOOKS.put(key, pdf, { httpMetadata: { contentType: "application/pdf" } });
        return key;
      });
      await saveCost();
      const flagged = [
        ...new Set([
          ...passes.map((p, i) => (p ? null : i)).filter((x) => x !== null),
          ...drift.drift.map((d) => d.page),
          ...release.pages.map((d) => d.page),
        ]),
      ].sort((a, b) => a - b);
      const hasUnchecked = pageQa.some((q) => q?.unchecked) || drift.unchecked > 0 || release.unchecked > 0;
      // The release review and vision-outage checks always hold a book back, whatever REVIEW_FLAGGED says.
      if (!release.order.approved || release.pages.length || hasUnchecked || (flagged.length && env.REVIEW_FLAGGED !== "off")) {
        await status({ status: "generating", step: "Final quality check by our team", review: true, flaggedPages: flagged, pdfKey, title: story.title });
        await env.BOOKS.put(`review/${id}`, JSON.stringify({ id, title: story.title, flagged, drift: drift.drift, release, pdfKey, at: new Date().toISOString() }));
        return;
      }
      await status({ status: "ready", pdfKey, title: story.title });

      if (email && env.RESEND_API_KEY && env.EMAIL_FROM && env.SITE_URL) {
        await step.do("email", RETRY, async () => {
          const link = `${env.SITE_URL}/order.html?id=${encodeURIComponent(id)}`;
          const safeName = escapeHtml(o.childName);
          const safeLink = escapeHtml(link);
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from: env.EMAIL_FROM,
              to: email,
              subject: `Your book is ready: ${story.title}`,
              html: `<p>Hi!</p><p>${safeName}'s Brave Buddies book is ready.</p><p><a href="${safeLink}">Open your book</a> to download the PDF.</p><p>Sweet dreams,<br/>Brave Buddies</p>`,
            }),
          });
          if (!res.ok) {
            const errText = await res.text().catch(() => "");
            const msg = `Resend failed (${res.status}): ${errText.slice(0, 200)}`;
            if (res.status === 401 || res.status === 403) throw new NonRetryableError(msg);
            throw new Error(msg);
          }
          return true;
        });
      }
    } catch (e) {
      await saveCost().catch(() => {});
      await status({ status: "failed", error: String(e?.message || e).slice(0, 300) });
      throw e;
    }
  }
}
