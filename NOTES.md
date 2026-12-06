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
