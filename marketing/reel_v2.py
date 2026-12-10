"""Lanternlight reels v2 — the Brave Buddies signature reel style. 100% free: PIL + ffmpeg + local TTS.
Not the old slideshow: night-scene staging, sketch-to-painting lantern reveal, 2.5D camera drift,
fireflies, kinetic captions, a synthesized music-box lullaby, chimes/whooshes, and a read-aloud voiceover
from the local studio server. Nothing is uploaded; posting stays manual/approved.

Usage:
  python marketing/reel_v2.py spec.json out.mp4
spec: {
  "studio": "http://127.0.0.1:8001", "voice": "serena", "pages_dir": "<dir with page images>",
  "scenes": [
    {"type":"hook",  "secs":2.6, "text":"Leave the light on. Please.", "vo":"Leave the light on. Please."},
    {"type":"scene", "secs":4.8, "img":"page3.jpg", "line":"Every night, Mila asked us to leave the light on.", "reveal":true, "vo":"..."},
    {"type":"scene", "secs":4.8, "img":"page0.jpg", "line":"Then a little fox with a lantern turned up in her story.", "reveal":false, "vo":"..."},
    {"type":"end",   "secs":5.2, "img":"page3.jpg", "line1":"The book has her name, her worry, and a girl drawn to look like her.",
                     "line2":"Your child's name. Their worry. Ready in about 15 minutes.", "vo":"..."}
  ]
}
"""
import io, json, math, os, random, struct, subprocess, sys, urllib.request, wave

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops, ImageOps

W, H, FPS = 1080, 1920, 30
PAD = 1.10
WR, HR = int(W * PAD), int(H * PAD)
CREAM = (242, 230, 204)
AMBER = (255, 180, 94)
GOLD = (240, 196, 110)

FONTS = {
    "script": "C:/Windows/Fonts/segoescb.ttf",
    "serif_b": "C:/Windows/Fonts/georgiab.ttf",
    "serif": "C:/Windows/Fonts/georgia.ttf",
    "serif_i": "C:/Windows/Fonts/georgiai.ttf",
}


