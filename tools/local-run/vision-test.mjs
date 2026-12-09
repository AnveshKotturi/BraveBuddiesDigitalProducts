// Ask the local vision model (qwen3-vl:4b) about one picture through the same shim the workflow uses.
// Validates the vision path (shim -> Ollama chat with images) and model quality, free.
//   node tools/local-run/vision-test.mjs --img=C:/path/page.jpg [--ask="..."] [--model=qwen3-vl:4b]
import { readFileSync } from "node:fs";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=?(.*)$/);
    return m ? [m[1], m[2] || "true"] : [a, "true"];
  })
);
if (!args.img) {
  console.error('usage: node tools/local-run/vision-test.mjs --img=C:/path/page.jpg [--ask="..."] [--model=qwen3-vl:4b]');
  process.exit(1);
}
const model = String(args.model || "qwen3-vl:4b");
const ask =
  args.ask ||
  'You inspect a children\'s picture-book illustration. Reply with JSON only: {"description": string (who is in the picture, what they are doing, where they are), "problems": [string] (real visible problems only, else empty)}.';
const img = readFileSync(String(args.img));
const mime = img[0] === 0x89 && img[1] === 0x50 ? "image/png" : "image/jpeg";

const { localShim } = await import("../../src/local.js");
const t0 = Date.now();
const out = await localShim({ LOCAL_LOG: "1" }).run(model, {
  messages: [
    {
      role: "user",
      content: [
        { type: "text", text: ask },
        { type: "image_url", image_url: { url: `data:${mime};base64,${img.toString("base64")}` } },
      ],
    },
  ],
  max_tokens: 400,
  temperature: 0,
});
console.log(`vision-test: ${((Date.now() - t0) / 1000).toFixed(0)}s`);
console.log(out.response);
