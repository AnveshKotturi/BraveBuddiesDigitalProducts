---
project: laptop-ai
date: 2026-12-08
status: active
---
# laptop-ai: Decisions

Navigation: [[Index]] | [[laptop-ai/Handoff]] | [[laptop-ai/Rules]] | [[laptop-ai/Open risks]]

- **2026-11-29 — Always-on lid-shut server design:** Configured Windows power policy so the laptop stays awake with the lid closed when plugged in, running `LaptopAI` (`:8000`) and `LaptopAI-Studio` (`:8001`) as boot-time Scheduled Tasks shared with the Crowns / [[Quiet Universe/Handoff|Quiet Universe]] / [[DreamTale/Handoff|DreamTale]] hub over Tailscale.
- **2026-12-07 — Do NOT use laptop-ai as a live production proxy for [[Brave Buddies/Handoff|Brave Buddies]]:**
  - *Cost:* Cloudflare `FLUX.2 klein 4B` costs ~$0.113 (~0.45 PLN, ~1% of 39 PLN price), roughly equal to 4–5 hours of laptop GPU electricity (~0.4–0.5 PLN at ~100 W).
  - *Speed:* 19 book images x 12–16 min = 4–5 hours per book sequentially vs the 15-minute customer promise.
  - *Quality:* Studio `/image` (Z-Image Turbo) has no reference-image input, losing child/cast/place/anchor consistency; 8B text and 4B vision models are weaker than `GLM-5.3` and `Llama 4 Scout` (toy 2-page `qwen3:8b` sample violated humanizer & dark/monster safety rules).
  - *Reliability:* Single laptop SPOF shared with Quiet Universe and DreamTale jobs, plus 10+ min Worker HTTP timeout constraints over Funnel.
- **2026-12-07 — Restrict laptop-ai in Brave Buddies to offline dev & marketing media:** Approved for free local text-step development (`qwen3:8b` via a separate no-`ai`-binding local config), reel TTS (`/tts`), thumbnail/reel upscaling (`/upscale`), and Whisper subtitles (`/transcribe`).
- **Open decision (Anvesh):** Confirm whether Tailscale **Funnel** (`https://win-9kgamj17kbv.tailc956f5.ts.net` public internet ingress) is required by the cloud Crowns hub, or whether to lock it down to private tailnet-only `tailscale serve`.
