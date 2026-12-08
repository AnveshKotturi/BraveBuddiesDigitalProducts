---
project: Brave Buddies
date: 2026-12-08
status: active
---
# Brave Buddies: Handoff

Navigation: [[Index]] | [[Brave Buddies/Decisions]] | [[Brave Buddies/Rules]] | [[Brave Buddies/Open risks]] | [[Brave Buddies/Sessions/2026-12-07]] | [[Brave Buddies/Sessions/2026-12-08]]

> **Source authority:** Seeded from repo `NOTES.md`. Where earlier notes conflict, the **2026-12-07 22:30 CET** read-only Cloudflare/R2 audit wins.

## What It Is
Personalised bedtime picture book (32-page 8x8 in square PDF) for children aged 3–8. Parent enters child's name, age, pronouns, one worry, favourite things, appearance, and dedication; pays via Stripe; book generates in ~10–20 minutes.
- Independent product (not [[DreamTale/Handoff|DreamTale]]). **Current top priority / money maker.**
- Prices (`src/pricing.js`): PL 39 PLN, EU 9.99 EUR, US 12.99 USD, CA 16.99 CAD, AU 19.99 AUD.
- P&L artifact: `https://claude.ai/artifact/2wp14P1Hy64EC7nDdGJJwL`

## Locations & Infrastructure
- **Live site:** `https://brave-buddies.anveshkotturi.workers.dev` (Cloudflare Worker `brave-buddies`, account `cea1cf3c...`).
- **Dashboards:** `/studio` (installable owner PWA: Overview, Orders, Review, Marketing, Agents, Money, Settings) and `/admin.html` (both gated by `ADMIN_KEY`).
- **Code:** `C:\Users\anves\Projects\brave-buddies` (private repo `AnveshKotturi/BraveBuddiesDigitalProducts`). Deploy from `cmd`: `npx.cmd wrangler deploy` (PowerShell blocks `.ps1` npm shims). Redundant `C:\Users\anves\Projects\brave-buddies-clone` (stale `main`) can be deleted; old Vercel project is unused.
- **Branches:** `main` (far behind), `claude/project-thread-yv227r`, `claude/instagram-direct`, `claude/project-thread-mt3us6`, `claude/project-thread-caa8uo` (Marketing tab; its `/studio/studio.js` at `dea7461` is byte-identical to live), `claude/project-thread-1r3h16`.
- **Storage:** R2 bucket `brave-buddies` (`orders/`, `books/`, `cast/`, `review/`, `archive/`, `social/`, `queue/`, `config/`). Daily cron `03:15 UTC` deletes order/book objects older than 30 days and refreshes the 60-day Instagram token when <20 days remain.

## Book Generation Pipeline (`src/workflow.js`)
1. **Story** (`GLM-5.3` on Workers AI; fallbacks `gpt-oss-120b`, `Llama 4 Scout`): 12 pages + Brave Toolkit, following humanizer rules.
2. **Humanizer** edit pass on story text.
3. **Art director:** per-page `setting`, `shot`, `mustShow`, hand roles, characters, `time` of day, recurring `props`, and `places` (exact colours/patterns for walls, floor, window side, bed frame, bedding, furniture + ONE fixed viewpoint per place).
4. **Brief checker:** verifies each visual plan against final words before image spend (cannot alter `place`/`time`/`props`).
5. **References & Bibles:** cast (`cast/<key>.desc.txt` cached in R2) and child portrait (`FLUX.2 klein`, 512 px) + vision character bible; place background plate (`orders/<id>/place-<slug>.img`, max 5 places appearing on 2+ pages) + vision literal room bible (`place-*.img.desc.txt`).
6. **Page generation:** default `FLUX.2 klein 4B` with up to 4 single-job references in priority order: child, place plate (layout), first passed anchor page in that place (background), buddies. (`openai/gpt-image-2` 1024x1024 medium JPEG path also exists in code for up to 16 refs, currently blocked on AI Gateway unified billing credits.)
7. **Inspector (`Llama 4 Scout` vision):** checks limbs, duplicates, duplicate animals, text artifacts, setting logic, text match, `SAME PLACE`, `SAME ROOM DETAILS`. Max 2 attempts/page; aborts early if 2 of pages 1–3 fail.
8. **Book check (`orders/<id>/bookcheck.json`) & Final release reviewer (`orders/<id>/release-review.json`):** vision consistency check across all pages against bibles + picture-vs-text and whole-book-vs-order check. Unapproved books are held in the review queue.
9. **PDF (`src/pdf.js`):** 32-page 8x8 in square PDF (cover, friends page, title page + portrait, dedication, 12 spreads [picture left, words right], closing, Brave Toolkit, "more friends" teaser, back cover).

