---
project: Quiet Universe
date: 2026-12-08
status: needs-info
---
# Quiet Universe: Open Risks

Navigation: [[Index]] | [[Quiet Universe/Handoff]] | [[Quiet Universe/Decisions]] | [[Quiet Universe/Rules]]

1. **Missing project handoff & repo mapping in vault:**
   No dedicated `Quiet Universe` folder, `README.md`, or `NOTES.md` was present in `C:\Users\anves\Projects` at seed time. Agents working on Quiet Universe must confirm its codebase, dashboard URL, and channel ID with Anvesh and update [[Quiet Universe/Handoff]].
2. **Shared 6 GB GPU & Tailscale Funnel dependency ([[laptop-ai/Open risks]]):**
   Quiet Universe jobs share the laptop's single RTX 4050 GPU (`win-9kgamj17kbv.tailc956f5.ts.net`) with Crowns, [[DreamTale/Handoff|DreamTale]], and local dev tasks. Turning off Tailscale Funnel (if switched to `tailscale serve`) could disconnect a remote cloud hub if Quiet Universe's hub runs off-tailnet.
