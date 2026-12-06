"""Render today's reels for the Studio Marketing tab and upload them. Free (Pillow + ffmpeg, no AI).
Run from the brave-buddies folder:  python marketing\\make_reels.py
Asks for the Studio key (not stored). Needs: pip install pillow, and ffmpeg on PATH (winget install ffmpeg).
"""
import getpass, json, os, subprocess, sys, tempfile, urllib.request

SITE = os.environ.get("SITE", "https://brave-buddies.anveshkotturi.workers.dev")
UA = {"User-Agent": "brave-buddies-reels/1.0"}
KEY = os.environ.get("ADMIN_KEY") or getpass.getpass("Studio key: ").strip()

def call(path, data=b"{}", ctype="application/json"):
    req = urllib.request.Request(SITE + path, data=data, method="POST", headers={**UA, "x-admin-key": KEY, "content-type": ctype})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.load(r)

def main():
    m = call("/api/admin/marketing")
    b, book = m.get("bundle"), m.get("book") or {}
    if not b: sys.exit("No demo book yet. Press 'Make today's demo book' in Studio > Marketing first.")
    if not book.get("done"): sys.exit("The demo book is not finished yet: " + str(book.get("step") or book.get("status")))
    if not b.get("stage1"): sys.exit("Approve the book first (Studio > Marketing > Approve book). Reels are made after that.")
    tmp = tempfile.mkdtemp()
    here = os.path.dirname(os.path.abspath(__file__))
    for i, r in enumerate(b["reels"]):
        shots = []
        for n, (page, line) in enumerate(zip(r["pages"], r["lines"])):
            img = os.path.join(tmp, f"r{i}p{page}.img")
            with urllib.request.urlopen(urllib.request.Request(f"{SITE}/demo-page/{b['bookId']}/{page}", headers=UA), timeout=60) as resp:
                open(img, "wb").write(resp.read())
            shots.append({"img": img, "text": line, "secs": 3.0 if n == 0 else 3.5})
        spec = os.path.join(tmp, f"reel{i}.json"); json.dump({"shots": shots, "end": r["end"]}, open(spec, "w"))
        out = os.path.join(tmp, f"reel{i + 1}.mp4")
        subprocess.run([sys.executable, os.path.join(here, "reel.py"), spec, out], check=True)
        print("uploading reel", i + 1, "->", call(f"/api/admin/marketing/upload?reel={i}", open(out, "rb").read(), "video/mp4"))
    print("Done. Open Studio > Marketing to watch and approve.")

if __name__ == "__main__":
    main()
