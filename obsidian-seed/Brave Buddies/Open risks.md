---
project: Brave Buddies
date: 2026-12-09
status: blocked
---
# Brave Buddies: Open Risks

Navigation: [[Index]] | [[Brave Buddies/Handoff]] | [[Brave Buddies/Decisions]] | [[Brave Buddies/Rules]]

1. **HIGH — Live orders open while release review held the only current-build book (2026-12-07):**
   `/api/config` reports `open: true` and R2 has no `config/engine.json` (engine not paused). Demo book `f6653735576045029832df233c5341e7` was held by `release-review.json`. If `STRIPE_SECRET_KEY` is live, a paying customer can order right now and hit a held book. **Action (Anvesh):** Pause engine in `/studio` until one test book passes, or explicitly accept manual review/release.
2. **Quality-gate bugs holding books — FIXED locally on `v2` (pending Cloudflare deploy):**
   - `bookcheck.json` false positives fixed via `driftDiffs()` in `src/workflow-helpers.js`.
   - Missing characters fixed via `normaliseCharKeys()`, FLUX 4-ref priority order, no extra named characters in story prompt, and `flux()` `steps`/`seed` fix in `src/workflow.js`.
   - Envelope `?? r` silent-pass bugs fixed and vision outages fail closed (`unchecked`). Needs `wrangler deploy` + 1 test book on Anvesh's go to verify live.
3. **Unverified production integrations (not checked in 2026-12-07 audit):**
   - Whether `STRIPE_SECRET_KEY` on the Worker is currently LIVE or TEST, plus end-to-end live purchase + refund test.
   - Resend email delivery and whether `dreamtale.store` DNS is Verified in Shopify/Resend (`books@dreamtale.store`).
   - Instagram (`@dreamtale.store`) & Facebook Page (`"Brave Buddies"`) OAuth token state in R2 `social/instagram-token.json` (and future insights scopes `instagram_manage_insights`, `read_insights`).
   - Deployed worker JS bundle vs exact git commit (only `/studio/studio.js` was byte-verified against `dea7461`).
4. **AI Gateway unified billing credits empty (`AiGatewayError 2021`):**
   Blocks third-party `openai/gpt-image-2` runs (failed on `testmaya20261205a` and `testmaya20261205b`). `@cf` `FLUX.2 klein 4B` is unaffected. Balance not checked (wrangler token has no billing scope).
5. **Untagged deployments:**
   Live Cloudflare versions `6e63b3bb` (`2026-12-06 22:55 CET`) and `4a6bb5a9` (`17:29 CET`) lack `deploy-<id>` git tags, violating the deploy tagging rule.
6. **Missing Worker secrets / key rotation:**
   - Rotate `ADMIN_KEY` after deploy (because `?key=` was previously used on `/social/instagram/login` while observability logs were enabled; `v2` replaces it with 60s single-use login nonces).
   - `CF_API_TOKEN` not set -> `/studio` Settings -> Keys panel cannot write Worker secrets.
   - `IG_APP_ID` was set as a plain dashboard variable (not verified as encrypted secret on 7 Dec; `IG_APP_SECRET` is an encrypted secret).
7. **Automated test coverage gap — FIXED locally on `v2` (`48/48` offline tests pass):**
   `npm test` (`node --test tests/`) covers `validate.js`, `pricing.js`, `cast.js`, `pdf.js`, `bundles.js`, `marketing.js`, `admin.js`, and `workflow-helpers.js` with zero external network calls.
8. **Legal, residence permit & tax compliance (HIGH for 500-copy / 10,000+ PLN goal):**
   Reaching 10,000+ PLN net profit (~11,500–15,400 PLN gross) **exceeds Poland's 2026 unregistered activity cap (`10,813.50 PLN/quarter`)**. Check residence permit business rights, 60-month rule, BNY employment contract, and JDG / business incubator + EU VAT / OSS with a Polish accountant before crossing 10,813.50 PLN (see `marketing/LAUNCH-PLAYBOOK.md`).
