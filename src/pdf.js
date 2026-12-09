// 32-page square picture book (8x8 in): cover, front matter, 12 spreads (picture left, words right), back matter.
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const FONT_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/andika/Andika-Regular.ttf";
const BOLD_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl/andika/Andika-Bold.ttf";
let fontCache = null;
// Fonts are cached in R2 (fonts/) so cold starts do not depend on GitHub being reachable.
async function loadFont(env, url) {
  const key = "fonts/" + url.split("/").pop();
  const hit = env?.BOOKS ? await env.BOOKS.get(key).catch(() => null) : null;
  if (hit) {
    const cached = await hit.arrayBuffer();
    if (cached.byteLength > 0) return cached;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`font fetch ${r.status} for ${url}`);
  const buf = await r.arrayBuffer();
  if (!buf.byteLength) throw new Error(`empty font response for ${url}`);
  if (env?.BOOKS) await env.BOOKS.put(key, buf.slice(0)).catch(() => {});
  return buf;
}
async function fonts(env) {
  if (!fontCache) fontCache = await Promise.all([FONT_URL, BOLD_URL].map((u) => loadFont(env, u)));
  return fontCache;
}

const S = 576;
const CREAM = rgb(0.99, 0.97, 0.92);
const NIGHT = rgb(0.14, 0.2, 0.36);
const INK = rgb(0.16, 0.2, 0.33);
const SOFT = rgb(0.45, 0.48, 0.58);
const AMBER = rgb(0.95, 0.65, 0.25);

function wrap(text, font, size, maxWidth) {
  const lines = [];
  for (const para of String(text).split(/\n+/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    lines.push("");
  }
  lines.pop();
  return lines;
}

function fitText(page, text, font, box, startSize, color = INK) {
  let size = startSize;
  let lines = wrap(text, font, size, box.w);
  while (size > 8 && lines.length * size * 1.45 > box.h) {
    size -= 0.5;
    lines = wrap(text, font, size, box.w);
  }
  let y = box.y + box.h - (box.h - lines.length * size * 1.45) / 2 - size;
  for (const l of lines) {
    if (l) page.drawText(l, { x: box.x + (box.w - font.widthOfTextAtSize(l, size)) / 2, y, size, font, color });
    y -= size * 1.45;
  }
}

function stars(page, n = 18, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < n; i++) page.drawCircle({ x: rnd() * S, y: rnd() * S, size: 0.8 + rnd() * 1.6, color: AMBER, opacity: 0.35 });
}

