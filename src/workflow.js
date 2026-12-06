// Durable book maker: each step is retried on its own, so one failed picture doesn't restart the book.
import { WorkflowEntrypoint } from "cloudflare:workers";
import { CAST, WORRIES, STYLE, castFor, castSheetPrompt } from "./cast.js";
import { PRONOUNS } from "./validate.js";
import { buildPdf } from "./pdf.js";
import { getJson, putJson } from "./store.js";

const PAGES = 12;
const HUMANIZE =
  "Write like a real picture-book author reading aloud to one child, not like an AI. Rules: " +
  "concrete, specific details from this child's world; vary sentence length; natural dialogue with contractions; small funny or odd moments. " +
  "Never state the lesson ('Maya learned that...', 'and that was okay', 'she realised...'); show it through what she does. " +
  "No 'not X but Y' contrasts, no lists of three, no dramatic one-line fragments, no em or en dashes, no repeated sentence openings. " +
  "Avoid these words: magical, journey, embark, gently (more than once), softly (more than once), whispered (more than once), suddenly, " +
  "heart (figurative), warmth, sense of, realised, vibrant, tapestry, testament, delve, crucial. " +
  "Don't open the book with the place name or the child's age.";

const RETRY = { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" }, timeout: "5 minutes" };

function wordsFor(age) {
  if (age <= 4) return "25-35 words per page (about 350 words in total), very simple sentences, gentle repetition and a refrain";
  if (age <= 6) return "40-55 words per page (about 550 words in total), simple sentences, a little humour";
  return "60-75 words per page (about 800 words in total), richer vocabulary, a small mystery to solve";
}

function childLook(o) {
  const a = o.appearance;
  return `a ${o.age}-year-old child with ${a.skin} skin, ${a.hairColour} ${a.hairStyle} hair${a.glasses ? ", round glasses" : ""}, wearing cosy star-print pyjamas`;
}

function parseJson(text) {
  const t = String(text).replace(/^[\s\S]*?(\{)/, "$1").replace(/\}[^}]*$/, "}");
  return JSON.parse(t);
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
    `The story helps with: ${WORRIES[o.worry].label}.\n` +
    `Things ${o.childName} loves (weave in naturally): ${o.favourites.join(", ") || "none given"}.\n` +
    `Setting: Willowbrook Hollow, a cosy woodland village where the Brave Buddies live.\n` +
    `Buddies to use (4-5 of them, each with a clear moment):\n${castText}\n` +
    `Length: ${wordsFor(o.age)}. Use ${o.childName}'s name often. "setting" names one real place for the page (e.g. "indoors: ${o.childName}'s bedroom", "outdoors: garden path at dusk"); everything in "scene" must physically belong there. ` +
    `Grandpa Willow is a big tree: he only appears outdoors or seen through a window, never inside. Woodland friends visit indoors only as guests (on the windowsill, on the bed); outdoor things like paths, stones, grass and trees never appear inside a room. ` +
    `"scene" is a short illustration brief (action, mood) that matches the text exactly. ` +
    `"shot" varies across pages (close-up, wide landscape, from behind, low angle, cosy interior, bird's-eye) and shows characters DOING something together, not posing. ` +
    `"mustShow" lists 1-3 concrete objects or actions from the text that the picture must contain, with where they are (e.g. "dinosaur backpack worn on ${o.childName}'s back"). Never mention an object in the text that the picture can't show. 1-3 Buddies per page.`;
  let story, lastErr;
  for (const model of env.TEXT_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, {
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        max_tokens: 8000,
        temperature: 0.8,
        response_format: { type: "json_object" },
      });
      const text = r.response ?? r.choices?.[0]?.message?.content ?? r;
      story = typeof text === "object" ? text : parseJson(text);
      if (story?.pages?.length >= PAGES) break;
      lastErr = new Error("story incomplete from " + model);
    } catch (e) {
      lastErr = e;
    }
    story = null;
  }
  if (!story) throw lastErr;
  story.pages = story.pages.slice(0, PAGES);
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
  for (const model of env.TEXT_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: "user", content: ask }], max_tokens: 6000, temperature: 0.3, response_format: { type: "json_object" } });
      const t = r.response ?? r.choices?.[0]?.message?.content ?? r;
      const j = typeof t === "object" ? t : parseJson(t);
      if (Array.isArray(j.pages) && j.pages.length === story.pages.length) {
        return { ...story, places: Array.isArray(j.places) ? j.places : [], props: Array.isArray(j.props) ? j.props : [], pages: story.pages.map((p, i) => ({ ...p, ...j.pages[i], text: p.text })) };
      }
    } catch {}
  }
  return story;
}

