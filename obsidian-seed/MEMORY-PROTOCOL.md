---
project: all
date: 2026-12-08
status: active
---
# Memory Protocol for Agents

This Obsidian vault (exposed via Obsidian **Local REST API** and `mcp-obsidian`) is the centralized memory across all of Anvesh's projects: **Brave Buddies**, **laptop-ai**, **DreamTale**, and **Quiet Universe**. Start at [[Index]].

## 1. At Session Start (Mandatory)
1. Read [[Index]] to see project status, global rules, and recent sessions.
2. Read the active project's `<Project>/Handoff`, `<Project>/Rules`, and `<Project>/Open risks` (e.g. [[Brave Buddies/Handoff]], [[Brave Buddies/Rules]], [[Brave Buddies/Open risks]]).
3. Read `<Project>/Decisions` before proposing architecture, model, pricing, or channel changes so you do not re-litigate settled choices.
4. If the project repository also contains a local `NOTES.md`, compare its latest dated entry against `<Project>/Handoff`. When two sources disagree, **the newest dated entry verified against live state wins** — flag any discrepancy to Anvesh and reconcile it at session end.

## 2. At Session End (Mandatory)
1. **Append a session note** under `<Project>/Sessions/YYYY-MM-DD.md` (if a note for today already exists, append a new timestamped section `## HH:MM CET — <agent/topic>` to it rather than overwriting earlier work, and link it from [[Index]] if new):
   - What changed (files, branches, commits, tags).
   - What was **checked** against live systems (and how) vs **not checked**.
   - Any costs incurred (or `$0.00` if none).
2. **Update `<Project>/Handoff.md` in place:** Keep it a clean, current snapshot of live state, locations, architecture, and ordered next steps — rewrite stale lines instead of piling up contradictory logs.
3. **Update `<Project>/Open risks.md`:** Add newly discovered blockers or unverified assumptions; mark resolved risks as resolved with the date and verification method.
4. **Update `<Project>/Decisions.md` and `<Project>/Rules.md`** whenever Anvesh makes a product/technical decision or adds a standing rule.

## 3. Formatting & Linking Rules
- **Frontmatter:** Every note in the vault MUST start with YAML frontmatter containing `project`, `date`, and `status`:
  ```yaml
  ---
  project: Brave Buddies
  date: 2026-12-08
  status: active
  ---
  ```
  - Allowed `project` values: `Brave Buddies`, `laptop-ai`, `DreamTale`, `Quiet Universe`, `all`.
  - Allowed `status` values: `active`, `done`, `blocked`, `on-hold`, `needs-info`.
  - `date`: `YYYY-MM-DD` (last updated date in CET).
- **Wikilinks:** Always use full vault-relative Obsidian wikilinks because every project folder shares the same note filenames:
  - Good: `[[Brave Buddies/Handoff]]`, `[[laptop-ai/Open risks]]`, `[[Brave Buddies/Sessions/2026-12-08]]`, `[[Index]]`.
  - Bad: `[[Handoff]]` (ambiguous across four projects).
- **No guessing:** Clearly separate verified facts from leads or unknowns. If something could not be read or checked, write `Not checked` or `Unknown` rather than guessing.
- **Conciseness:** Keep notes tight and scannable to save tokens on every session start.

## 4. Security & Privacy (Hard Prohibitions)
**NEVER write any of the following into the vault:**
- Secret values, API keys, OAuth tokens, webhook signing secrets, or bearer tokens (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `IG_APP_SECRET`, `CF_API_TOKEN`, `OBSIDIAN_API_KEY`, `LAPTOP_AI_TOKEN`, etc.).
- `ADMIN_KEY` or the Brave Buddies `/studio` login key.
- Contents of `.env`, `.dev.vars`, `CREDENTIALS.md`, `DASHBOARD-LOGIN.txt`, or `config/credentials.json`.
- Customer personal data: parent names, customer emails, Stripe customer/session IDs tied to real buyers, delivery links, or real children's names/photos/dedications. (Fictional test orders like `Mila` or `Maya` must be labelled `fictional/test`.)

Recording **secret variable names** and whether they are set or missing (e.g., "`RESEND_API_KEY` is set on the Worker; `CF_API_TOKEN` is missing") is encouraged. If you ever encounter a leaked key value in a note, scrub the value immediately and alert Anvesh to rotate it.
