# Brave Buddies

Personalised AI bedtime picture book (PDF). Cloudflare Worker + Workflows + Workers AI + R2 + Stripe Checkout + Resend. See NOTES.md for history.

## Setup
1. `npm install`
2. Copy `.env.example` to `.dev.vars` and fill values (local), or `npx wrangler secret put <NAME>` for each (prod).
3. R2 bucket `brave-buddies` and AI binding are declared in `wrangler.jsonc`.
4. `npm run dev` (local) · `npm run build` (dry-run bundle check) · `npm run deploy`.
5. Stripe webhook → `https://<site>/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`.

## Flow
Checkout (`/api/checkout`) → Stripe → webhook or order page confirms payment → `BookWorkflow` (story → art → inspect → PDF in R2) → status `ready` + email via Resend. Books flagged by QA wait in /studio review; "Send it" releases and emails.