// Fourth pass (text only, cheap): a second reviewer checks every brief against its words BEFORE any picture is paid for.
async function checkBriefs(env, story, o) {
  const ask =
    "You check illustration briefs for a children's picture book before any picture is drawn. For each page, compare the brief with the words. " +
    "Fix the brief so that: the child's two hands each have one clear job (or rest naturally) and no more than two things are held; every visible thing in the words (objects, where they are, actions, hands, light, colours, expressions, who is present) is in mustShow; " +
    "nothing in the brief contradicts or goes beyond the words; the setting is physically plausible (no outdoor things growing indoors; Grandpa Willow is a tree, outdoors only or seen through a window); " +
    "only buddies the words mention are in characters. Read the pages in order and keep them logically continuous: what changed on one page stays changed on the next (a lamp switched on stays on, a toy put down stays where it was, a friend who left is not there), time only moves forward, and nobody is in two places at once. Keep good briefs unchanged. " +
    'Return JSON {"pages": [{"setting", "shot", "scene", "mustShow": [3-6 strings], "characters": [keys]}]} with exactly ' + story.pages.length + " items.\n\n" +
    story.pages
      .map((p, i) => `Page ${i + 1} WORDS: ${p.text}\nBRIEF: ${JSON.stringify({ setting: p.setting, shot: p.shot, scene: p.scene, mustShow: p.mustShow, characters: p.characters })}`)
      .join("\n\n");
  for (const model of env.TEXT_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: "user", content: ask }], max_tokens: 6000, temperature: 0.1, response_format: { type: "json_object" } });
      const t = r.response ?? r.choices?.[0]?.message?.content ?? r;
      const j = typeof t === "object" ? t : parseJson(t);
      if (Array.isArray(j.pages) && j.pages.length === story.pages.length && j.pages.every((x) => x && x.scene)) {
        // The checker may only fix a brief; the scene bible fields (place, time, props) stay as the art director set them.
        return { ...story, pages: story.pages.map((p, i) => ({ ...p, ...j.pages[i], text: p.text, place: p.place, time: p.time, props: p.props })) };
      }
    } catch {}
  }
  return story;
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
    ` Keep every event, name, object and the order of pages; keep each page about the same length; the child is ${o.childName}, age ${o.age}. ` +
    "Return JSON with exactly the same shape: {title, pages: [string], closingLine, toolkit: [{title, line}]}.\n\n" + JSON.stringify(draft);
  for (const model of env.TEXT_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: "user", content: ask }], max_tokens: 6000, temperature: 0.7, response_format: { type: "json_object" } });
      const t = r.response ?? r.choices?.[0]?.message?.content ?? r;
      const j = typeof t === "object" ? t : parseJson(t);
      if (Array.isArray(j.pages) && j.pages.length === story.pages.length && j.pages.every((x) => typeof x === "string" && x.length > 20)) {
        const clean = (x) => String(x).replace(/\s*[\u2013\u2014]\s*/g, ", ");
        return {
          ...story,
          title: clean(j.title || story.title),
          closingLine: clean(j.closingLine || story.closingLine),
          toolkit: Array.isArray(j.toolkit) && j.toolkit.length ? j.toolkit : story.toolkit,
          pages: story.pages.map((p, i) => ({ ...p, text: clean(j.pages[i]) })),
        };
      }
    } catch {}
  }
  return story;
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