export async function buildPdf({ order, story, images, child, friends = [], env }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [reg, bold] = await fonts(env);
  const font = await doc.embedFont(reg, { subset: true });
  const fontB = await doc.embedFont(bold, { subset: true });
  doc.setTitle(story.title);
  doc.setAuthor("Brave Buddies");
  doc.setSubject(`A personalised bedtime story for ${order.childName}`);
  const embed = (b) => (b[0] === 0x89 && b[1] === 0x50 ? doc.embedPng(b) : doc.embedJpg(b));
  const blank = (color = CREAM) => {
    const p = doc.addPage([S, S]);
    p.drawRectangle({ x: 0, y: 0, width: S, height: S, color });
    return p;
  };
  const pic = async (img) => {
    const p = blank();
    p.drawImage(await embed(img), { x: 0, y: 0, width: S, height: S });
    return p;
  };
  const name = order.childName;

  // 1 Cover
  {
    const p = await pic(images[0]);
    p.drawRectangle({ x: 0, y: 0, width: S, height: 150, color: NIGHT, opacity: 0.82 });
    fitText(p, story.title, fontB, { x: 36, y: 46, w: S - 72, h: 96 }, 32, rgb(1, 1, 1));
    const by = "A Brave Buddies story";
    p.drawText(by, { x: (S - font.widthOfTextAtSize(by, 12)) / 2, y: 22, size: 12, font, color: rgb(1, 0.9, 0.7) });
  }
  const portrait = async (p, img, x, y, size) => {
    if (!img) return;
    p.drawRectangle({ x: x - 6, y: y - 6, width: size + 12, height: size + 12, color: rgb(1, 1, 1), borderColor: AMBER, borderWidth: 2 });
    p.drawImage(await embed(img), { x, y, width: size, height: size });
  };
  // 2 Tonight's friends: portraits of the Buddies in this story
  {
    const p = blank(NIGHT);
    stars(p, 40, 3);
    fitText(p, `Who's coming to ${name}'s story tonight?`, fontB, { x: 40, y: 490, w: S - 80, h: 60 }, 22, rgb(1, 1, 1));
    const f = friends.slice(0, 4);
    const size = 170;
    const pos = [[78, 270], [328, 270], [78, 40], [328, 40]];
    for (let i = 0; i < f.length; i++) {
      const [x, y] = pos[i];
      await portrait(p, f[i].img, x, y + 26, size);
      fitText(p, `${f[i].name} the ${f[i].species}`, font, { x: x - 20, y: y - 6, w: size + 40, h: 26 }, 13, rgb(1, 0.9, 0.7));
    }
  }
  // 3 Title page with the child's portrait
  {
    const p = blank();
    stars(p);
    await portrait(p, child, (S - 220) / 2, 250, 220);
    fitText(p, story.title, fontB, { x: 50, y: 140, w: S - 100, h: 90 }, 28);
    fitText(p, `This book belongs to ${name}`, font, { x: 60, y: 70, w: S - 120, h: 50 }, 17, SOFT);
  }
  // 4 Dedication with a small friend vignette and a frame
  {
    const p = blank();
    p.drawRectangle({ x: 36, y: 36, width: S - 72, height: S - 72, borderColor: AMBER, borderWidth: 1.5, opacity: 0 });
    if (friends[0]) await portrait(p, friends[0].img, (S - 150) / 2, 360, 150);
    fitText(p, order.dedication || `For ${name}, who is braver than they know.`, font, { x: 90, y: 120, w: S - 180, h: 210 }, 21);
  }
  // 5-28 Twelve spreads: picture on the left page, words on the right page
  for (let i = 0; i < story.pages.length; i++) {
    await pic(images[i + 1]);
    const p = blank();
    stars(p, 10, i + 11);
    fitText(p, story.pages[i].text, font, { x: 64, y: 70, w: S - 128, h: S - 140 }, 22);
    const n = String(i + 1);
    p.drawText(n, { x: S - 34, y: 18, size: 9, font, color: SOFT });
  }
  // 29 Closing
  {
    const p = blank(NIGHT);
    stars(p, 30, 5);
    fitText(p, story.closingLine, fontB, { x: 70, y: 260, w: S - 140, h: 180 }, 24, rgb(1, 1, 1));
    fitText(p, "The End", font, { x: 70, y: 180, w: S - 140, h: 50 }, 20, rgb(1, 0.9, 0.7));
  }
  // 30 Brave toolkit
  {
    const p = blank();
    fitText(p, `${name}'s Brave Toolkit`, fontB, { x: 50, y: 470, w: S - 100, h: 60 }, 26);
    const tips = (story.toolkit || []).slice(0, 3).map((t) => `${t.title}: ${t.line}`).join("\n");
    fitText(p, tips || "Breathe in slowly like smelling a flower, and out like blowing out a candle.", font, { x: 70, y: 150, w: S - 140, h: 300 }, 17);
    fitText(p, "Try these together at bedtime.", font, { x: 70, y: 70, w: S - 140, h: 40 }, 13, SOFT);
  }
  // 31 More friends to meet (teaser for the next book)
  {
    const p = blank();
    stars(p, 14, 21);
    fitText(p, "More friends live in Willowbrook Hollow", fontB, { x: 50, y: 440, w: S - 100, h: 80 }, 24);
    const others = (story.others || []).join("\n");
    fitText(p, others || "Bramble the badger, Pepper the hedgehog, Kiki the rabbit and many more", font, { x: 80, y: 150, w: S - 160, h: 260 }, 17);
    fitText(p, `Who will ${name} meet next time?`, font, { x: 60, y: 70, w: S - 120, h: 50 }, 15, SOFT);
  }
  // 32 Back cover
  {
    const p = blank(NIGHT);
    stars(p, 40, 9);
    const small =
      `Made for ${name} by Brave Buddies. Story and illustrations were created with AI and checked against our rules for children's content. ` +
      "For personal use: print as many copies as you like for your family.";
    fitText(p, small, font, { x: 80, y: 60, w: S - 160, h: 90 }, 10, rgb(1, 1, 1));
  }
  return await doc.save();
}
