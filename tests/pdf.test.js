import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

// ---- Tiny offline PNG & JPEG byte generators (zero dependencies) ----
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const t = Buffer.from(type);
  const len = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function tinyPng() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 2; // RGB
  const rawScanline = Buffer.from([0, 210, 140, 60]);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk("IHDR", ihdr),
      pngChunk("IDAT", zlib.deflateSync(rawScanline)),
      pngChunk("IEND", Buffer.alloc(0)),
    ])
  );
}
// Minimal valid SOF0 JPEG header + EOI (1x1 px, 1 component) understood by pdf-lib's embedJpg.
function tinyJpeg() {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9,
  ]);
}

// ---- Locate pdf-lib + an offline TTF (node_modules first, then local OS fonts, else skip) ----
const require = createRequire(import.meta.url);
let depsOk = true;
try {
  require.resolve("pdf-lib");
  require.resolve("@pdf-lib/fontkit");
} catch {
  depsOk = false;
}

function walkForTtf(dir, depth) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isFile() && /\.ttf$/i.test(e.name) && !/^(wingding|webdings|marlett|symbol|holomdl2|segmdl2)/i.test(e.name)) {
      return full;
    }
    if (e.isDirectory() && depth > 0) {
      const hit = walkForTtf(full, depth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

function findOfflineTtf() {
  const fromNodeModules = walkForTtf(path.resolve("node_modules"), 6);
  if (fromNodeModules) return fromNodeModules;
  const preferred = [
    "C:/Windows/Fonts/arial.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/Library/Fonts/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
  ];
  for (const p of preferred) {
    if (fs.existsSync(p)) return p;
  }
  for (const root of ["C:/Windows/Fonts", "/usr/share/fonts", "/Library/Fonts", "/System/Library/Fonts"]) {
    const hit = walkForTtf(root, 3);
    if (hit) return hit;
  }
  return null;
}

const ttfPath = depsOk ? findOfflineTtf() : null;
const skipReason = !depsOk
  ? "skipped: pdf-lib / @pdf-lib/fontkit not installed in node_modules"
  : !ttfPath
    ? "skipped: no offline .ttf font found in node_modules or local system fonts"
    : false;

test("buildPdf builds a 32-page PDF with PNG + JPEG images and mocked offline font fetch", { skip: skipReason }, async () => {
  const fontBytes = fs.readFileSync(ttfPath);
  const realFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    fetched.push(u);
    if (!/\.ttf($|\?)/i.test(u)) {
      throw new Error(`Unexpected network call during offline PDF test: ${u}`);
    }
    return new Response(fontBytes, { status: 200, headers: { "content-type": "font/ttf" } });
  };
  try {
    const { buildPdf } = await import("../src/pdf.js");
    const { PDFDocument } = await import("pdf-lib");
    const png = tinyPng();
    const jpg = tinyJpeg();
    const images = Array.from({ length: 13 }, (_, i) => (i % 2 === 0 ? png : jpg));
    const story = {
      title: "Juniper and the Little Light",
      pages: Array.from({ length: 12 }, (_, i) => ({
        text: `Page ${i + 1}. Mia held the warm brass lantern beside Juniper in Willowbrook Hollow.`,
      })),
      closingLine: "Goodnight, brave Mia.",
      toolkit: [{ title: "Lantern Breath", line: "Smell the flower slowly, blow out the candle gently." }],
      others: ["Bramble the badger", "Pepper the hedgehog"],
    };
    const friends = [
      { name: "Juniper", species: "fox", img: png },
      { name: "Otis", species: "owl", img: jpg },
      { name: "Luna", species: "moth", img: png },
      { name: "Grandpa Willow", species: "willow tree", img: jpg },
    ];
    const pdfBytes = await buildPdf({
      order: { childName: "Mia", dedication: "" },
      story,
      images,
      child: png,
      friends,
    });
    assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.byteLength > 1000);
    assert.equal(Buffer.from(pdfBytes.subarray(0, 5)).toString("ascii"), "%PDF-");
    const loaded = await PDFDocument.load(pdfBytes);
    assert.equal(loaded.getPageCount(), 32);
    assert.equal(loaded.getTitle(), story.title);
    assert.equal(loaded.getAuthor(), "Brave Buddies");
    assert.ok(fetched.length === 2 || fetched.length === 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("buildPdf still outputs 32 pages when optional portraits and dedication are omitted", { skip: skipReason }, async () => {
  const fontBytes = fs.readFileSync(ttfPath);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!/\.ttf($|\?)/i.test(u)) throw new Error(`Unexpected network call: ${u}`);
    return new Response(fontBytes, { status: 200, headers: { "content-type": "font/ttf" } });
  };
  try {
    const { buildPdf } = await import("../src/pdf.js");
    const { PDFDocument } = await import("pdf-lib");
    const png = tinyPng();
    const story = {
      title: "Leo's Quiet Night",
      pages: Array.from({ length: 12 }, (_, i) => ({ text: `Spread ${i + 1} words.` })),
      closingLine: "Sleep well, Leo.",
    };
    const pdfBytes = await buildPdf({
      order: { childName: "Leo", dedication: "For Leo, with love." },
      story,
      images: Array(13).fill(png),
      child: null,
      friends: [],
    });
    const loaded = await PDFDocument.load(pdfBytes);
    assert.equal(loaded.getPageCount(), 32);
  } finally {
    globalThis.fetch = realFetch;
  }
});
