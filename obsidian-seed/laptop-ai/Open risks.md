---
project: laptop-ai
date: 2026-12-08
status: active
---
# laptop-ai: Open Risks

Navigation: [[Index]] | [[laptop-ai/Handoff]] | [[laptop-ai/Decisions]] | [[laptop-ai/Rules]]

1. **Tailscale Funnel public exposure mismatch (2026-12-07):**
   `laptop-ai\README.md` states the server is tailnet-only ("not on the public internet"), but live inspection showed **Tailscale Funnel is ON** (`https://win-9kgamj17kbv.tailc956f5.ts.net` -> `127.0.0.1:8000`). Requests require `Authorization: Bearer <LAPTOP_AI_TOKEN>`, while `/` and `/health` are unauthenticated. **Needs Anvesh:** Keep Funnel ON if the remote Crowns hub requires public HTTPS, or switch to `tailscale serve` for private tailnet access.
2. **VRAM contention across shared projects:**
   A timed-out Z-Image Turbo request on 2026-12-07 kept running in the background and left Z-Image resident in the 6 GB VRAM. Long Studio renders can starve or push Ollama / hub requests (`Quiet Universe`, `DreamTale`) onto CPU.
3. **`qwen3-vl:4b` unverified:**
   Installed in `laptop-ai\data\ollama`, but accuracy and speed on vision inspection tasks have not been benchmarked yet.
4. **Default 4096 context truncation risk:**
   Calling Ollama without overriding `num_ctx` silently truncates prompts >4096 tokens.