# ---------------------------------------------------------------- background
def bg_canvas():
    g = Image.new("RGB", (WR, HR))
    d = ImageDraw.Draw(g)
    for y in range(HR):
        t = y / HR
        d.line([(0, y), (WR, y)], fill=(int(7 + 9 * t), int(13 + 15 * t), int(28 + 23 * t)))
    v = Image.new("L", (WR // 2, HR // 2), 0)
    ImageDraw.Draw(v).ellipse([-WR * 0.18, -HR * 0.10, WR * 0.68, HR * 0.60], fill=255)
    v = v.resize((WR, HR)).filter(ImageFilter.GaussianBlur(120))
    return Image.composite(g, Image.new("RGB", (WR, HR), (2, 4, 10)), v)


_STARFIELD = None


def stars(canvas, t, alpha=1.0):
    global _STARFIELD
    if _STARFIELD is None:
        rnd = random.Random(7)
        _STARFIELD = [(rnd.uniform(0, WR), rnd.uniform(0, HR * 0.8), rnd.uniform(0, 6.28), rnd.uniform(0.5, 2.0), rnd.uniform(0.7, 2.4)) for _ in range(140)]
    d = ImageDraw.Draw(canvas, "RGBA")
    for x, y, ph, sp, r in _STARFIELD:
        a = int((45 + 95 * (0.5 + 0.5 * math.sin(t * sp + ph))) * alpha)
        if a > 3:
            d.ellipse([x - r, y - r, x + r, y + r], fill=(228, 235, 255, a))


def warm_glow(cx, cy, radius, strength, flicker=1.0):
    g = Image.new("L", (WR // 2, HR // 2), 0)
    dg = ImageDraw.Draw(g)
    for i in range(44, 0, -1):
        f = i / 44
        a = int(255 * strength * (1 - f) ** 1.5)
        r = radius * f
        dg.ellipse([cx / 2 - r, cy / 2 - r, cx / 2 + r, cy / 2 + r], fill=a)
    g = g.resize((WR, HR)).filter(ImageFilter.GaussianBlur(32))
    if flicker != 1.0:
        g = g.point(lambda v: min(255, int(v * flicker)))
    return g


def blend_screen(frame_rgba, warm_rgb, mask):
    return Image.composite(ImageChops.screen(frame_rgba.convert("RGB"), warm_rgb).convert("RGBA"), frame_rgba, mask)


# ---------------------------------------------------------------- page states
def sketch_of(page):
    g = page.convert("L").filter(ImageFilter.SMOOTH_MORE)
    e = g.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(0.7))
    lines = ImageOps.colorize(e, black=(20, 28, 52), white=(200, 212, 236))
    lum = ImageOps.colorize(g.point(lambda v: int(v * 0.20 + 10)), black=(0, 0, 0), white=(168, 180, 208))
    return ImageChops.screen(lines, lum)


def pop_color(im):
    """Small saturation/contrast lift for the fully revealed painting."""
    from PIL import ImageEnhance
    return ImageEnhance.Color(ImageEnhance.Contrast(im).enhance(1.05)).enhance(1.10)


def card_rgba(im, border, bcolor):
    w, h = im.size
    c = Image.new("RGBA", (w + border * 2, h + border * 2), (0, 0, 0, 0))
    c.paste(im.convert("RGB"), (border, border))
    ImageDraw.Draw(c).rounded_rectangle([1, 1, w + border * 2 - 2, h + border * 2 - 2], radius=12, outline=bcolor + (255,), width=border)
    return c


def radial_mask(radius, cache={}):
    key = int(radius / 8) * 8
    if key not in cache:
        m = Image.new("L", (key * 2, key * 2), 0)
        dm = ImageDraw.Draw(m)
        for i in range(60, 0, -1):
            f = i / 60
            a = int(255 * min(1, (1 - f) * 3.4))
            dm.ellipse([key - key * f, key - key * f, key + key * f, key + key * f], fill=a)
        cache[key] = m.filter(ImageFilter.GaussianBlur(key * 0.18))
    if key != int(radius):
        return cache[key].resize((int(radius) * 2, int(radius) * 2))
    return cache[key]


# ---------------------------------------------------------------- text helpers
def typed_text(text, font, elapsed, chars_per_sec=18, color=CREAM, stroke=(8, 12, 24)):
    """RGBA strip with progressive character reveal; returns (im, done_fraction)."""
    probe = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    widths = [probe.textlength(text[:i + 1], font=font) for i in range(len(text))]
    total = widths[-1] if widths else 0
    im = Image.new("RGBA", (int(total) + 120, font.size * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    shown = elapsed * chars_per_sec
    for i, ch in enumerate(text):
        a = max(0.0, min(1.0, shown - i))
        if a <= 0:
            continue
        x = widths[i] - probe.textlength(ch, font=font) + 60
        d.text((x, font.size + (1 - a) * 6), ch, font=font, fill=color + (int(255 * a),), stroke_width=3, stroke_fill=stroke + (int(210 * a),))
    return im, min(1.0, shown / max(1, len(text)))


def wrapped_caption(words, progress, font, maxw=880):
    im = Image.new("RGBA", (W, 440), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    lines, cur = [], []
    for word in words:
        if d.textlength(" ".join(cur + [word]), font=font) > maxw and cur:
            lines.append(cur); cur = [word]
        else:
            cur.append(word)
    if cur:
        lines.append(cur)
    shown = progress * len(words)
    idx = 0
    y = 0
    for ln in lines:
        x = (W - d.textlength(" ".join(ln), font=font)) / 2
        for word in ln:
            ww = d.textlength(word + " ", font=font)
            a = max(0.0, min(1.0, shown - idx))
            if a > 0:
                d.text((x, y + (1 - a) * 14), word, font=font, fill=CREAM + (int(255 * a),), stroke_width=3, stroke_fill=(8, 12, 24, int(200 * a)))
            x += ww
            idx += 1
        y += font.size + 16
    return im


def wordmark(img, y, scale=1.0, sub="@dreamtale.store · link in bio"):
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONTS["serif_b"], int(34 * scale))
    font_s = ImageFont.truetype(FONTS["serif"], int(27 * scale))
    text = "BRAVE BUDDIES"
    track = 6
    tw = sum(d.textlength(ch, font=font) for ch in text) + track * (len(text) - 1)
    x = (W - tw) / 2
    for ch in text:
        d.text((x, y), ch, font=font, fill=GOLD + (235,))
        x += d.textlength(ch, font=font) + track
    ws = d.textlength(sub, font=font_s)
    d.text(((W - ws) / 2, y + 44 * scale), sub, font=font_s, fill=(215, 205, 185, 210))
    return y + 90 * scale


# ---------------------------------------------------------------- scenes
def scene_hook(cfg, t, dur):
    frame = bg_canvas().convert("RGBA")
    stars(frame, t, alpha=0.7)
    f = t / dur
    # distant lantern dot breathing, then bloom at the end
    cx, cy = WR * 0.5, HR * 0.60
    dot_r = 5 + 2 * math.sin(t * 1.3)
    glow_a = 0.20 + 0.05 * math.sin(t * 1.7)
    frame = blend_screen(frame, Image.new("RGB", (WR, HR), AMBER), warm_glow(cx, cy, 90 + 40 * math.sin(t * 1.1), glow_a))
    d = ImageDraw.Draw(frame, "RGBA")
    d.ellipse([cx - dot_r * 3, cy - dot_r * 3, cx + dot_r * 3, cy + dot_r * 3], fill=(255, 205, 130, 70))
    d.ellipse([cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r], fill=(255, 236, 190, 240))
    # typed child's sentence
    font = ImageFont.truetype(FONTS["script"], 56)
    strip, done = typed_text(cfg["text"], font, max(0.0, t - 0.35))
    frame.alpha_composite(strip, (int((WR - strip.width) / 2), int(HR * 0.30)))
    # bloom into next scene
    if f > 0.86:
        b = (f - 0.86) / 0.14
        frame = blend_screen(frame, Image.new("RGB", (WR, HR), (255, 214, 150)), warm_glow(cx, cy, 300 + 900 * b, 0.55 * b))
    return frame, (cx, cy)


def scene_page(cfg, t, dur):
    page = Image.open(cfg["_img"]).convert("RGB")
    pw = int(WR * 0.80)
    page = page.resize((pw, int(page.height * pw / page.width)))
    paint = card_rgba(pop_color(page), 14, (246, 236, 216))

    f = min(1.0, t / dur)
    e = f * f * (3 - 2 * f)
    zoom = 1.0 + 0.05 * f
    dx = -30 * f
    dy = 12 * f
    reveal = cfg.get("reveal", False)

    frame = bg_canvas().convert("RGBA")
    stars(frame, t)
    px = (WR - paint.width) // 2 + int(dx)
    py = int(HR * 0.38 - paint.height / 2) + int(dy)

    sh = Image.new("RGBA", (WR, HR), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([px + 12, py + 22, px + paint.width + 12, py + paint.height + 22], radius=18, fill=(0, 0, 0, 180))
    frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(30)))

    # traveling light position
    lx = WR * 0.30 + dx + (WR * 0.38) * e
    ly = HR * 0.60 + dy - (HR * 0.24) * e
    radius = 250 + 220 * min(1.0, t / (dur * 0.62))

    if reveal:
        sketch = card_rgba(sketch_of(page), 14, (40, 50, 80))
        m = Image.new("L", (WR, HR), 0)
        m.paste(radial_mask(radius), (int(lx - radius), int(ly - radius)))
        cardbox = (px, py, px + paint.width, py + paint.height)
        comp = Image.composite(paint, sketch, m.crop(cardbox))
        over = Image.new("RGBA", (WR, HR), (0, 0, 0, 0))
        over.alpha_composite(comp, (px, py))
        done_f = max(0.0, min(1.0, (t - dur * 0.55) / (dur * 0.18)))
        if done_f > 0:
            full = Image.new("RGBA", (WR, HR), (0, 0, 0, 0))
            full.alpha_composite(paint, (px, py))
            over = Image.blend(over, full, done_f)
        frame.alpha_composite(over)
    else:
        over = Image.new("RGBA", (WR, HR), (0, 0, 0, 0))
        over.alpha_composite(paint, (px, py))
        frame.alpha_composite(over)

    # light sweep + ambient glow over the page
    sweep_strength = 0.34 if reveal else 0.42
    frame = blend_screen(frame, Image.new("RGB", (WR, HR), AMBER), warm_glow(lx, ly, radius * 1.5, sweep_strength, flicker=0.9 + 0.12 * math.sin(t * 2.3)))

    # fireflies (kept above the caption zone)
    fd = ImageDraw.Draw(frame, "RGBA")
    rnd = random.Random(3)
    for i in range(8):
        fx = lx + rnd.uniform(-230, 230)
        fy = ly + rnd.uniform(-190, 60)
        if fy > 1150:
            fy = 1150 - rnd.uniform(0, 120)
        ph = rnd.uniform(0, 6.28)
        r = 2.2 + 1.6 * (0.5 + 0.5 * math.sin(t * 1.7 + ph))
        a = int(110 + 110 * (0.5 + 0.5 * math.sin(t * 2.3 + ph)))
        fd.ellipse([fx - r * 3, fy - r * 3, fx + r * 3, fy + r * 3], fill=(255, 200, 120, a // 4))
        fd.ellipse([fx - r, fy - r, fx + r, fy + r], fill=(255, 226, 170, a))

    # camera crop
    cw, ch = int(WR / zoom), int(HR / zoom)
    ox = int((WR - cw) / 2 + dx * 0.5)
    oy = int((HR - ch) / 2 + dy * 0.5)
    out = frame.convert("RGB").crop((ox, oy, ox + cw, oy + ch)).resize((W, H))
    out = out.convert("RGBA")

    # caption
    font = ImageFont.truetype(FONTS["serif_b"], 46)
    cap = wrapped_caption(cfg["line"].split(), max(0.0, min(1.0, (t - 0.4) / (dur * 0.45))), font)
    out.alpha_composite(cap, (0, int(H * 0.67)))
    return out, (lx, ly)


def scene_end(cfg, t, dur):
    frame = bg_canvas().convert("RGBA")
    stars(frame, t * 0.8)
    f = min(1.0, t / dur)
    e = f * f * (3 - 2 * f)

    # medallion: circular crop of the child illustration, ring + glow, floats up
    page = Image.open(cfg["_img"]).convert("RGB")
    circ_d = int(WR * 0.44)
    sq = page.resize((circ_d, circ_d))
    mk = Image.new("L", (circ_d * 2, circ_d * 2), 0)
    ImageDraw.Draw(mk).ellipse([8, 8, circ_d * 2 - 9, circ_d * 2 - 9], fill=255)
    mk = mk.resize((circ_d, circ_d))
    circ = sq.convert("RGBA")
    circ.putalpha(mk)
    ring_d = circ_d + 30
    ring = Image.new("RGBA", (ring_d, ring_d), (0, 0, 0, 0))
    ImageDraw.Draw(ring).ellipse([3, 3, ring_d - 4, ring_d - 4], outline=(246, 236, 216, 255), width=7)
    cy = int(HR * 0.30 - 30 * e + circ_d // 2)
    cx = WR // 2
    frame = blend_screen(frame, Image.new("RGB", (WR, HR), AMBER), warm_glow(cx, cy, circ_d * 1.15, 0.30 + 0.06 * math.sin(t * 1.4)))
    frame.alpha_composite(circ, (cx - circ_d // 2, cy - circ_d // 2))
    frame.alpha_composite(ring, (cx - ring_d // 2, cy - ring_d // 2))

    out = frame.convert("RGB")

    # typed line 1 (the strongest line), then fade line 2, wordmark
    font1 = ImageFont.truetype(FONTS["serif_b"], 46)
    cap1 = wrapped_caption(cfg["line1"].split(), max(0.0, min(1.0, (t - 0.5) / (dur * 0.42))), font1)
    out = out.convert("RGBA")
    out.alpha_composite(cap1, (0, int(H * 0.60)))
    a2 = max(0.0, min(1.0, (t - dur * 0.55) / (dur * 0.20)))
    if a2 > 0:
        font2 = ImageFont.truetype(FONTS["serif_i"], 38)
        d = ImageDraw.Draw(out)
        sub = cfg["line2"]
        ws = d.textlength(sub, font=font2)
        if ws > 940:
            mid = sub.rfind(" ", 0, int(len(sub) * 940 / ws))
            lines = [sub[:mid], sub[mid + 1:]]
        else:
            lines = [sub]
        yy = int(H * 0.745)
        for ln in lines:
            ws = d.textlength(ln, font=font2)
            d.text(((W - ws) / 2, yy), ln, font=font2, fill=(224, 214, 194, int(225 * a2)))
            yy += 52
        if a2 > 0.6:
            a3 = max(0.0, min(1.0, (t - dur * 0.66) / (dur * 0.16)))
            if a3 > 0:
                font3 = ImageFont.truetype(FONTS["serif_b"], 29)
                label = "Order now: " + str(cfg.get("url", "brave-buddies.anveshkotturi.workers.dev"))
                ws3 = d.textlength(label, font=font3)
                d.text(((W - ws3) / 2, yy + 8), label, font=font3, fill=(240, 196, 110, int(242 * a3)))
            wordmark(out, yy + 58)
    return out, (WR // 2, HR // 2)


# ---------------------------------------------------------------- audio synth
SR = 24000  # matches the studio TTS rate; music is synth'd at the same rate (kept simple, still clean)


def _env(n, attack, decay):
    a = [min(1.0, i / max(1, attack)) for i in range(n)]
    return [a[i] * math.exp(-(i / SR) / decay) for i in range(n)]


def bell(freq, secs, amp=0.6, decay=1.1):
    n = int(secs * SR)
    env = _env(n, SR * 0.004, decay)
    out = [0.0] * n
    for h, ha in ((1, 1.0), (2.01, 0.34), (3.02, 0.12), (4.7, 0.05)):
        w = 2 * math.pi * freq * h / SR
        for i in range(n):
            out[i] += ha * math.sin(w * i) * env[i]
    return [v * amp / 1.5 for v in out]


def whoosh(secs=0.5, amp=0.35):
    n = int(secs * SR)
    rnd = random.Random(11)
    raw = [rnd.uniform(-1, 1) for _ in range(n)]
    # cheap lowpass: moving average twice
    for _ in range(2):
        k = 24
        acc = 0
        out = [0.0] * n
        for i in range(n):
            acc += raw[i]
            if i >= k:
                acc -= raw[i - k]
            out[i] = acc / k
        raw = out
    return [raw[i] * amp * math.sin(math.pi * i / n) ** 1.5 for i in range(n)]


def music_box(duration, seed=5):
    """Soft lullaby loop: music-box melody + low pad + simple echo."""
    n = int(duration * SR)
    buf = [0.0] * n
    rnd = random.Random(seed)
    # C major pentatonic-ish lullaby, gentle rising/falling phrases
    mel = [523.25, 659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25,
           587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 493.88, 523.25,
           659.25, 783.99, 880.00, 1046.5, 880.00, 783.99, 659.25, 587.33,
           523.25, 587.33, 659.25, 523.25]
    step = 0.86  # seconds per note
    t = 0.0
    for i, fq in enumerate(mel):
        if t >= duration:
            break
        note = bell(fq, min(2.6, duration - t), amp=0.20, decay=0.85)
        off = int(t * SR)
        for j, v in enumerate(note):
            if off + j < n:
                buf[off + j] += v
        # occasional soft octave sprinkle
        if i % 4 == 2:
            sp = bell(fq * 2, 1.2, amp=0.05, decay=0.5)
            off2 = int((t + 0.43) * SR)
            for j, v in enumerate(sp):
                if off2 + j < n:
                    buf[off2 + j] += v
        t += step
    # low pad
    w = 2 * math.pi * 130.81 / SR
    for i in range(n):
        buf[i] += 0.045 * math.sin(w * i) * min(1.0, i / (SR * 2)) * min(1.0, (n - i) / (SR * 2))
    # echo taps
    for delay_s, g in ((0.34, 0.22), (0.68, 0.09)):
        off = int(delay_s * SR)
        for i in range(off, n):
            buf[i] += buf[i - off] * g
    return [max(-1, min(1, v)) for v in buf]


def tts(text, voice, studio):
    req = urllib.request.Request(studio + "/tts", data=json.dumps({"text": text, "engine": "qwen3tts", "voice": voice}).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


def read_wav(data_or_path):
    src = io.BytesIO(data_or_path) if isinstance(data_or_path, bytes) else data_or_path
    with wave.open(src, "rb") as w:
        rate = w.getframerate()
        ch = w.getnchannels()
        sw = w.getsampwidth()
        frames = w.readframes(w.getnframes())
    assert sw == 2, f"expected 16-bit wav, got {sw * 8}-bit"
    vals = struct.unpack("<" + "h" * (len(frames) // 2), frames)
    if ch == 2:
        vals = [(vals[i] + vals[i + 1]) // 2 for i in range(0, len(vals), 2)]
    return rate, vals


def resample_to(vals, from_rate, to_rate):
    if from_rate == to_rate:
        return vals
    n = int(len(vals) * to_rate / from_rate)
    return [vals[min(len(vals) - 1, int(i * from_rate / to_rate))] for i in range(n)]


def write_wav(path, vals, rate=SR, stereo=False):
    import array
    iv = array.array("h", (int(max(-32767, min(32767, v))) for v in vals))
    with wave.open(path, "wb") as w:
        w.setnchannels(2 if stereo else 1)
        w.setsampwidth(2)
        w.setframerate(rate)
        if stereo:
            inter = array.array("h", [x for v in iv for x in (v, v)])
            w.writeframes(inter.tobytes())
        else:
            w.writeframes(iv.tobytes())


# ---------------------------------------------------------------- assembly
def main(spec_path, out_path):
    spec = json.load(open(spec_path, encoding="utf-8"))
    pages_dir = spec.get("pages_dir", ".")
    if not os.path.isabs(pages_dir):
        pages_dir = os.path.join(os.path.dirname(os.path.abspath(spec_path)), pages_dir)
    studio = spec.get("studio", "http://127.0.0.1:8001")
    voice = spec.get("voice", "serena")
    scenes = spec["scenes"]
    total = sum(s["secs"] for s in scenes)
    nframes = int(round(total * FPS))

    for s in scenes:
        if s.get("img"):
            s["_img"] = os.path.join(pages_dir, s["img"])

    # ---- audio ----
    vo = [0.0] * int(total * SR)
    sfx = [0.0] * int(total * SR)
    t0 = 0.0
    starts = []
    for s in scenes:
        starts.append(t0)
        t0 += s["secs"]

    for s, st in zip(scenes, starts):
        if s.get("vo"):
            rate, vals = read_wav(tts(s["vo"], voice, studio))
            vals = resample_to(vals, rate, SR)
            off = int((st + (0.15 if s["type"] == "hook" else 0.5)) * SR)
            for j, v in enumerate(vals):
                if off + j < len(vo):
                    vo[off + j] += v * 0.9

    # sfx: opening chime, a whoosh at each transition, a sparkle at the reveal finish
    def place(seq, at, gain=1.0):
        off = int(at * SR)
        for j, v in enumerate(seq):
            if 0 <= off + j < len(sfx):
                sfx[off + j] += v * gain

    place(bell(783.99, 3.0, amp=0.30, decay=1.6), starts[0] + 0.15)
    for st, s in zip(starts[1:], scenes[1:]):
        place(whoosh(0.55, amp=0.30), st - 0.28)
        if s["type"] == "scene":
            place(bell(1046.5, 2.0, amp=0.16, decay=0.9), st + 0.25)
    place(bell(659.25, 3.2, amp=0.22, decay=1.5), starts[-1] + 0.55)
    place(bell(987.77, 2.6, amp=0.15, decay=1.2), starts[-1] + 0.80)
    # reveal sparkle inside scene A (reveal finishes at 0.55+0.18 of the scene)
    for s, st in zip(scenes, starts):
        if s.get("reveal"):
            rt = st + s["secs"] * 0.73
            place(bell(1318.5, 1.4, amp=0.13, decay=0.5), rt)
            place(bell(1568.0, 1.4, amp=0.11, decay=0.5), rt + 0.16)
            place(bell(2093.0, 1.6, amp=0.09, decay=0.6), rt + 0.32)

    music = music_box(total + 0.5)
    bed = music[: len(sfx)]
    for i in range(len(bed)):
        v = bed[i] + sfx[i]
        bed[i] = max(-1, min(1, v))
    vo_path = out_path + ".vo.wav"
    bed_path = out_path + ".bed.wav"
    write_wav(vo_path, vo)
    write_wav(bed_path, bed, stereo=False)

    # ---- video ----
    ff = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-i", vo_path, "-i", bed_path,
        "-filter_complex", "[1:a]aformat=sample_fmts=flt[s1];[2:a]aformat=sample_fmts=flt,volume=0.55[s2];[s1][s2]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[a]",
        "-map", "0:v", "-map", "[a]",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", out_path,
    ]
    proc = subprocess.Popen(ff, stdin=subprocess.PIPE)

    idx = 0
    for si, (s, st) in enumerate(zip(scenes, starts)):
        dur = s["secs"]
        n = int(round(dur * FPS))
        for k in range(n):
            t = k / FPS
            if s["type"] == "hook":
                frame, _ = scene_hook(s, t, dur)
            elif s["type"] == "scene":
                frame, _ = scene_page(s, t, dur)
            else:
                frame, _ = scene_end(s, t, dur)
            rgb = frame.convert("RGB")
            if rgb.size != (W, H):
                ox = max(0, (rgb.width - W) // 2)
                oy = max(0, (rgb.height - H) // 2)
                rgb = rgb.crop((ox, oy, ox + W, oy + H))
                if rgb.size != (W, H):
                    rgb = rgb.resize((W, H))
            # scene-edge dips to dark for clean cuts
            edge = 1.0
            if k < 6:
                edge = 0.10 + 0.90 * (k / 6)
            if k >= n - 7:
                edge = max(0.10, 1.0 - 0.90 * ((k - (n - 8)) / 7))
            if edge < 1.0:
                rgb = ImageEnhance.Brightness(rgb).enhance(edge)
            proc.stdin.write(rgb.tobytes())
            idx += 1
            if idx % 120 == 0:
                print(f"  frame {idx}/{nframes}")
    proc.stdin.close()
    rc = proc.wait()
    os.remove(vo_path)
    os.remove(bed_path)
    if rc != 0:
        sys.exit(f"ffmpeg failed rc={rc}")
    print("wrote", out_path, f"({nframes} frames, {total:.1f}s)")
    if "--drive" in sys.argv:
        subprocess.run(
            [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "drive_sync.py"), "push", out_path, "--to", "reels"],
            check=False,
        )


if __name__ == "__main__":
    from PIL import ImageEnhance
    main(sys.argv[1], sys.argv[2])
