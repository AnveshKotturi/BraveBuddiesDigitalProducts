"""Render a 9:16 slideshow reel from book pages. Free (PIL + ffmpeg).
Usage: python3 reel.py spec.json out.mp4
spec: {"shots":[{"img":"path.jpg","text":"Hook text","secs":2.5}], "end":"End card text"}
"""
import json, subprocess, sys, os, tempfile, textwrap
from PIL import Image, ImageFilter, ImageDraw, ImageFont
W, H, FPS = 1080, 1920, 30
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/lato/Lato-Black.ttf",
    "/usr/share/fonts/truetype/lato/Lato-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
    "/Library/Fonts/Arial Bold.ttf",
]
FONT = next((f for f in FONT_CANDIDATES if os.path.exists(f)), None)

def load_font(size=64):
    if FONT:
        return ImageFont.truetype(FONT, size)
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()

def concat_line(path):
    safe = path.replace("\\", "/").replace("'", "'\\''")
    return f"file '{safe}'\n"

def card(img_path, text):
    c = Image.new("RGB", (W, H), (24, 28, 58))
    if img_path:
        im = Image.open(img_path).convert("RGB")
        bg = im.resize((H, H)).crop(((H-W)//2, 0, (H-W)//2+W, H)).filter(ImageFilter.GaussianBlur(40))
        c.paste(bg, (0, 0))
        c.paste(Image.new("RGB", (W, H), (0, 0, 0)), (0, 0), Image.new("L", (W, H), 70))
        fg = im.resize((W, int(im.height * W / im.width)))
        c.paste(fg, (0, (H - fg.height) // 2 + 180))
    if text:
        d = ImageDraw.Draw(c); f = load_font(64)
        lines = textwrap.wrap(text, 24); lh = 80; y = 230
        bh = lh * len(lines) + 60
        d.rounded_rectangle((60, y - 30, W - 60, y - 30 + bh), 36, fill=(255, 250, 240))
        for i, ln in enumerate(lines):
            tw = d.textlength(ln, font=f)
            d.text(((W - tw) / 2, y + i * lh), ln, font=f, fill=(30, 30, 60))
    return c

def main(spec_path, out):
    with open(spec_path, encoding="utf-8") as fh:
        spec = json.load(fh)
    base = os.path.dirname(os.path.abspath(spec_path))
    shots = list(spec["shots"])
    if spec.get("end"): shots.append({"img": None, "text": spec["end"], "secs": 2.5})
    tmp = tempfile.mkdtemp(); parts = []
    for i, s in enumerate(shots):
        p = os.path.join(base, s["img"]) if s.get("img") else None
        still = os.path.join(tmp, f"{i}.png"); card(p, s.get("text")).save(still)
        n = int(s["secs"] * FPS); seg = os.path.join(tmp, f"{i}.mp4")
        z = "min(zoom+0.0008,1.08)" if i % 2 == 0 else "if(eq(on,1),1.08,max(zoom-0.0008,1))"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-i", still, "-vf",
            f"scale={W*2}:{H*2},zoompan=z='{z}':d={n}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={W}x{H}:fps={FPS},format=yuv420p",
            "-frames:v", str(n), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "4500k", "-bufsize", "9000k", seg], check=True)
        parts.append(seg)
    lst = os.path.join(tmp, "l.txt")
    with open(lst, "w", encoding="utf-8") as fh:
        fh.write("".join(concat_line(p) for p in parts))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst,
        "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest", "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-b:a", "128k",
        "-movflags", "+faststart", out], check=True)
    print("wrote", out)

if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