## Live State (Verified Read-Only on Cloudflare, 2026-12-07 22:30 CET)
- **Deployments:** Latest live version is `6e63b3bb` (`2026-12-06 22:55 CET`), preceded by `4a6bb5a9` (`17:29 CET`). Neither has a `deploy-<id>` git tag (last tag: `deploy-212689a0`). Live `/studio/studio.js` matches `claude/project-thread-caa8uo` (`dea7461`), confirming the **Marketing tab build IS live** (only `studio.js` was compared, not worker bundle source).
- **Worker secrets present (names only):** `ADMIN_KEY`, `EMAIL_FROM`, `IG_APP_SECRET`, `RESEND_API_KEY`, `SITE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. (Old misnamed `RESEND-API-KEY` and `Stripe_Agent_Secret_Key` were already removed.)
- **Missing secrets/vars:** `CF_API_TOKEN` (needed for `/studio` Settings -> Keys editing); `IG_APP_ID` (plain variable if set; not checked). `SELLER_INFO` is a plain var (`keep_vars` in `wrangler.jsonc`).
- **Endpoints & Engine:** `/` -> 200; `/api/config` -> `open: true` with seller text; unsigned `POST /api/stripe/webhook` -> 400 (secret active); R2 has no `config/engine.json`, so **engine is NOT paused**.
- **Latest R2 demo book (`f6653735576045029832df233c5341e7`, fictional Mila, 2026-12-06):**
  - Ran on `@cf` Workers AI (`FLUX.2 klein 4B`, 17 page tries, 1 ref, 1 place, 28 vision calls; estimated cost `$0.113` / ~0.45 PLN; valid 888 KB JPEG served at `/demo-page/<id>/0`). Workers AI `@cf` models work fine; `AiGatewayError 2021` only affected third-party `openai/gpt-image-2`.
  - Marked `failed` / `"Held by quality check..."` at 19:06 CET: `release-review.json` flagged page 6 missing named characters (`Juniper`, `Mila`, `Pippin`); `bookcheck.json` flagged page 0 as drift (`same: false`) even though its differences text says child and fox match (vision false positive).
- **Marketing state (`src/marketing.js`, `src/social.js`):** R2 `social/current.json` holds the 2026-12-06 bundle with `stage1: null`, `stage2: null`, 0 reels rendered. Meta Unified Login routes (`/social/instagram/login`, `/post`, `/social/facebook/post`) target IG `@dreamtale.store` + FB Page `"Brave Buddies"`. Scheduled posting crons (`08:00` / `19:30 CET`), 14-reel weekly bundle, GitHub Actions ffmpeg render, nightly `22:30 CET` insights, and `"put book live"` behaviour are **not built yet**.
- **Not checked on 7 Dec:** Stripe live vs test mode in Studio (reported switched to LIVE on 6 Dec), real payment + refund flow, Resend email delivery & `dreamtale.store` DNS verification, IG/FB token validity, AI Gateway credit balance.

## Ordered Next Steps
1. **Resolve live order risk (Anvesh):** Decide whether to pause the engine in `/studio` until a test book passes release review, and confirm Stripe mode ([[Brave Buddies/Open risks]]).
2. **Fix demo-book hold bugs:**
   - Filter false-positive drift in `bookcheck` (ask only for real differences; ignore `"match"` entries / treat empty difference list as `same: true`).
   - Diagnose why page 6 omitted named characters (`qa-p6.json` and brief in R2 `orders/f6653735576045029832df233c5341e7/`).
3. **Keep production on `FLUX.2 klein 4B`** (~$0.113/book). Leave `GPT Image 2` off until Anvesh tops up AI Gateway unified billing credits and requests a comparison.
4. **Git & tests hygiene:** Confirm commit behind `6e63b3bb` and tag `deploy-6e63b3bb`; add offline Node unit tests (`validate.js`, `pricing.js`, `pdf.js`, workflow helpers).
5. **Open work-state todos (need Anvesh's "go"):**
   - Run one full test book on cheapest model after fixes/deploy + log cost in P&L.
   - Publish first Instagram demo reel via `/social/instagram/post` once IG connection + approved demo book are ready.
6. **Optional local dev shim:** Build `src/local.js` (`AI_PROVIDER=local` -> [[laptop-ai/Handoff|laptop-ai]] Ollama `qwen3:8b`) for $0 text-step development only.
