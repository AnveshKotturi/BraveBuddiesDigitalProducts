---
project: Brave Buddies
date: 2026-12-08
status: blocked
---
# Brave Buddies: Open Risks

Navigation: [[Index]] | [[Brave Buddies/Handoff]] | [[Brave Buddies/Decisions]] | [[Brave Buddies/Rules]]

1. **HIGH — Live orders open while release review held the only current-build book (2026-12-07):**
   `/api/config` reports `open: true` and R2 has no `config/engine.json` (engine not paused). Demo book `f6653735576045029832df233c5341e7` was held by `release-review.json`. If `STRIPE_SECRET_KEY` is live, a paying customer can order right now and hit a held book. **Action (Anvesh):** Pause engine in `/studio` until one test book passes, or explicitly accept manual review/release.
2. **Quality-gate bugs holding books (leads from R2, 2026-12-07):**
   - `bookcheck.json` false positives: vision model returns `same: false` while every listed `"difference"` actually states the character matches.
   - Missing characters on page 6 of demo book `f665...` (`release-review.json` noted Juniper, Mila, and Pippin were absent despite page text). Needs inspection of `qa-p6.json` and brief normalization.
3. **Unverified production integrations (not checked in 2026-12-07 audit):**
   - Whether `STRIPE_SECRET_KEY` on the Worker is currently LIVE or TEST, plus end-to-end live purchase + refund test.
   - Resend email delivery and whether `dreamtale.store` DNS is Verified in Shopify/Resend (`books@dreamtale.store`).
   - Instagram (`@dreamtale.store`) & Facebook Page (`"Brave Buddies"`) OAuth token state in R2 `social/instagram-token.json` (and future insights scopes `instagram_manage_insights`, `read_insights`).
   - Deployed worker JS bundle vs exact git commit (only `/studio/studio.js` was byte-verified against `dea7461`).
4. **AI Gateway unified billing credits empty (`AiGatewayError 2021`):**
   Blocks third-party `openai/gpt-image-2` runs (failed on `testmaya20261205a` and `testmaya20261205b`). `@cf` `FLUX.2 klein 4B` is unaffected. Balance not checked (wrangler token has no billing scope).
5. **Untagged deployments:**
   Live Cloudflare versions `6e63b3bb` (`2026-12-06 22:55 CET`) and `4a6bb5a9` (`17:29 CET`) lack `deploy-<id>` git tags, violating the deploy tagging rule.
6. **Missing Worker secrets/vars:**
   - `CF_API_TOKEN` not set -> `/studio` Settings -> Keys panel cannot write Worker secrets.
   - `IG_APP_ID` was set as a plain dashboard variable (not verified as encrypted secret on 7 Dec; `IG_APP_SECRET` is an encrypted secret).
7. **Automated test coverage gap:**
   As of 2026-12-07, `npm test` was a stub with zero automated tests for `validate.js`, `pricing.js`, `pdf.js`, or workflow parsers/checkers.
8. **Legal, residence permit & tax compliance (Anvesh):**
   Notes conflict between unregistered activity (`10,813.50 PLN/quarter` in 2026, subject to residence permit, 60-month rule, and BNY employment contract check) vs [[DreamTale/Open risks|DreamTale plan]] mentioning JDG. Needs Polish accountant confirmation for EU VAT / OSS and employer/permit clearance.
