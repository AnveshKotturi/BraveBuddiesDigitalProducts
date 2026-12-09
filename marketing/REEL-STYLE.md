# Brave Buddies reel style — "Lanternlight" (locked 2026-12-09)

The signature short-video style for Brave Buddies, produced entirely free on the laptop
(`marketing/reel_v2.py`: PIL + ffmpeg + local TTS; no paid tools, no uploads).

## What the research showed (Dec 2026)

- **The niche's viral engine is emotion + transformation.** Wonderbly/Hooray Heroes win with influencer
  "my kids are the main characters" posts, child reaction clips, unboxing, and read-alouds. Their best
  format is the before/after: photo → illustrated hero, sketch → finished page ("transformation is the
  most reliable hook in short-form video" — animatemystorybook.com research on book trailers).
- **Hook rules.** One sentence a stranger could repeat, inside the first 3 seconds (90% of ad recall is
  set in the first 6 s; TikTok's own guidance: proposition by 3 s, hook by 6 s). Parent-facing voice:
  the buyer is a parent, not a child.
- **Formats that work for picture books:** single-moment trailer, before/after transformation, world
  trailer (light moving through the place, ends on the title), question trailer, read-aloud.
- **2.5D parallax is the pro-but-cheap animation standard** (flat art moved through a virtual camera so
  it reads as deep). "Cut-paper / paper-lightbox" looks — art lit from behind at night — fit this brand
  exactly.

## The Lanternlight signature

**Concept: the product's promise is the video's mechanics. Brave Buddies beats the dark with light — so
every reel is a night, and light does the storytelling.**

### Hook style — "One line at night" (0:00–0:03)
- Screen opens near-black, stars barely there, a single distant lantern dot breathing.
- ONE sentence appears in the child's own handwriting (typed live, Segoe Script), in the child's voice:
  e.g. "Leave the light on. Please." — never a sales line, never the product name.
- A soft music-box chime under it; the read-aloud voice speaks the same line.
- Ends with a light bloom that opens the first scene.

### Animation style (the whole reel)
- **Night staging:** deep blue gradient sky, star field with twinkle, vignette, the page floating as a
  book card with a cream border and a soft shadow.
- **Sketch-to-painting lantern reveal (scene 1, the transformation beat):** the page starts as an
  unpainted navy page with faint pencil linework; a warm amber light travels across it and wherever it
  passes, the linework burns into the full painted illustration (glow flicker + a sparkle chime when
  the reveal completes).
- **2.5D drift:** slow push-in + lateral drift on every scene; fireflies orbiting the light; light
  layer screen-blended so it feels additive, not pasted.
- **Kinetic captions:** story lines rise word-by-word in book serif (Georgia Bold, cream, soft stroke),
  centered under the page. All caption text is humanized copy (from `plan()` in `src/marketing.js`).
- **Cuts:** each scene ends with a quick dip-to-dark; the next opens from dark. A soft whoosh on the cut.
- **End card:** the child's illustration in a glowing circular medallion with a cream ring; the
  strongest line typed out ("The book has her name, her worry, and a girl drawn to look like her.");
  then "Your child's name. Their worry. Ready in about 15 minutes."; gold "BRAVE BUDDIES" wordmark +
  "Link in bio".
- **Length/format:** 18–24 s, 1080×1920, 30 fps, H.264 + AAC, faststart. Built for IG Reels (works
  unchanged for FB/TikTok).

### Audio (all synthesized or local)
- **Score:** a music-box lullaby generated in pure Python (soft bells + low pad + echo), ~60 BPM feel.
- **SFX:** opening chime, whoosh at each cut, sparkle at the reveal.
- **Voice:** read-aloud lines through the local studio server (`qwen3tts`, voice `serena`), spoken
  version of the on-screen lines so parents hear what bedtime with the book sounds like.

### Series rules
- Every reel opens on the child's one line in darkness; the lantern is the recurring motif.
- Illustrated characters only (never real children); all text passes the humanizer rules (no em/en
  dashes, banned words, repeated openings).
- Rotate formats across the week (read-aloud, before/after, question, world) while keeping the
  Lanternlight look; the sketch reveal is the recurring "wow" beat, not every scene.
- Nothing posts without stage-1 approval + an explicit go; `POSTING_ENABLED` stays off until then.

## Producing one

```
python marketing/reel_v2.py <spec.json> <out.mp4>
```

Spec: scenes of type `hook` (text, vo), `scene` (img, line, vo, reveal true/false), `end`
(img, line1, line2, vo); `pages_dir` points at the page images (fetch demo pages from
`/demo-page/<demoBookId>/<n>`). Needs the studio server on `127.0.0.1:8001` for the voice.
Render time ≈ 3–5 min for a 22 s reel on the laptop (frames are piped straight into ffmpeg).
Sample spec: `marketing/reels/reel1-lantern.json`.
