---
project: Brave Buddies
date: 2026-12-08
status: active
---
# Brave Buddies: Rules

Navigation: [[Index]] | [[Brave Buddies/Handoff]] | [[Brave Buddies/Decisions]] | [[Brave Buddies/Open risks]]

## Approval & Spend Gates
- **Wait for Anvesh's explicit "go"** before any deployment, paid model/API call, test book run, Stripe charge, or social post.
- **No test runs** until a build is finalized and Anvesh says "go".
- **Cheapest model first:** Use free/cheapest models first; propose a costlier model only with a cost estimate, improved prompt, and explicit "go".
- **Budget & logging:** Monthly spend ceiling is **400 PLN/month** (shared with YouTube). Log every paid run in the P&L sheet (`https://claude.ai/artifact/2wp14P1Hy64EC7nDdGJJwL`).

## Content & Quality Rules
- **Humanizer mandatory:** All story text, marketing captions, and reel scripts must pass through the humanizer rules.
- **Exact visual match & zero AI defects:** Pictures must match page text (characters, props, room layout, bedding, lighting) with no extra limbs, duplicate characters/animals, or garbled text.
- **Child safety:** Children in books and marketing reels are **always illustrated — never real children's faces**. Never use uncensored local models (`qwen3-uncensored:8b`) for children's stories.

## Engineering, Git & Ops Rules
- **Deploy command:** `npx.cmd wrangler deploy` inside `cmd` (PowerShell blocks npm `.ps1` scripts; Claude Code auto mode blocks deploy/workflow triggers, so Anvesh runs them).Keep `keep_vars` in `wrangler.jsonc` so plain vars (`SELLER_INFO`) are not wiped.
- **Git discipline:** Commit and push every build. On every deploy: commit, push, tag `deploy-<version-id>`, and update handoff notes.
- **Live `/studio` requirement:** `/studio` must always reflect real live state (test + in-progress orders, active step, live `cost.json`, active `IMAGE_MODEL`).
- **Etsy:** Anvesh handles Etsy shop setup personally.
- **Secrets & tokens:** Never write `ADMIN_KEY` (Studio login key), Stripe/Resend/Meta keys, or customer PII in chat, commits, R2 logs, or vault notes. Keep replies concise and low-token; use **CET** timestamps.
