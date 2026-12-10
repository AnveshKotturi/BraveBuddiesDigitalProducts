---
project: laptop-ai
date: 2026-12-08
status: active
---
# laptop-ai: Rules

Navigation: [[Index]] | [[laptop-ai/Handoff]] | [[laptop-ai/Decisions]] | [[laptop-ai/Open risks]]

- **Never read or expose `laptop-ai\.env`:** It is Administrator-ACL protected and contains `LAPTOP_AI_TOKEN`. Agents must never read `.env` into chat, logs, commits, or Obsidian notes.
- **Never use `qwen3-uncensored:8b` for children's content or factual claims:** Refusals are abliterated; `HOW-TO-RUN-THE-MODELS.txt` explicitly forbids it for facts and children's stories ([[Brave Buddies/Rules]], [[DreamTale/Rules]]).
- **Single-VRAM concurrency rule (`6 GB` limit):** Only one heavy model fits in VRAM at a time across Ollama (`:11434`), Studio (`:8001`), and hub jobs from [[Quiet Universe/Handoff|Quiet Universe]] or [[DreamTale/Handoff|DreamTale]]. Pass `keep_alive: 0` on batch dev calls when freeing VRAM matters.
- **Raise `num_ctx` explicitly for long prompts:** Ollama defaults to `4096` tokens on this machine; long JSON/story prompts require `options.num_ctx: 16384` (and `think: false` / `/no_think` unless reasoning tokens are needed).
- **Thermal safety:** Keep the laptop on a hard, ventilated surface whenever running lid-shut plugged-in inference.
