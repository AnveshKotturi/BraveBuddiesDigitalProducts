---
project: DreamTale
date: 2026-12-08
status: on-hold
---
# DreamTale: Open Risks

Navigation: [[Index]] | [[DreamTale/Handoff]] | [[DreamTale/Decisions]] | [[DreamTale/Rules]]

1. **Shared domain DNS dependency (`dreamtale.store`):**
   [[Brave Buddies/Handoff|Brave Buddies]] relies on `books@dreamtale.store` via Resend. If Resend DNS records in Shopify (`dreamtale.store`) are unverified or lapse, Brave Buddies order delivery emails fail ([[Brave Buddies/Open risks]]).
2. **Brand overlap on `@dreamtale.store`:**
   Brave Buddies Reels post from `@dreamtale.store` linked to Facebook Page `"Brave Buddies"`. Mixed branding may confuse buyers if DreamTale resumes later.
3. **Business registration note conflict (`2026-12-03` vs `2026-12-05`):**
   `DreamTale-digital-products-plan.md` (3 Dec, line 62) refers to `"current sole trader (JDG) (already has VAT number)"`, whereas the newer `Brave Buddies\NOTES.md` (4–5 Dec, line 37) states *"No business registered yet: plan is unregistered activity (limit 10,813.50 PLN per quarter in 2026) IF his residence permit allows running a business"*. Needs Anvesh + Polish accountant clarification before scaling sales.
4. **Weak automated Reels on `dreamtale.akcontentdashboards.com`:**
   Existing engine Reels open on a static cover and contain a YouTube `"Subscribe"` bar; do not publish them unedited.
5. **Engine codebase location unknown locally:**
   `C:\Users\anves\Projects\DreamTale-books` holds only the plan markdown and 4 PDFs; the source repo powering `dreamtale.akcontentdashboards.com` is not in `C:\Users\anves\Projects`.
