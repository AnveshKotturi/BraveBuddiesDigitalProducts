// Resolve hook: send Workers-only specifiers to local stubs (see stubs.mjs).
const STUBS = new URL("./stubs.mjs", import.meta.url).href;
const MAP = { "cloudflare:workers": STUBS, "cloudflare:workflows": STUBS };

export async function resolve(specifier, context, nextResolve) {
  const m = MAP[specifier];
  if (m) return { url: m, shortCircuit: true };
  return nextResolve(specifier, context);
}
