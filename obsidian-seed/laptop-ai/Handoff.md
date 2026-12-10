---
project: laptop-ai
date: 2026-12-08
status: active
---
# laptop-ai: Handoff

Navigation: [[Index]] | [[laptop-ai/Decisions]] | [[laptop-ai/Rules]] | [[laptop-ai/Open risks]] | [[laptop-ai/Sessions/2026-12-07]] | [[laptop-ai/Sessions/2026-12-08]]

> **Sources:** `C:\Users\anves\Projects\laptop-ai\README.md`, `HOW-TO-RUN-THE-MODELS.txt` (29 Nov 2026), and `Brave Buddies\NOTES.md` (2026-12-07 22:30 CET benchmark & network check).

## Hardware & Always-On Power Profile
- **Machine:** Windows laptop, **RTX 4050 Laptop GPU (6 GB VRAM)**, Ryzen 7 7435HS, 24 GB RAM.
- **Location:** `C:\Users\anves\Projects\laptop-ai` (`server/`, `studio/`, `windows/`, `tests/`, `data/`, `.venv`, `.venv-studio`, `.venv-chatterbox`; `.env` is Administrator-only — never read it).
- **Sleep / Lid policy (`windows/install.ps1`):**
  - **Plugged in:** never sleeps; closing the lid turns off the screen only and keeps serving. *(Keep laptop on a hard flat surface for keyboard-area heat venting, never on a bed or bag.)*
  - **On battery:** normal Windows sleep to protect battery.
- **Boot persistence:** Both background servers start automatically at boot before login via Windows Scheduled Tasks **`LaptopAI`** and **`LaptopAI-Studio`**, restarting on crash.

## Running Services & Endpoints

### 1. Laptop AI API (`127.0.0.1:8000`, task `LaptopAI`, log `laptop-ai\data\server.log`)
All endpoints except `/` and `/health` require `Authorization: Bearer <LAPTOP_AI_TOKEN>` (stored in admin-only `laptop-ai\.env`).
- `GET /health` -> `200` means OK (unauthenticated).
- `GET /status` -> loaded models & GPU readiness.
- `POST /chat` `{prompt, system?, model?}` & OpenAI-compatible `/v1/chat/completions` -> Qwen3 via Ollama (active model set by `CHAT_MODEL` in `.env`; restart via `Restart-ScheduledTask LaptopAI` as Admin).
- `POST /transcribe` `(file, language?)` -> **Whisper large-v3-turbo** (`faster-whisper`): text, segments, `.srt` (YouTube subtitles).
- `POST /youtube-pack` `(file)` -> Whisper + Qwen3: `.srt`, transcript, titles, description, chapters, tags.
- `POST /tts` `{text, voice}` -> **Kokoro-82M** WAV voiceover.
- `POST /remove-bg` `(file)` -> **BiRefNet** (`rembg`) PNG thumbnail cut-out.
- `POST /sentiment` `{texts: [...]}` -> **FinBERT** news headline sentiment (trading).
- `POST /forecast` `{series, horizon}` -> **Chronos-Bolt small** 10/50/90% price bands (historical series only; backtest before acting).

### 2. Studio Server (`127.0.0.1:8001`, task `LaptopAI-Studio` — one model in VRAM at a time)
- `GET /status` -> studio readiness.
- `POST /image` `{prompt, width, height, steps?, seed?}` -> **Z-Image Turbo** PNG. **No reference-image input.**
- `POST /tts` `{text, engine, voice?}`:
  - `engine: "qwen3tts"` with `voice` in `serena`, `vivian`, `ryan`, `aiden`, `eric`, `dylan` (female samples in `Projects\Claude outputs\female-voice-samples`).
  - `engine: "chatterbox"` (omit `voice`).
- `POST /upscale` -> **RealESRGAN** image upscaling.

### 3. Ollama 0.40.21 (`127.0.0.1:11434`, `$env:LOCALAPPDATA\Programs\Ollama\ollama.exe`, store `laptop-ai\data\ollama`)
- `qwen3:8b` (`Q4_K_M`): standard writer, tool use, thinking. Prefix `/no_think` (or API `think: false`) skips long reasoning. Tested and working.
- `qwen3-vl:4b`: vision / picture reader (`ollama run qwen3-vl:4b "Describe this picture" <path>`). Installed; untested as of 2026-12-07.
- `qwen3-uncensored:8b` (`hf.co/mradermacher/Huihui-Qwen3-8B-abliterated-v2-GGUF:Q4_K_M`, single GGUF with two tags): creative drafts only — **NEVER use for facts or children's stories**.

### 4. Other Local Media Tools on Machine
- **Pinokio (`C:\pinokio`):** Wan2GP installed (video).
- **Forge Studio (`C:\Users\anves\Projects\forge-studio`):** Separate local image/video UI (`127.0.0.1:7800`) tuned for this 6 GB RTX 4050. No standalone ComfyUI Desktop or LM Studio installed.

## Tailscale & Engine Hub Sharing
- Public/tailnet URL: `https://win-9kgamj17kbv.tailc956f5.ts.net` -> forwards to `127.0.0.1:8000`.
- Connected in **Crowns dashboard** (`Keys & setup -> "Your laptop"` with URL + `LAPTOP_AI_TOKEN`), which shares the laptop GPU across **Crowns**, [[Quiet Universe/Handoff|The Quiet Universe]], and [[DreamTale/Handoff|DreamTale]].
- **Audit finding (2026-12-07):** **Tailscale Funnel is ON** (publicly reachable on the internet, protected by bearer token), even though `README.md` describes tailnet-only access. Keep Funnel if a cloud hub needs it; otherwise switch to `tailscale serve` ([[laptop-ai/Open risks]]).

## Measured Benchmarks (2026-12-07) & Approved Use Cases
- **`qwen3:8b`:** 12.2 tok/s, 13 s load, splits 30% CPU / 70% GPU (exceeds 6 GB VRAM). Default `num_ctx` is `4096` (too small for full book prompts; raising `num_ctx` to `16384` shifts more work to CPU). ~3.5–5.5 min per 2.5–4k-token JSON pass.
- **Z-Image Turbo:** `HOW-TO` estimates ~6 min at `1280x720`; measured `1024x1024` (9 steps) took 4 min 42 s cold load + 78–107 s/step (~12–16 min/image once loaded).
- **Approved for Brave Buddies (all `$0`, offline/non-urgent):** (1) developing/testing text prompts against `qwen3:8b` via an optional `src/local.js` shim (`wrangler.local.jsonc` with no paid `ai` binding), (2) reel voiceovers (`/tts`), (3) `/upscale` for reels/thumbnails, (4) Whisper `.srt` subtitles. **Not** used for live customer books ([[laptop-ai/Decisions]]).
