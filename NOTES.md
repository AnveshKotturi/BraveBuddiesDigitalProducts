# Brave Buddies: session notes

Read this first in every new session. Update it at the end of every session.

## What it is
Personalised bedtime picture book (PDF) for children 3-8. Parent enters name, age, pronouns, one worry, favourite things, look, dedication; pays with Stripe; the book is made in about 10-20 minutes.
Independent project (not DreamTale). Step 1 = product live. Step 2 = traffic (Reels etc., using Jakeschincariol/instagram-agent-skill + humanizer).

## Where things are
- Live site: https://brave-buddies.anveshkotturi.workers.dev (Cloudflare Worker `brave-buddies`)
- Owner review page: /admin.html (needs ADMIN_KEY)
- Code: C:\Users\anves\Projects\brave-buddies (this folder). Deploy: `npx.cmd wrangler deploy` in cmd (PowerShell blocks npm scripts).
- Storage: R2 bucket `brave-buddies` (orders/, books/, cast/, review/). Daily cron 03:15 UTC deletes anything older than 30 days.
- P&L sheet: https://claude.ai/artifact/2wp14P1Hy64EC7nDdGJJwL
- Old Vercel project `brave-buddies` is unused.

## How a book is made (src/workflow.js)
1. Story (GLM-5.3 on Workers AI, fallbacks gpt-oss-120b, Llama 4 Scout): 12 pages, toolkit, writing rules from the humanizer.
2. Humanizer edit pass on the words.
3. Art director plans each picture from the final words (setting, shot, mustShow, hand roles, characters).
4. Brief checker compares each plan with its words before anything is paid for.
5. Cast and child reference pictures (FLUX.2 klein, 512px); pages with FLUX.2 dev + up to 4 references.
6. Inspector (Llama 4 Scout vision) checks limbs, duplicates, text, setting logic, text match. Max 2 attempts per page; if 2 of pages 1-3 fail the book stops early. Failed books go to the review queue.
7. 32-page square PDF (8x8in): cover, friends page, title page with child portrait, dedication, 12 spreads (picture left, words right), closing, Brave Toolkit, "more friends" teaser, back cover.

## Prices (src/pricing.js)
PL 39 zl, EU 9.99 EUR, US 12.99 USD, CA 16.99 CAD, AU 19.99 AUD.

## Rules from Anvesh
- Use as few tokens as possible. Scripts go through the humanizer.
- No test runs until the build is finalized and he says go. Log every cost in the P&L.
- Pictures must match the words exactly and have no AI mistakes.
- He does the Etsy setup himself (steps given 2026-12-04).