// One text call that must answer JSON; returns the parsed object or null.
async function askText(env, ask, max_tokens = 800) {
  for (const model of env.TEXT_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: "user", content: ask }], max_tokens, temperature: 0, response_format: { type: "json_object" } });
      const t = r.response ?? r.choices?.[0]?.message?.content ?? r;
      const j = typeof t === "object" ? t : parseJson(t);
      if (j && typeof j === "object") return j;
    } catch {}
  }
  return null;
}

// One vision call that must answer JSON; returns the parsed object or null.
async function askVision(env, ask, img, max_tokens = 400) {
  for (const model of env.VISION_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, {
        messages: [{ role: "user", content: [{ type: "text", text: ask }, { type: "image_url", image_url: { url: dataUri(img) } }] }],
        max_tokens,
        temperature: 0,
      });
      const t = r.response ?? r.choices?.[0]?.message?.content ?? r;
      const j = typeof t === "object" ? t : parseJson(t);
      if (j && typeof j === "object") return j;
    } catch {}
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
    300
  );
  return typeof j?.description === "string" ? j.description.trim().slice(0, 600) : "";
}

// Vision check of one finished picture. Returns { pass, problems: [] }.
async function inspect(env, img, checklist) {
  const ask =
    "You inspect pictures for a children's book. Only report real, clearly visible failures of the items below; " +
    "ignore colours, clothing details, art style and anything not listed. Count limbs carefully. Reply with JSON only: {\"pass\": boolean, \"problems\": [short strings]}. pass is true only if every item is satisfied.\n" +
    checklist.map((c, i) => `${i + 1}. ${c}`).join("\n");
  for (const model of env.VISION_MODEL.split(",").map((m) => m.trim())) {
    try {
      const r = await env.AI.run(model, {
        messages: [{ role: "user", content: [{ type: "text", text: ask }, { type: "image_url", image_url: { url: dataUri(img) } }] }],
        max_tokens: 400,
        temperature: 0,
      });
      const t = r.response ?? r.choices?.[0]?.message?.content ?? r;
      const j = typeof t === "object" ? t : parseJson(t);
      if (typeof j.pass === "boolean") return { pass: j.pass, problems: j.problems || [] };
    } catch {}
  }
  return { pass: false, problems: ["inspection unavailable"], unchecked: true };
}

