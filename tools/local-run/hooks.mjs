// Loader bootstrap for the free local run: node --import ./tools/local-run/hooks.mjs tools/local-run/run.mjs
// Registers resolve-hook.mjs, which maps the Workers-only specifiers (cloudflare:workers,
// cloudflare:workflows) to local stubs so plain Node can import src/workflow.js.
import { register } from "node:module";
register(new URL("./resolve-hook.mjs", import.meta.url));