## Waiting on Anvesh
- DONE 2026-12-05: STRIPE_SECRET_KEY (secret, test mode) and SELLER_INFO (plain variable; wrangler.jsonc has keep_vars so deploys don't wipe it). Optional later: STRIPE_WEBHOOK_SECRET, RESEND_API_KEY + EMAIL_FROM + SITE_URL.
- No business registered yet: plan is unregistered activity (limit 10,813.50 PLN per quarter in 2026) IF his residence permit allows running a business; check permit, 60-month rule and BNY contract; accountant for VAT on EU sales.
- Exact Workers AI usage for 2026-12-04 to replace P&L estimates.
- Go-ahead for the next test (one full book, then FLUX.2 [pro] comparison).

## Log
- 2026-12-04: Built on Vercel, moved to Cloudflare. 5 test books (~$4.9 est). Added 32-page format, humanizer pass, art director, brief checker, inspector, review queue + admin page, 30-day deletion. Build finalized pending his review; no test of the latest version yet.

## 2026-12-05 (later): Brave Buddies Studio
- Standalone owner app at /studio (PWA, installable). Same look as the YouTube studio, no 3D office, no animation.
- Views: Overview (KPIs, decision queue, books being made, activity), Orders, Review (Send it / Hold), Agents, Money, Settings.
- Data: POST /api/admin/summary (x-admin-key = ADMIN_KEY secret). Reads last 150 orders from R2.
- Workflow now writes orders/<id>/cost.json (estimated USD: page tries x 0.072 + refs x 0.016 + 4 text passes x 0.005).
- Deployed version 548b82c3. No paid tests run. Build cost: 0.
- Next: user's go for one Stripe test purchase + book; log cost in P&L.

## 2026-12-05: page model switched to GPT Image 2 (not deployed, not tested)
- Page pictures now use `openai/gpt-image-2` (IMAGE_MODEL in wrangler.jsonc), size 1024x1024, quality medium, jpeg. All refs for the page (child + its buddies, max 16) go in `images` as data URIs. Response: image URL (`image` or `result.image`), fetched to bytes; base64 also handled.
- Cast/child refs still FLUX.2 klein. Inspector unchanged apart from sniffing PNG vs JPEG for the data URI.
- Old FLUX.2 dev version: git tag v1.0 (was src/workflow.flux2dev.bak.js).
- cost.json: page tries x 0.055 (GPT Image 2 medium, estimate) + refs x 0.016 + 4 text passes x 0.005.
- Dry run passed. Not verified against the live API: input/response format is from the docs only.
- Next: owner's go for deploy + one test book.

## Git
- Repo: https://github.com/AnveshKotturi/BraveBuddiesDigitalProducts (private).
- Tags: v1.0 = FLUX.2 dev pipeline (deployed 548b82c3). v2.0 = GPT Image 2 page pictures (not deployed).
- Rule: every deploy: commit, push, tag deploy-<version id>. Every build gets committed and pushed.
- Rule: the /studio dashboard must reflect live state (test + in-progress orders, live step, live cost, active image model).

## 2026-12-05: v2 deploy + first GPT Image 2 test book (FAILED, no pictures made)
- Pushed to GitHub. Deployed v2 (9eb54e5e), tag deploy-9eb54e5e.
- Test book testmaya20261205a (Maya, 5, dark, cats + rockets), written straight to R2 + `wrangler workflows trigger` (no Stripe, no ADMIN_KEY needed).
- Story, humanizer, art director, brief check and child ref OK. Page 1 failed 4 times (automatic step retries): "AiGatewayError 2021: Insufficient unified billing credits". GPT Image 2 is a third-party model billed through AI Gateway unified billing (prepaid credits), not normal Workers AI billing.
- Cost estimate: $0.036 (4 text passes + 1 klein ref). No GPT Image 2 charge.
- Next: Anvesh adds AI Gateway unified billing credits on the Cloudflare dashboard, then one re-run on his go.
- Studio fix (deploy 4a8dfd11): summary now lists any order id (the old regex only took 32-hex ids, so direct test orders were hidden); cost.json written after refs and after every page (live cost, with imageModel); rows show AI cost, page tries, model; header shows page model + update time with seconds; refresh every 30s and when the tab is shown; service worker v2 fetches /studio files with no-store and reloads the page when a new version takes over.

## 2026-12-05: consistency build (not deployed, not tested)
- Checked GitHub/skills for each agent (anthropics/skills, cloudflare/skills, instagram-agent-skill, humanizer, picture-book skills). Anvesh chose "build all three, no install": no skill installed.
- A. Character bible: vision model writes a literal description of each reference picture (buddies cached in R2 at cast/<key>.desc.txt, child per order). Text goes into every page prompt.
- B. Scene bible: art director now returns `places` (layout, props, light) and each page names its `place`; pages set in the same place reuse the same description.
- C. Book check: after all pages, one vision call per page compares it with the bible (hair, skin, glasses, clothes, buddy look). Result in orders/<id>/bookcheck.json; drifting pages join the review queue. Studio shows "Book check: ..." per order.
- cost.json: + vision calls x 0.002 (bible + book check, about 13-18 per book, ~$0.03).
- Dry run OK. Next: AI Gateway credits, then Anvesh's go for deploy + one test book.
- 2026-12-05: deployed e52c773 (consistency build) as 68b53e31-7d6a-4573-a492-f08704edbb17, tag deploy-68b53e31. Not tested; waiting for AI Gateway credits.

## 2026-12-05 (evening): scene consistency build (not deployed, not tested)
- Problem: characters and text match OK, but places, props and light drifted between pages (scene bible was words only).
- No installed skill helps here (checked everything installed 2026-12-05); built in src/workflow.js only.
- Place pictures: one empty background per place used on 2+ pages (max 5), GPT Image 2 quality low, orders/<id>/place-<slug>.img, passed as a reference to every page set there.
- Anchor page: the first page in a place that passes inspection also goes in as a background reference for later pages there.
- References are numbered with one job each in the prompt (child, buddies, place = layout only, earlier page = background only).
- Art director also returns recurring `props` (fixed look) and a `time` of day per page; the brief checker can no longer change place/time/props. If no places come back, pages are grouped by setting text.
- Inspector adds a SAME PLACE item; book check also compares the background and props.
- cost.json: + places x 0.02 (estimate). Extra reference images also add input cost per page; real number after the first test.
- Mock dry run (no network): plates made, refs labelled, anchors used, brief checker's wrong place ignored. Branch claude/project-thread-yv227r.
- Next: Anvesh's go for deploy + one test book (needs AI Gateway credits).
- Deployed by Anvesh (Claude Code auto mode refuses wrangler deploy and workflow triggers, even with his go): version d6015d3c, tag deploy-d6015d3c. Also put src/social.js routes live.
- Test book testmaya20261205b (started by Anvesh): failed at the first place picture, "AiGatewayError 2021: Insufficient unified billing credits", although he thought credits were added. Cost $0.046 (estimate), logged in the P&L.
- Dashboard cleanup (his go): the 7 old test orders (3 FLUX v1 books, 1 held, 2 failed, 1 stuck) moved to R2 archive/ (order, status, cost, qa, bookcheck, review JSON kept); their pictures and PDFs deleted (115 objects). Cast pictures kept.
- Next: check AI Gateway credits on the Cloudflare dashboard (AI > AI Gateway > unified billing), then re-run testmaya20261205b (Anvesh runs the trigger).

## 2026-12-05: studio controls (deployed d11133b7-6667-4ac6-b9ab-f53493e7b355, tag deploy-d11133b7)
- Settings view: System (live version id, page model, Reload dashboard = unregister service worker, clear caches, hard reload), Engine Pause/Resume (config/engine.json; while paused checkout says "We're taking a short break from making books. Please come back in a little while." and paid orders wait in queue/ until Resume), Health (last 5 workflow errors + AI Gateway credits status read from saved errors, no paid call), Keys (Set/Missing, never shows values).
- Orders table: Retry (new workflow instance <id>-r<time>, paid or test orders only) and Cancel (terminates the running instance). Both ask to confirm.
- Key editing calls the Cloudflare API (PUT workers/scripts/brave-buddies/secrets) with secret CF_API_TOKEN. Not set yet: Anvesh creates a token with only Account > Workers Scripts > Edit, then runs npx.cmd wrangler secret put CF_API_TOKEN. Values are write-only, never logged or stored in R2. SELLER_INFO is a plain var; replacing it as a secret may be refused by Cloudflare (edit it in the dashboard instead).
- Admin routes: POST only, ADMIN_KEY required, about 60 requests/min per IP per isolate.

## 2026-12-05: Instagram + TikTok traffic plan
- Plan doc: https://claude.ai/artifact/Y57wpzXo2JSGWYiRZ5wzdh (audience, hooks, cadence 1 video/day, UTM funnel, metrics, scripts for first 3 videos).
- Videos: Option A slideshows from one demo book (~$1.10, needs AI Gateway credits), rendered free with ffmpeg. Option B vidIQ AI clips 60 credits/8 s (balance 42). No spend yet, nothing posted.

## 2026-12-05 (evening): Instagram only
- Anvesh dropped TikTok. Instagram only; TikTok code in src/social.js stays but is unused.
- Publisher: Make.com (free). Scenario "Brave Buddies - Instagram reel" (id 9000400, team My Team) exists: webhook -> Instagram for Business "Create a Reel". It is OFF and has no Instagram connection and no accountId yet.
- Upload-Post: account on Free plan (2 profiles, 10 uploads/month). Its "Instagram" profile (@dreamtale.store) is blocked as the 3rd profile. Not used.
- Waiting on Anvesh: link the Instagram account to a Facebook Page, connect it in Make, set MAKE_IG_WEBHOOK secret (the scenario's webhook URL); decide dreamtale.store vs a new Brave Buddies account; AI Gateway credits (~$5) for the demo book (~$1.10).
- marketing/test/ (test render) is gitignored.

## 2026-12-05 (night): Instagram direct posting (built, not deployed)
- Anvesh chose the official Instagram API (Instagram Login) over Make/Postiz/Upload-Post. Make scenario no longer needed.
- Routes (admin key): GET /social/instagram/login (connect once), GET /social/instagram/status, POST /social/instagram/post {name: "v01.mp4" in R2 social/media/, caption} creates a Reel, waits for processing, publishes. POST /social/instagram/publish {container} finishes a slow one.
- Token in R2 social/instagram-token.json (60 days), daily cron refreshes it when < 20 days left.
- Needs secrets IG_APP_ID, IG_APP_SECRET (Meta app, Instagram product, redirect URI https://brave-buddies.anveshkotturi.workers.dev/social/instagram/callback). Not tested against the live API.

## 2026-12-06: room consistency (built, not deployed, not tested)
- Feedback: room, bed, bedding and objects still drift between pages on FLUX.2 klein 4B.
- Art director now gives exact colours/patterns (walls, floor, window side, bed frame, sheets, duvet, pillow, blanket, left/right furniture) and ONE fixed viewpoint per place.
- Place picture is drawn from that viewpoint; a vision call writes a literal room bible from it (R2 orders/<id>/place-*.img.desc.txt) that goes into every page prompt.
- References for FLUX (max 4) now: child, place picture, first passed page in that place, then buddies (before, the earlier page was dropped when 2 buddies were in the scene).
- Page check adds SAME ROOM DETAILS (fail -> redraw); book check also flags different bedding or a moved window.
- Extra cost: ~1 vision call per place + more redraws, about +$0.05 per book at most.

## HANDOFF (2026-12-06): state for the next agent
Also saved in claude-mem (project brave-buddies, title "Brave Buddies handoff 2026-12-06"; work_state list "brave-buddies").
- Live now: deploy-c16277a1 = commit 008a069 (FLUX.2 klein 4B default pages, per-page light, duplicate-animal check, continuity, calmer book check). Earlier tags: deploy-9eb54e5e, 4a8dfd11, 68b53e31, d6015d3c, d11133b7.
- Not yet live: b0100ea final release reviewer (picture vs page text, whole book vs order; unapproved books held), a91e532 Instagram direct posting, 5b87c32 room consistency. All on branch claude/instagram-direct (laptop checkout is on it).
- Branches: main (behind), claude/project-thread-yv227r (scene consistency + reviewer, PR 1), claude/instagram-direct (everything above, PR 2), claude/project-thread-1r3h16. gh CLI is not installed on the laptop; check PRs on GitHub.
- 2026-12-06 13:10 CET: DEPLOYED claude/instagram-direct as 2eccc8a7, tag deploy-2eccc8a7 (reviewer, room consistency, Instagram). Instagram code switched to Unified login (Facebook Login for Business, graph.facebook.com) because the Meta app is "newer" and has no Instagram-Login setup. IG_APP_ID = Meta app ID, IG_APP_SECRET = Meta app secret; both currently PLAIN dashboard variables (should be encrypted). Optional IG_CONFIG_ID. IG account must be linked to a Facebook Page. Next: Anvesh opens /social/instagram/login?key=<Studio key> once.
- 2026-12-06 15:05 CET: deploy 212689a0 (tag deploy-212689a0): Facebook Page Reels. Same login stores page_id + page_token (prefers Page named "brave buddies"). POST /social/facebook/post {name, caption}; POST /social/instagram/post {name, caption, facebook:true} posts both. Scope adds pages_manage_posts. Decision: Brave Buddies posts from @dreamtale.store (linked to FB Page "brave buddies"). Next: Anvesh opens /social/instagram/login?key=<Studio key> once (not done yet as of 15:05). Nothing posted.
- (old) In progress 2026-12-06: deploy of claude/instagram-direct. Blocked on Anvesh typing IG_APP_ID and IG_APP_SECRET into `npx.cmd wrangler secret put` (Terminal tab "IG secrets"). Then: `npx.cmd wrangler deploy`, tag deploy-<id>, push, then Anvesh opens /social/instagram/login?key=<ADMIN_KEY> once (key = his Studio login key, never in chat).
- Secrets set on the Worker: ADMIN_KEY, STRIPE_SECRET_KEY (test mode). Missing: IG_APP_ID, IG_APP_SECRET, CF_API_TOKEN, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY.
- Blocker for any test book: AI Gateway unified billing credits are empty (AiGatewayError 2021). Topping up is Anvesh's job. Last test book testmaya20261205b failed for this.
- Next after deploy: offer one test book on the free/cheapest model (needs credits + his go), log cost in P&L, then first demo reel for Instagram.
- Standing rules: wait for Anvesh's "go" before deploying, paying, posting; no paid run without go; cheapest model first, better model only with estimate + improved prompt + go; spend ceiling 400 PLN/month (shared with YouTube); kids' faces never real; story/script text through humanizer; commit+push every build, tag deploy-<id>, update this file; never put secrets in chat/commits/memory; short low-token replies; times in CET.
- Owner: Anvesh (CET). Instagram uses his Meta app (Instagram product); its ID and secret are only in Worker secrets.

## HANDOFF 2026-12-06 16:45 CET — Marketing/reels agent (branch claude/project-thread-mt3us6, based on claude/instagram-direct)
Focus: Brave Buddies ONLY (money maker). Reels sell the Brave Buddies order page. DreamTale on hold.
Live: deploy-212689a0 (IG @dreamtale.store + FB Page "Brave Buddies" connected). Stripe switched to LIVE by Anvesh.

Worker secrets now: ADMIN_KEY, IG_APP_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, EMAIL_FROM (Brave Buddies <books@dreamtale.store>), SITE_URL (https://brave-buddies.anveshkotturi.workers.dev) — last two set by agent 6 Dec.
PROBLEMS TO FIX (Anvesh, on laptop):
- Secret is named "RESEND-API-KEY" (hyphens); code reads RESEND_API_KEY. Re-run `npx.cmd wrangler secret put RESEND_API_KEY --name brave-buddies`, then `npx.cmd wrangler secret delete RESEND-API-KEY --name brave-buddies`.
- "Stripe_Agent_Secret_Key" is NOT read by code. If STRIPE_SECRET_KEY is still the test key, put the live key into STRIPE_SECRET_KEY (`... secret put STRIPE_SECRET_KEY --name brave-buddies`), then delete Stripe_Agent_Secret_Key. Prefer a restricted key (Checkout Sessions write) over full access.
- Resend: domain dreamtale.store must be Verified (DNS records added in Shopify > Domains) or emails fail.
- Webhook endpoint: /api/stripe/webhook, event checkout.session.completed (Anvesh says done).
Tests to run before confirming (no real charge without his go): GET status shows webhook+email true; Stripe test event to webhook; email to Anvesh; then ONE real purchase by Anvesh + refund.

APPROVED WORKFLOW (build on branch, do NOT deploy without go):
1. Stage 1: marketing demo book made, shown on dashboard; approval does NOT publish it.
2. Stage 2: agents make 14 IG reels + 14 FB posts (1 week), schedule 08:00 + 19:30 CET; one "Approve & launch" card on dashboard (book + all reels + posts + schedule) posts everything + puts book live.
3. Nightly 22:30 CET: pull IG/FB insights (3s hold, watch time, shares, saves, link clicks) + Stripe sales by UTM; score hook types; write "what worked" to dashboard + R2 social/learnings.json; feeds next bundle prompts; may reorder approved-not-posted reels, never edit them.
4. Each reel unique: story moment + hook type (mystery/question/wait-for-it/parent pain), cover by 6s, CTA "link in bio". Script via humanizer. Kids illustrated, never real.
Design: render reels with marketing/reel.py (ffmpeg) on GitHub Actions (free), triggered by worker repository_dispatch (needs a GitHub token secret); upload mp4 to R2 social/media/; worker cron (add "0 7 * * *","30 18 * * *" UTC) posts due items from R2 social/queue.json via existing postInstagram/postFacebook; nightly cron "30 21 * * *".
Insights need scopes instagram_manage_insights + read_insights -> Anvesh re-opens /social/instagram/login?key=<Studio key> once after deploy.
Open question: what "put the book live" means for Brave Buddies (personalised) — likely add the demo book as a sample/theme on the order page. Ask Anvesh.
Cost estimate: ~10-20 PLN/month (demo books ~4/month; render free; text model free tier). Log in P&L.

## 2026-12-06 17:00 CET: Marketing tab, stage 1 + 2 approvals (branch claude/project-thread-caa8uo, not deployed yet)
Anvesh's go (16:48): one demo book (~1.2 PLN, FLUX.2 klein), 2 reels + 2 FB posts rendered free, dashboard approval card, deploy. Nothing posted, nothing listed.
- src/marketing.js: R2 social/current.json = today's bundle {date, bookId, reels[2], posts[2], stage1, stage2}. Admin POST routes: /api/admin/marketing (read), /marketing/demo (starts demo book: fictional Mila, 5, dark; order.demo=true, test=true, no email), /marketing/approve {stage:1|2}, /marketing/upload?reel=i (mp4 body).
- Public GET: /social-media/<file>.mp4 (range support) and /demo-page/<orderId>/<n> (only for demo orders).
- Studio: new Marketing tab + decision-queue card. Stage 2 unlocks after book approval and rendered reels. Stage 2 approval is only recorded: posting cron (08:00/19:30) and "put book live" are NOT built yet.
- Reel/caption text is fixed in src/marketing.js (humanized), uses only fixed cast facts so it can't contradict the story. FB posts = a book page + caption.
- marketing/make_reels.py (laptop): needs Pillow + ffmpeg; refuses until stage 1 approved; renders with reel.py and uploads.
- Next: posting cron reading approved bundle, 14-reel weekly bundle, nightly insights, decide what "book live" means.

## HANDOFF 2026-12-07 22:30 CET: audit of live state + local-model (proxy) analysis
Hermes agent session. No code changed, nothing deployed, nothing posted, no paid call. Read this before the older sections: where they disagree, this one was checked against Cloudflare on 7 Dec.

### Checked on Cloudflare (wrangler, read-only)
- wrangler on the laptop is logged in (OAuth) to account cea1cf3c...; scopes include workers write and ai write, no billing scope.
- Latest deployment: version 6e63b3bb, 2026-12-06 22:55 CET (before it 4a6bb5a9 at 17:29 CET). Neither has a deploy-<id> git tag; the last tag is deploy-212689a0.
- Live /studio/studio.js is byte-identical to branch claude/project-thread-caa8uo HEAD (dea7461). So the Marketing tab build IS live and the "not deployed yet" line in the 17:00 section is stale. Only studio.js was compared, not the worker source.
- Secrets on the worker (names only): ADMIN_KEY, EMAIL_FROM, IG_APP_SECRET, RESEND_API_KEY, SITE_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. The misnamed RESEND-API-KEY and Stripe_Agent_Secret_Key are gone. Not there as secrets: CF_API_TOKEN (the Studio keys panel cannot set keys without it) and IG_APP_ID (a plain variable if set; not checked).
- Live site: / -> 200; /api/config -> open:true, seller text set; unsigned POST /api/stripe/webhook -> 400, so the webhook secret is configured; unknown order -> 404.
- Engine: R2 has no config/engine.json, so the engine is NOT paused. That file is an R2 object, not a repo file.
- R2 social/current.json: bundle of 2026-12-06, demo book f6653735576045029832df233c5341e7, stage1 null, stage2 null, no reels rendered.
- That demo book: cost.json = 17 page tries, 1 ref, 1 place, 28 vision calls, FLUX.2 klein 4B, $0.113 (formula estimate). The page pictures exist; /demo-page/<id>/0 serves a valid 888 KB JPEG. status.json = failed, "Held by quality check..." written 19:06 CET (that text comes from the Studio refund-note action).
- Why it was held (from R2): release-review.json flags pages, e.g. page 6 "picture does not show Juniper, Mila, or Pippin, who are mentioned in the text". bookcheck.json lists page 0 as drift although its "differences" say the child and the fox match the description (vision model noise, a false positive).
- So @cf Workers AI models ran fine on 6 Dec. The "Insufficient unified billing credits" error was hit with GPT Image 2 (third-party, billed through AI Gateway). The credit balance itself was not checked.

### Not checked
Stripe live vs test (Studio shows it; needs the Studio key), any payment, email sending and the Resend domain, the Instagram/Facebook connection, the deployed worker source, the AI Gateway credit balance. The repo has no automated tests (`npm test` is the npm stub), so "working" in older notes means "ran once by hand".

### Open risk (needs Anvesh's decision)
Orders are open and the engine is running. The only book made on the current build was held by the release review. If Stripe is live, a customer can pay now and get a held book. Either pause the engine in Studio until one test book passes, or accept it.

### Local AI on the laptop (RTX 4050 Laptop, 6 GB VRAM)
- Ollama 0.40.21 on 127.0.0.1:11434, models in Projects\laptop-ai\data\ollama:
  - qwen3:8b (Q4_K_M): text, tools, thinking. Tested, answers.
  - qwen3-vl:4b: vision. Installed, not tested.
  - qwen3-uncensored:8b = hf.co/mradermacher/Huihui-Qwen3-8B-abliterated-v2-GGUF:Q4_K_M (one file, two tags). This is the only uncensored model. Do NOT use it for Brave Buddies text: it has its refusals removed and the laptop's own HOW-TO-RUN-THE-MODELS.txt says "NOT for children's stories".
- Studio server 127.0.0.1:8001 (scheduled task LaptopAI-Studio): POST /image (Z-Image Turbo: prompt, width, height, steps, seed; NO reference-image input), /tts (Qwen3 TTS, Chatterbox), /upscale (RealESRGAN). One model in VRAM at a time.
- Laptop AI 127.0.0.1:8000 (task LaptopAI): /chat, OpenAI-style /v1/chat/completions, /transcribe (Whisper), /tts (Kokoro), /remove-bg, /sentiment, /forecast. Needs the bearer token from laptop-ai\.env (admin-only file; never read it into chat).
- Tailscale: Funnel is ON, https://win-9kgamj17kbv.tailc956f5.ts.net -> 127.0.0.1:8000. Funnel means reachable from the public internet (token-protected), although laptop-ai\README.md says tailnet-only. Fine if the Crowns hub needs it; otherwise `tailscale serve` is the private option. Anvesh's call.
- Pinokio (C:\pinokio) has Wan2GP installed (video). No ComfyUI, no LM Studio found.

### Measured on 7 Dec
- qwen3:8b: 12.2 tokens/s, 13 s load, runs 30% CPU / 70% GPU because it does not fit in 6 GB. Ollama's default context here is 4096 tokens, too small for the story and art-director prompts, so num_ctx must be raised (more CPU share, slower). A 12-page story JSON is about 2.5-4k tokens, so 3.5-5.5 min per text pass; the book has 4 passes plus the release review.
- Quality sample (2-page toy prompt, not the real system prompt): used "whispered", a fluttering heart and "a big, quiet monster waiting" in the dark, all against the HUMANIZE and safety rules.
- Z-Image Turbo at 1024x1024, 9 steps: my request did not finish inside 590 s from cold. studio.log shows 4 min 42 s to load, then 78-107 s per step, so about 12-16 min per picture once loaded. HOW-TO says about 6 min at 1280x720.

### Verdict: laptop models as a proxy for the live book pipeline = no
- Money: a whole book on Cloudflare with klein 4B cost $0.113 (about 0.45 PLN) against a 39 zl / 9.99 EUR price, roughly 1% of revenue. That is the most a proxy could ever save per book.
- Time: the demo book needed 19 pictures. At 12-16 min each that is 4-5 hours per book on the laptop, one book at a time. The order page and the reel captions promise "about 15 minutes".
- Electricity for 4-5 hours of GPU work (rough guess: 100 W, about 1 PLN/kWh) is about the same 0.4-0.5 PLN, so there is no saving even before counting time.
- Quality: Z-Image takes no reference pictures, so the child, buddy, place and anchor-page references (everything built 5-6 Dec for consistency) would be lost. An 8B writer and a 4B inspector are weaker than GLM-5.3 and Llama 4 Scout, and the current inspector already gives false positives.
- Reliability: a paid order would depend on one laptop being on, plugged in, online, and not busy with The Quiet Universe or DreamTale jobs (they share the same GPU through the hub). A Worker would also have to hold a request open for 10+ minutes through Funnel; that would need a queue-and-poll design. Not tested.
- Where the laptop does make sense (all free, none time-critical): (1) developing and testing the TEXT steps (story, humanize, art direction, brief check) against qwen3:8b without touching Cloudflare; (2) reel voice-overs with /tts; (3) /upscale for reel or thumbnail pictures; (4) Whisper subtitles for reels.

### Suggestions, in order
1. Decide the open risk above (pause engine or not) and confirm Stripe mode in Studio.
2. Fix what held the demo book before any new marketing: (a) book check false positives: the model returns same:false while every "difference" says it matches; ask only for a list of real differences and treat an empty list as same, or drop entries that say "match"; (b) page 6 was painted without the characters its text names: check that page's brief and qa-p6.json in R2 orders/f665.../. Both are leads read from the R2 JSON, not reproduced.
3. Keep production on Cloudflare with FLUX.2 klein 4B. GPT Image 2 stays blocked until AI Gateway unified billing has credits (Anvesh, dashboard: AI > AI Gateway).
4. Tag the live version (deploy-6e63b3bb) once someone confirms which commit it is, and correct the stale "not deployed" line.
5. Optional local text dev mode, designed but NOT built: src/local.js exporting ai(env) that returns env.AI, or when AI_PROVIDER=local a shim with run(model, input): chat inputs go to Ollama /api/chat (think:false, format:"json" when response_format is json_object, options.num_ctx 16384, keep_alive 0, images as base64 for vision) and return {response}; picture inputs go to the studio /image and return {image: base64}. Replace the 9 `env.AI.run(` calls in src/workflow.js with `ai(env).run(`. Run it with a separate wrangler.local.jsonc that has NO "ai" binding (so a local run cannot spend money) and its own model vars (TEXT_MODEL=qwen3:8b, VISION_MODEL=qwen3-vl:4b); ADMIN_KEY for local in .dev.vars (gitignored). Local runs must log $0 in cost.json and need longer step timeouts than RETRY's 5 minutes.
6. Add real tests: validate.js, pricing.js and pdf.js can be tested with node and no network.
7. CF_API_TOKEN is still missing if the Studio keys panel is wanted.

### What this session touched
- Cloned the repo to C:\Users\anves\Projects\brave-buddies-clone (branch main, which is far behind) and ran npm install there. It is redundant and can be deleted; the working copy is C:\Users\anves\Projects\brave-buddies.
- Ran `wrangler dev --remote` once from that clone: it uploaded the old main assets to a Cloudflare preview session. Not a deployment; the live site was checked afterwards and still matches this branch.
- Started one Z-Image picture on the studio server (it kept running after the request timed out and has finished; the model is still loaded in VRAM).
- Wrote and then deleted a stray file under C:\Users\anves\.hermes\skills\brave-buddies.
- Early in the session the analysis was done on the stale main clone and said "all working, secrets missing, repo incomplete". That was wrong; this section replaces it.
- claude-mem: the automatic observer is signed out since 2026-12-06 12:42 CET ("The credential store holds no Claude Code login"), so sessions are not recorded by themselves. Fix: `claude auth status`, then /login or `claude setup-token`. An explicit save still worked: memory #12 "Brave Buddies handoff 2026-12-07" (project brave-buddies) is a short copy of this section.

### Needs Anvesh
Stripe mode + engine decision; AI Gateway credit balance (only if GPT Image 2 is wanted); go for any test book, deploy or post (rules unchanged); whether Funnel should stay public.

## 2026-12-09 08:25 CET: Swarm hardening + 500-copy bundle/growth readiness + Obsidian vault (`v2` on GitHub, NOT deployed to Cloudflare)
Two-wave parallel swarm (8 workers across Wave 1 & Wave 2), merged cleanly with zero conflicts and verified offline (48/48 tests pass, `esbuild` bundle OK, Python compile OK, PowerShell AST OK, 0 secrets). Pushed to GitHub on branch `v2` (and `claude/project-thread-caa8uo`, annotated tag `v2.1`); live Obsidian vault synced at `C:\Users\anves\Projects\obsidian-memory`. Nothing deployed to Cloudflare, posted, or billed.

### Wave 1 (hardening, pipeline, security, social, tests, memory seed)
- **Pipeline (`src/workflow.js`, `src/workflow-helpers.js`, `src/pdf.js`):** Fixed all 7 `?? r` envelope silent-pass bugs + expected-key validation; fixed book-check false positives (`driftDiffs`); fixed missing characters (`normaliseCharKeys` case-insensitive + text merge + FLUX 4-ref priority + no extra named characters in story prompt); fixed `flux()` `steps`/`seed` appended before `new Response(form)`; Resend `res.ok` check + HTML-escaped email; vision outages fail closed (`unchecked`); `NonRetryableError` on billing/401/403; 15-min timeouts + chunked `Promise.all` vision loops; replay-safe cost counts; R2 `fonts/` cache + `r.ok` check in `src/pdf.js`.
- **Security & Studio (`src/index.js`, `src/admin.js`, `public/*`):** Constant-time `safeEqual` across admin + webhook checks; rate-limited `/social/*` admin routes; ID validation + `ready` guard on `refund-note`; persisted `orders/<id>/email.json` so `/api/admin/release` emails customers; lighter `/api/admin/summary` (40 newest + `orders/_index.json`); 90s visibility-gated Studio polling + lazy marketing fetch; strict CSP on `/studio` (`public/_headers` + Worker header); `type="password"` on `admin.html`; `sw.js` `r.ok` cache check.
- **Social & Marketing (`src/social.js`, `src/marketing.js`, `marketing/reel.py`, `wrangler.jsonc`):** Removed `?key=` admin URL auth (replaced with 60s single-use nonce via `POST /social/instagram/login-link`); split IG publishing into `createInstagramContainer`/`publishInstagramContainer`; `debug_token` + `page_token` resilience + insights scopes (`instagram_manage_insights,read_insights`); unified RFC 9110 Range/HEAD media serving; Facebook photo posts (`postFacebookPhoto`); scheduled crons (`0 7 * * *`, `30 18 * * *`, `30 21 * * *`) gated behind `stage2.approvedAt` AND `POSTING_ENABLED === "on"` (default OFF); fixed `reel.py` font fallback & Windows forward-slash concat paths.
- **Tests (`tests/`, `package.json`):** Offline `npm test` (`node --test tests/`), zero added dependencies.
- **Memory seed (`obsidian-seed/`):** Cross-project vault seed (`Brave Buddies`, `laptop-ai`, `DreamTale`, `Quiet Universe`), `Index.md`, `MEMORY-PROTOCOL.md`, `SETUP.md`.

### Wave 2 (500-copy / 10,000+ PLN readiness + Obsidian PS1 installer)
- **Multi-book bundles & prepaid credits (`src/pricing.js`, `src/bundles.js`, `src/validate.js`, `src/index.js`, `src/admin.js`):** 4 tiers per market (`single`, `pack2`, `pack3`, `pack5`: PL 39/64/89/129 zł, EU €9.99/16.99/22.99/32.99, US $12.99/21.99/29.99/42.99, CA, AU); idempotent `BB-XXXX-XXXX` prepaid credit codes minted on Stripe payment completion (`ensureBundleCredits`), live `GET /api/credit/:code`, `POST /api/redeem` (with automatic refund on launch failure), admin `POST /api/admin/grant-credit` for creator outreach; UTM capture & storage; `/api/sample` public preview endpoint; `/api/admin/summary` `goal` tracker (copies/500, est. net PLN/10,000, bundle & UTM breakdown).
- **Storefront & Studio (`public/index.html`, `public/app.js`, `public/order.html`, `public/style.css`, `public/studio/*`):** Fixed stale "10-page" copy -> accurate 32-page book; bundle selector cards + collapsible redeem box + `?code=` auto-apply; live sample book preview section; `order.html` stale timer raised 10m -> 25m + prepaid bundle code card with copy button; Studio Overview 2-week goal panel & Orders bundle/UTM columns.
- **Weekly marketing, Playbook & Obsidian installer (`src/marketing.js`, `marketing/LAUNCH-PLAYBOOK.md`, `obsidian-seed/setup-obsidian.ps1`, `obsidian-seed/SETUP.md`):** `planWeek()` 14-reel + 14-FB-post 7-day planner + `POST /api/admin/marketing/plan-week`; Stage-2 approval publishes `social/sample.json` ("put book live"); 14-day launch playbook with unit economics & Poland 2026 `10,813.50 PLN/quarter` unregistered-activity warning; idempotent PowerShell 5.1 Obsidian + Local REST API + dual `mcp_config.json` installer (UTF-8 no-BOM).

### Needs Anvesh to go live
1. Confirm "Trust author and enable plugins" in Obsidian (if prompted) and refresh MCP Servers in Antigravity (`C:\Users\anves\Projects\obsidian-memory` is synced).
2. Give "go" to `npx.cmd wrangler deploy` (`v2` branch + `v2.1` tag are on GitHub), confirm Stripe mode & Resend `dreamtale.store` DNS, rotate `ADMIN_KEY` (since `?key=` was used earlier), re-auth IG via the new nonce login link (to grant insights scopes), run 1 FLUX.2 klein test book, and set `POSTING_ENABLED=on` only when ready to auto-post.
3. Legal check before crossing **10,813.50 PLN/quarter** gross revenue (Poland 2026 unregistered activity cap; see `marketing/LAUNCH-PLAYBOOK.md`).

## 2026-12-09 19:45 CET: Free local pipeline built + free reels verified ($0), toolkit fix (branch claude/project-thread-caa8uo, NOT deployed)

Asked by Anvesh: make everything work, run rigorous testing on the free versions first, no money on producing videos. Everything below was free: no deploy, no paid call, no post, nothing left running.

### Checked now (read-only or $0)
- Live is still the 6 Dec build: `/studio/studio.js` and `/app.js` hash byte-for-byte equal to commit dea7461 (6 Dec 15:52 UTC); newest Cloudflare deployment remains 6e63b3bb (6 Dec 21:55 UTC). The asset diff vs this branch is exactly the un-deployed v2 work.
- `/api/config` (live): keys are only `market, markets, open, seller, worries` — `open: true`, seller set, and NO bundle data (the live build predates bundles/UTM/sample; those are v2-only). Secrets (names only): ADMIN_KEY, EMAIL_FROM, IG_APP_SECRET, RESEND_API_KEY, SITE_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. IG_APP_ID still a plain dashboard var; CF_API_TOKEN absent.
- `npm test`: 57/57 offline tests pass (48 existing + 8 local-shim + 1 repairToolkit).
- Local worker (`wrangler dev -c wrangler.local.jsonc`, NO `ai` binding by design): boots in ~6 s; routes return expected codes (summary 200 with key / 403 without, marketing `{bundle:null}`, credit/redeem 404/400, checkout 503 without Stripe, unsigned webhook 503, unknown order/demo-page 404); `POST /api/admin/test-book` started a real local Workflow (status "generating / Writing the story"). Wrangler was stopped afterwards.
- Free text pipeline, real `BookWorkflow` on qwen3:8b through the new local shim: all four steps accepted at their own gates; measured story 169.9 s, humanize 60.5 s, art-direction 181.8 s, brief-check 129.2 s (~9 min total); `cost.json` `usd: 0`. Output: "Mila and the Starry Night", 12 pages, cast Juniper/Otis/Luna + Grandpa Willow, 2 places, 3 props. Stopped by design before the first cast picture.
- Free vision, qwen3-vl:4b through the shim: valid JSON in 10 s — "A girl with curly hair is lying in bed, holding a cat, in a cozy bedroom decorated with stars on the walls, a window showing a moon, and shelves with books and toys." (qwen3-vl:4b ignores `think:false`; without the shim's new `/no_think` prefix + token headroom the answer is cut off/empty.)
- Free reels: both bundle reels rendered locally by `marketing/reel.py` from demo book pages fetched via `/demo-page/...`: 1080x1920 H.264/yuv420p 30 fps + silent AAC, 16.000 s each, 3,671,916 and 3,677,039 bytes, faststart (moov before mdat). Frames inspected: text cards clean, character/room consistent; minor content pairing note (reel 2's page-8 caption names the owl/moth while that frame mainly shows the girl + cat + stars). Files copied to `marketing/test/reel1.mp4` and `reel2.mp4` (gitignored). Nothing uploaded or posted.
- Free picture, Z-Image Turbo through the shim (`node tools/local-run/image-test.mjs`): 768x768 RGB PNG in 372 s cold including model load (937,720 bytes; quicker than the 7 Dec 12-16 min estimate because 768px is cheaper), coherent with no artifacts. Saved at `tools/local-run/out/zimage-test.png` (copy in `marketing/test/`).
- Demo book pages still served (200 image/jpeg, ~800-890 KB each for n = 0,2,3,5,6,8,10,11). A 0-byte reading with `curl -o /dev/null` is a git-bash quirk, not a server bug.
- Engine state: `config/engine.json` absent in R2, so the live engine is RUNNING and checkouts are open.

### Built (on branch; nothing deployed)
- `src/local.js` — the AI seam: `ai(env).run()` returns `env.AI` unless `AI_PROVIDER=local`, then Ollama text/vision + studio `/image` (multipart flux and gpt-image-style JSON parsed; prompt clipped to the studio's 4000-char cap; refs dropped because Z-Image takes none). Production behavior unchanged when the var is unset.
- `wrangler.local.jsonc` (no `ai` binding) + `.dev.vars` dummy ADMIN_KEY (gitignored).
- `tools/local-run/`: `run.mjs` harness (real BookWorkflow, module stubs, fake R2 on disk, stop-before list, step JSONs + summary in `out/`, gitignored), hooks/resolve-hook/stubs, `image-test.mjs`, `vision-test.mjs`. `npm run local:book`.
- `repairToolkit()` in `src/workflow-helpers.js` + test: the humanize pass let a malformed toolkit tip through (`{" ": "Follow the light", "line": ...}`); the PDF would print "undefined: Follow the light...". Now repaired (wrong-key salvage) or drafts used.
- `package.json`: `type=module` + `local:book` script; `.gitignore`: `tools/local-run/out/`.

### Found but not fixed (free-model quality; cloud models untouched)
- qwen3:8b misses the age-5 length brief: 14-25 words/page vs 40-55 (248 vs ~550 words). No length enforcement in the workflow.
- Humanizer rule breaks in the sample: "whispered" x2 (allowed once); 6/12 pages open with "Mila"; art director reused "from the doorway" 8/12.
- Local limits by design: no reference pictures (consistency lost), hours per book, one model in VRAM.

### Not checked
Stripe live/test mode beyond the key being set; a real payment; email/Resend domain; the Instagram connection; AI Gateway credit balance; shared YouTube spend. IG login re-auth still pending.

### Needs Anvesh
1. Go for `npx.cmd wrangler deploy` of v2 (tag v2.1 is on GitHub) — the deploy is free; then rotate ADMIN_KEY, re-auth IG via the nonce login link; `POSTING_ENABLED` stays off until he says on. Note: engine running + orders open means customers can order on the new build the moment it is live.
2. Video: the $0 path is proven (local ffmpeg reels). The two preview reels are in `marketing/test/` (gitignored); a fresh demo book on FLUX.2 klein would cost ~$0.11 and needs his go — the current demo book is held by release review, so its pages are sample-grade.
3. Optional: decide whether to try a full local book (`npm run local:book -- --stop=`, hours of GPU) or a cloud test book (~$0.11 / ~15 min) once deployed.

### What this session touched
- Repo: files above, committed locally only (push blocked by the Git credential window; commit not on origin at handoff time).
- Machine: `wrangler dev` on :8787 started and killed; free Ollama/studio jobs ran on the laptop GPU; one Z-Image test picture (768x768, studio default 9 steps) requested; nothing left running.
- Unrelated junk in the repo root, NOT touched: `bbcf.zip` (gitignored), `ComponentTale/`, `TaleManager/`, `MiddlewareManager/`, `Ponytail/`, `functions/`, `index.js`, `imports.test.js`, `IDEA.md`, `.Rhistory`, `marketing/__pycache__/` — an old npm-style extraction (1985 timestamps). Suggest reviewing and removing.
- Background services (studio :8001, Ollama :11434, Laptop AI :8000) were already running; only the jobs listed above were started.
- claude-mem: observer still signed out; no claude-mem tool connected in this session, explicit save could not run either.

## 2026-12-09 (evening): deploy-ideals check — production stays Workers AI, local stays opt-in

- Live is still the 6 Dec build: newest deployment 6e63b3bb (2026-12-06 21:55 UTC); /studio/studio.js and /app.js hash-equal commit dea7461. The v2 + local-seam branch is NOT deployed.
- Live version bindings (`wrangler versions view`): env.AI present; TEXT/VISION @cf models; IMAGE_MODEL and REF_MODEL @cf/black-forest-labs/flux-2-klein-4b; no AI_PROVIDER and no LOCAL_* vars; crons only "15 3 * * *". Demo book f665.../cost.json: klein 4B, $0.113.
- Branch build (`wrangler deploy --dry-run`, no upload): same env.AI binding and @cf models, no AI_PROVIDER. `src/local.js` returns env.AI unless AI_PROVIDER=local; `wrangler.local.jsonc` sets it and has NO ai binding; cost.json is usd 0 only in local mode.
- Added `tests/deploy-ideals.test.js` (imported in `tests/index.js`): fails the suite if production loses env.AI, gains AI_PROVIDER/LOCAL_* vars or a non-@cf FLUX default, or if the local config gains an ai binding. `npm test`: 58/58 pass.
- Not checked: Stripe mode, email/Resend, Instagram connection, AI Gateway credits. No deploy, no paid call, nothing posted.

## 2026-12-09 (night): v2 DEPLOYED LIVE + sell-worldwide-except-Poland + Google Drive + disk freed

### Deploy (Anvesh's go given)
- **LIVE: version a57fef61** (first 9ccdffcc, caught a missing import → fixed → redeployed a57fef61). Tag `deploy-a57fef61` pushed. Branch @ `048951c`.
- Live smoke: / /links /order /studio/ /demo-page/… 200; /api/config from PL IP → market EU, sellable false, bundles €9.99/16.99/22.99/32.99, open true. POST /api/checkout market=PL → 403 (nothing created).
- Note: /links.html and /order.html 307-redirect to clean URLs /links, /order — use those (IG bio = /links).

### Selling policy: worldwide EXCEPT Poland
- src/pricing.js: `displayMarket()` (PL→EU display) + `saleBlocked()` (PL visitor OR PL-market order). /api/config hides PL market + `sellable` flag; /api/checkout returns 403 for PL; public/app.js shows friendly notice to PL visitors.
- **Override for own testing from PL:** `npx.cmd wrangler secret put SELL_PL` → `on` (lifts block), delete secret to enforce.
- Tests: 61/61 (added displayMarket/saleBlocked tests + an index.js import guard — the missing import was the first deploy's bug).

### Google Drive + reels
- Drive connected (his "first project" OAuth client; scopes gmail/calendar/drive/sheets/docs/contacts; token ~/AppData/Local/hermes/google_token.json). `Brave Buddies/{reels,posts,books,pages}` created; 3 reels + 11 pages + post previews uploaded.
- `marketing/drive_sync.py` (init/push/ls) + `reel_v2.py --drive` auto-uploads finished reels.
- Lanternlight reel 1 final w/ purchase CTA: marketing/test/lantern-reel1.mp4.

### Disk (freed 10.2G → 87G free; ~77G)
- Done: Temp cleared; Recycle Bin emptied; `brave-buddies-clone`, `C:\DRIVER` + `C:\Drivers` (duplicates), GTA IV+V repacks recycled + bin emptied. Verified gone.
- **Held for decisions:** `forge-studio` 66G (local image+video studio, engine/ holds models). **RESOLVED: KEPT — tested working 2026-12-09** (SDXL image ~40s render + LTX video ~3min, both $0; fixed its no-preset crash + port collision with C:\Users\anves\ComfyUI, repointed to ComfyUI port 8189; studio runs at 127.0.0.1:7800). `pinokio` 9.2G: **RESOLVED — Wan apps (`wan.git`, `wan2gp-amd`) removed as redundant (forge ships WAN 2.2 5B + model), uv/app caches cleared; core kept (454M).** laptop-ai HF cache 41G still unpruned (models in use). Hibernation 9.5G: needs Anvesh to run `powercfg /h off` as admin. Disk: 10.2G → 96G free so far.
- Scans for Windows/PF/AppData still running at handoff.

### Still needs Anvesh
1. Rotate ADMIN_KEY (recommended): `npx.cmd wrangler secret put ADMIN_KEY` with a new value.
2. Re-auth Instagram via nonce login once; posting stays off until POSTING_ENABLED=on + his go.
3. Test book: from PL needs SELL_PL=on temporarily; ~$0.11 on klein 4B; his go before paying.
4. Two profile edits: IG bio → /links ; FB page website → root URL.
5. Admin (`powercfg /h off`) for hiberfil; decisions on forge-studio / pinokio / laptop-ai cache.