async function flux(env, prompt, refs = [], size = 1024, model = env.IMAGE_MODEL) {
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", String(size));
  form.append("height", String(size));
  refs.slice(0, 4).forEach((b, i) => form.append(`input_image_${i}`, new Blob([b], { type: "image/jpeg" })));
  const fr = new Response(form);
  if (model.includes("flux-2-dev")) form.append("steps", "28");
  form.append("seed", String(Math.floor(Math.random() * 1e9)));
  const out = await env.AI.run(model, { multipart: { body: fr.body, contentType: fr.headers.get("content-type") } });
  const bin = atob(out.image);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// Page pictures: OpenAI GPT Image 2 on Workers AI. Up to 16 reference images as data URIs.
// Docs show the result as an image URL, either top-level "image" or nested "result.image"; base64 / data URI handled too.
// Estimated USD per picture, from Cloudflare / OpenAI list prices (2026-12). GPT Image 2 also bills each reference picture as input.
const PAGE_PRICE = (model, quality = "medium") =>
  model.includes("klein-4b") ? 0.002 : model.includes("klein-9b") ? 0.016 : model.includes("flux-2-dev") ? 0.08 : quality === "low" ? 0.03 : 0.08;
const isFlux = (model) => model.includes("flux");

// One picture from whichever model this book uses. FLUX.2 takes at most 4 references, GPT Image 2 up to 16.
async function drawPicture(env, model, prompt, refs, quality = "medium") {
  if (isFlux(model)) return flux(env, prompt, refs.filter(Boolean).slice(0, 4), 1024, model);
  return gptImage(env, prompt, refs, model, quality);
}

async function gptImage(env, prompt, refs = [], model = env.IMAGE_MODEL, quality = "medium") {
  const input = { prompt, size: "1024x1024", quality, output_format: "jpeg" };
  const imgs = refs.filter(Boolean).slice(0, 16).map(dataUri);
  if (imgs.length) input.images = imgs;
  const out = await env.AI.run(model, input);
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
    let pageModel = env.IMAGE_MODEL;
    let refModel = env.REF_MODEL;
    const saveCost = () =>
      env.BOOKS.put(`orders/${id}/cost.json`, JSON.stringify({ ...cost, imageModel: pageModel, refModel, at: new Date().toISOString(), usd: +(cost.pages * PAGE_PRICE(pageModel) + cost.refs * (refModel.includes("klein-4b") ? 0.001 : 0.016) + cost.places * PAGE_PRICE(pageModel, "low") + cost.text * 0.005 + cost.vision * 0.002).toFixed(3) }));
    try {
      const o = await getJson(env, `orders/${id}/order.json`);
      const okModel = (m) => typeof m === "string" && /^(@cf\/black-forest-labs\/flux-2-|openai\/gpt-image-)/.test(m);
      if (o.test && okModel(o.imageModel)) pageModel = o.imageModel;
      if (o.test && okModel(o.refModel) && isFlux(o.refModel)) refModel = o.refModel;
      await status({ status: "generating", step: "Writing the story" });
      const draft = await step.do("story", RETRY, () => writeStory(env, o));
      const edited = await step.do("humanize", RETRY, () => humanizeStory(env, draft, o));
      const planned = await step.do("art-direction", RETRY, () => artDirect(env, edited, o, castFor(o.worry).map((c) => c.key)));
      const checked = await step.do("brief-check", RETRY, () => checkBriefs(env, planned, o));
      const story = { ...checked, ...placesFor(checked) };

      await status({ status: "generating", step: "Drawing the characters" });
      const cast = castFor(o.worry).map((c) => c.key);
      for (const k of cast) {
        await step.do(`cast-${k}`, RETRY, async () => {
          if (await env.BOOKS.head(`cast/${k}.img`)) return false;
          await env.BOOKS.put(`cast/${k}.img`, await flux(env, castSheetPrompt({ key: k, ...CAST[k] }) + " " + ANATOMY, [], 512, refModel));
          return true;
        }).then((made) => { if (made) cost.refs++; });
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
        pl.seen = await step.do(`place-${pid}-desc`, RETRY, async () => {
          const k = `${key}.desc.txt`;
          const old = await env.BOOKS.get(k);
          if (old) return old.text();
          const j = await askVision(env,
            "This is the empty background for one place in a children's picture book. Describe it literally so an illustrator can redraw the same place: " +
              "wall colour, floor and rug, window position and curtains, every piece of furniture with its colour and where it stands (left, right, back), and for a bed the frame, sheets, duvet, pillow and blanket colours and patterns. " +
              'Literal facts only, max 80 words. Reply with JSON only: {"description": string}.', await getBytes(env, key), 300);
          const d = typeof j?.description === "string" ? j.description.trim().slice(0, 700) : "";
          if (d) await env.BOOKS.put(k, d);
          cost.vision++;
          return d;
        });
      }
      const anchors = {}; // place id -> first page in that place that passed inspection
      await saveCost();

      const jobs = [
        { scene: story.coverScene, shot: "warm cover composition with space at the bottom", must: [], props: [], chars: cast.slice(0, 3) },
        ...story.pages.map((pg) => ({
          scene: pg.scene,
          setting: pg.setting || "",
          place: places[pg.place] || null,
          placeId: places[pg.place] ? pg.place : "",
          time: pg.time || "",
          props: (pg.props || []).map((k) => propsById[k]).filter(Boolean).slice(0, 4),
          shot: pg.shot || "",
          must: (pg.mustShow || []).slice(0, 6),
          text: pg.text,
          chars: (pg.characters || []).filter((k) => CAST[k]).slice(0, 3),
        })),
      ];
      const passes = [];
      for (let i = 0; i < jobs.length; i++) {
        await status({ status: "generating", step: `Painting page ${i + 1} of ${jobs.length}` });
        if (i === 4 && passes.slice(1, 4).filter((x) => !x).length >= 2 && env.REVIEW_FLAGGED !== "off") {
          await status({ status: "generating", step: "Final quality check by our team", review: true, flaggedPages: [1, 2, 3], stoppedEarly: true });
          await env.BOOKS.put(`review/${id}`, JSON.stringify({ id, title: story.title, flagged: [1, 2, 3], stoppedEarly: true, at: new Date().toISOString() }));
          await saveCost();
          return;
        }
        const res = await step.do(`page-${i}`, { ...RETRY, timeout: "15 minutes" }, async () => {
          const j = jobs[i];
          // References are numbered and each gets one job, so the model copies people from people and backgrounds from backgrounds.
          // In priority order: child, place, earlier page in the same place, buddies. FLUX.2 keeps the first 4, GPT Image 2 up to 16.
          const cand = [{ img: await getBytes(env, `orders/${id}/child.img`), role: `${o.childName}, the child hero (copy face, hair, skin and clothes)` }];
          const plate = j.placeId && plates[j.placeId] ? await getBytes(env, plates[j.placeId]) : null;
          if (plate) cand.push({ img: plate, role: "the place itself: copy its walls, layout, furniture, landmarks, colours and props; do NOT copy its light or sky; keep the same side of the room" });
          const anchorPage = j.placeId ? anchors[j.placeId] : undefined;
          const anchor = anchorPage !== undefined ? await getBytes(env, `orders/${id}/p${anchorPage}.img`) : null;
          if (anchor) cand.push({ img: anchor, role: "an earlier page in this same place: match its background, furniture, bedding, props, colours and art style; ignore the characters and their poses" });
          for (const k of j.chars) cand.push({ img: await getBytes(env, `cast/${k}.img`), role: `${CAST[k].name} the ${CAST[k].species} (copy exactly)` });
          const used = cand.filter((c) => c.img).slice(0, isFlux(pageModel) ? 4 : 16);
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
            if (!best || qa.problems.length < best.qa.problems.length) best = { img, qa, attempt: a + 1 };
            if (qa.pass) break;
            avoid = " Fix these problems from the last try: " + qa.problems.slice(0, 4).join("; ") + ".";
          }
          const img = best.img;
          await env.BOOKS.put(`orders/${id}/qa-p${i}.json`, JSON.stringify({ attempt: best.attempt, ...best.qa }));
          await env.BOOKS.put(`orders/${id}/p${i}.img`, img);
          return { pass: best.qa.pass, tries };
        });
        passes[i] = res.pass;
        if (res.pass && jobs[i].placeId && anchors[jobs[i].placeId] === undefined) anchors[jobs[i].placeId] = i;
        cost.pages += res.tries;
        await saveCost(); // live cost for the studio dashboard
      }

      // Whole-book consistency check (C): every page against the character bible. Drifting pages go to the review queue.
      await status({ status: "generating", step: "Checking the whole book" });
      const drift = await step.do("book-check", RETRY, async () => {
        const out = [];
        let calls = 0;
        for (let i = 0; i < jobs.length; i++) {
          const img = await getBytes(env, `orders/${id}/p${i}.img`);
          if (!img) continue;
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
            "You check that characters look the same on every page of a picture book. Compare the picture with these descriptions and report only differences you are sure of, that a child would notice " +
              "(wrong hair colour or style, different skin tone, glasses added or missing, different clothes or colours, a buddy with a different colour or species). " +
              'Slightly lighter or darker shades of the same hair, skin or clothes colour are the SAME; so are missing small details (buttons, cuffs, shoes) and things hidden by pose. Ignore pose, angle, lighting and small details. Reply with JSON only: {"same": boolean, "differences": [short strings]}.\n' +
              items.map((x, n) => `${n + 1}. ${x}`).join("\n"),
            img
          );
          calls++;
          if (j && j.same === false) out.push({ page: i, differences: (j.differences || []).slice(0, 4) });
        }
        await env.BOOKS.put(`orders/${id}/bookcheck.json`, JSON.stringify({ calls, drift: out, at: new Date().toISOString() }));
        return { calls, drift: out };
      });
      cost.vision += drift.calls;
      await saveCost();

      // Final release review (D): last gate before anything reaches the owner or the customer.
      // 1) each picture against its own page text; 2) the whole book against the order and any customer notes/replies.
      await status({ status: "generating", step: "Final release review" });
      const release = await step.do("release-review", RETRY, async () => {
        const pages = [];
        let calls = 0;
        for (let i = 0; i < jobs.length; i++) {
          const img = await getBytes(env, `orders/${id}/p${i}.img`);
          const text = i === 0 ? story.title : story.pages[i - 1]?.text;
          if (!img || !text) continue;
          const j = await askVision(
            env,
            "You are the final reviewer of a children's picture book. Read the words printed on this page and look at its picture. " +
              "Does the picture clearly show what the words describe (who is there, where they are, what they are doing, the time of day)? " +
              "Also check it is safe and gentle for a child aged 3 to 8: nothing frightening, violent or inappropriate, no brand logos, no text. " +
              'Report only problems you are sure of. Reply with JSON only: {"matches": boolean, "safe": boolean, "problems": [short strings]}.\n\nWords on this page: ' + text,
            img
          );
          calls++;
          if (j && (j.matches === false || j.safe === false)) pages.push({ page: i, problems: (j.problems || []).slice(0, 4) });
        }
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
          900
        );
        const result = { calls, pages, order: t ? { approved: t.approved !== false, problems: (t.problems || []).slice(0, 8) } : { approved: false, problems: ["reviewer did not answer"] }, at: new Date().toISOString() };
        await env.BOOKS.put(`orders/${id}/release-review.json`, JSON.stringify(result));
        return result;
      });
      cost.vision += release.calls;
      await saveCost();

      await status({ status: "generating", step: "Binding the book" });
      const pdfKey = await step.do("pdf", RETRY, async () => {
        const images = [];
        for (let i = 0; i < jobs.length; i++) images.push(await getBytes(env, `orders/${id}/p${i}.img`));
        const child = await getBytes(env, `orders/${id}/child.img`);
        const friends = [];
        for (const k of cast) friends.push({ name: CAST[k].name, species: CAST[k].species, img: await getBytes(env, `cast/${k}.img`) });
        const pdf = await buildPdf({ order: o, story, images, child, friends });
        const key = `books/${id}/${crypto.randomUUID().replace(/-/g, "")}.pdf`;
        await env.BOOKS.put(key, pdf, { httpMetadata: { contentType: "application/pdf" } });
        return key;
      });
      await saveCost();
      const flagged = [...new Set([...passes.map((p, i) => (p ? null : i)).filter((x) => x !== null), ...drift.drift.map((d) => d.page), ...release.pages.map((d) => d.page)])].sort((a, b) => a - b);
      // The release review always holds a book it doesn't approve, whatever REVIEW_FLAGGED says.
      if (!release.order.approved || release.pages.length || (flagged.length && env.REVIEW_FLAGGED !== "off")) {
        await status({ status: "generating", step: "Final quality check by our team", review: true, flaggedPages: flagged, pdfKey, title: story.title });
        await env.BOOKS.put(`review/${id}`, JSON.stringify({ id, title: story.title, flagged, drift: drift.drift, release, pdfKey, at: new Date().toISOString() }));
        return;
      }
      await status({ status: "ready", pdfKey, title: story.title });

      if (email && env.RESEND_API_KEY && env.EMAIL_FROM && env.SITE_URL) {
        await step.do("email", RETRY, async () => {
          const link = `${env.SITE_URL}/order.html?id=${id}`;
          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from: env.EMAIL_FROM,
              to: email,
              subject: `Your book is ready: ${story.title}`,
              html: `<p>Hi!</p><p>${o.childName}'s Brave Buddies book is ready.</p><p><a href="${link}">Open your book</a> to download the PDF.</p><p>Sweet dreams,<br/>Brave Buddies</p>`,
            }),
          });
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
