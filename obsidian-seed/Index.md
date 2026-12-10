---
project: all
date: 2026-12-09
status: active
---
# Central Memory Index

Authoritative cross-project memory vault for Anvesh Kotturi (Wrocław, Poland; timezone **CET**).
Agents: follow [[MEMORY-PROTOCOL]] on every session. Vault & MCP installation: [[SETUP]].

## Guides
- [[MEMORY-PROTOCOL]] — Mandatory session-start and session-end workflow, frontmatter, wikilinks, and secret-hygiene rules.
- [[SETUP]] — Installing Obsidian Local REST API and connecting `uvx mcp-obsidian` in `mcp_config.json`.

## Projects

| Project | Role & Status | Handoff | Decisions | Rules | Open Risks |
|---|---|---|---|---|---|
| **Brave Buddies** | Primary focus (money maker); live on Cloudflare Workers, orders open | [[Brave Buddies/Handoff]] | [[Brave Buddies/Decisions]] | [[Brave Buddies/Rules]] | [[Brave Buddies/Open risks]] |
| **laptop-ai** | Local inference server (Ollama + FastAPI + Studio on RTX 4050 6 GB) | [[laptop-ai/Handoff]] | [[laptop-ai/Decisions]] | [[laptop-ai/Rules]] | [[laptop-ai/Open risks]] |
| **DreamTale** | Children's books & printables on Shopify (`dreamtale.store`); **on hold** | [[DreamTale/Handoff]] | [[DreamTale/Decisions]] | [[DreamTale/Rules]] | [[DreamTale/Open risks]] |
| **Quiet Universe** | YouTube channel sharing laptop GPU via Crowns hub; docs pending fill-in | [[Quiet Universe/Handoff]] | [[Quiet Universe/Decisions]] | [[Quiet Universe/Rules]] | [[Quiet Universe/Open risks]] |

## Session Logs

### Brave Buddies
- [[Brave Buddies/Sessions/2026-12-09]] — `v2` branch + `v2.1` tag pushed to GitHub (`48/48` offline tests); bundles, hardening, and Obsidian vault synced.
- [[Brave Buddies/Sessions/2026-12-08]] — Vault seed created; open work-state items carried over.
- [[Brave Buddies/Sessions/2026-12-07]] — Read-only Cloudflare/R2 audit & local-model proxy benchmark.

### laptop-ai
- [[laptop-ai/Sessions/2026-12-08]] — Vault seed populated from `README.md`, `HOW-TO-RUN-THE-MODELS.txt`, and 7 Dec benchmarks.
- [[laptop-ai/Sessions/2026-12-07]] — Measured `qwen3:8b` and Z-Image Turbo on RTX 4050; rejected production proxy role.

### DreamTale
- [[DreamTale/Sessions/2026-12-08]] — Vault seed populated from `DreamTale-digital-products-plan.md` and `NOTES.md`.
- [[DreamTale/Sessions/2026-12-07]] — On hold; no DreamTale changes during Brave Buddies audit.

### Quiet Universe
- [[Quiet Universe/Sessions/2026-12-08]] — Vault seed created from verified folder/branding/hub references (no dedicated repo docs found).
- [[Quiet Universe/Sessions/2026-12-07]] — Mentioned in laptop GPU sharing & Tailscale Funnel audit only.

## Global Standing Rules (All Projects)
- **Explicit "go" gate:** Never deploy, run paid API/model calls, charge cards, or publish social posts without Anvesh's explicit "go".
- **Budget & models:** Monthly AI/cloud spend ceiling is **400 PLN/month** (shared across Brave Buddies and YouTube). Always test cheapest/free models first; propose pricier models only with a cost estimate, improved prompt, and "go".
- **Token discipline:** Keep replies and notes concise. Times in **CET**.
- **Zero secrets in memory:** Never store API keys, tokens, `.env` values, `ADMIN_KEY`, Studio login keys, or customer PII anywhere in this vault. Record variable *names* only.
