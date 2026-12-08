---
project: Brave Buddies
date: 2026-12-08
status: active
---
# Brave Buddies: Decisions

Navigation: [[Index]] | [[Brave Buddies/Handoff]] | [[Brave Buddies/Rules]] | [[Brave Buddies/Open risks]]

- **2026-12-04 — Move from Vercel to Cloudflare Workers + R2 + Workflows:** Hosts worker `brave-buddies`, R2 bucket `brave-buddies`, 32-page 8x8 in square PDF pipeline, 30-day auto-deletion cron (`03:15 UTC`), humanizer pass, art director, brief checker, vision inspector, and `/admin.html` review queue. Old Vercel project retired.
- **2026-12-05 — Owner PWA at `/studio`:** Standalone installable dashboard (`Overview`, `Orders`, `Review`, `Marketing`, `Agents`, `Money`, `Settings`) backed by `POST /api/admin/*` with `ADMIN_KEY`, Engine Pause/Resume via R2 `config/engine.json`, Retry/Cancel controls, and per-order `cost.json`.
- **2026-12-05 — Build consistency in-house ("build all three, no install"):** Anvesh chose custom character bible, scene/place bible + background plates + anchor pages, room bible (fixed viewpoint & exact colours/bedding), book check, and final release reviewer in `src/workflow.js` rather than installing third-party skills.
- **2026-12-05 / 2026-12-06 — Image model: `FLUX.2 klein 4B` in production:** `openai/gpt-image-2` (`v2.0`) hit `AiGatewayError 2021` (requires prepaid AI Gateway unified billing credits). `@cf` `FLUX.2 klein 4B` runs on standard Workers AI (~$0.113/book, ~1% of retail price) and remains the production default.
- **2026-12-05 — Instagram only; drop TikTok:** TikTok dropped by Anvesh (unused code left in `src/social.js`). Official Meta API chosen over Make.com (scenario `9000400` retired), Postiz, and Upload-Post (free plan blocked 3rd profile).
- **2026-12-06 — Meta Unified Login & `@dreamtale.store`:** Switched Instagram integration to Facebook Login for Business (`graph.facebook.com`, `pages_manage_posts`) because the newer Meta app lacks legacy Instagram-Login setup. Brave Buddies publishes Reels/posts via `@dreamtale.store` linked to Facebook Page `"Brave Buddies"`.
- **2026-12-06 — Focus 100% on Brave Buddies; [[DreamTale/Handoff|DreamTale]] on hold:** Brave Buddies is the sole active commercial focus; Stripe switched to LIVE by Anvesh (unverified in 7 Dec audit).
- **2026-12-06 — Two-stage marketing approval design:** Stage 1 generates a fictional demo book for dashboard approval (no auto-publish); Stage 2 renders reels + FB posts (initial 2+2 built in `src/marketing.js`; approved target is 14 IG reels + 14 FB posts/week at `08:00` & `19:30 CET` plus `22:30 CET` nightly insights + Stripe UTM scoring).
- **2026-12-07 — Reject local laptop models as live production proxy:** Benchmarked [[laptop-ai/Handoff|laptop-ai]] (`qwen3:8b` + Z-Image Turbo on RTX 4050 6 GB): takes 4–5 hours per book vs 15-min promise, Z-Image lacks reference-image input (breaking character/room consistency), electricity (~0.4–0.5 PLN) equals Cloudflare `klein 4B` cost (~0.45 PLN), and ties uptime to one shared laptop. Local models approved only for offline `$0` text-step dev, TTS voiceovers, upscaling, and Whisper subtitles ([[laptop-ai/Decisions]]).
- **Open decision (needs Anvesh):** Define what `"put the book live"` means in Stage 2 approval for a made-to-order personalised book (likely showcasing the approved demo book as a sample/theme on the storefront).
