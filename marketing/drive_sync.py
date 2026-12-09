"""Sync Brave Buddies media to Google Drive — folder Brave Buddies/{reels,posts,books,pages}.
Wraps the google-workspace skill's google_api.py (OAuth token in the Hermes home). $0.

Usage (from the repo root):
  python marketing/drive_sync.py init                      # create/verify the folder structure
  python marketing/drive_sync.py push <file|glob>... --to reels|posts|books|pages [--name NAME]
  python marketing/drive_sync.py ls [reels|posts|books|pages]
"""
import glob
import json
import os
import subprocess
import sys

HERMES = os.environ.get("HERMES_HOME") or os.path.expanduser("~/AppData/Local/hermes")
GAPI = os.path.join(HERMES, "skills", "productivity", "google-workspace", "scripts", "google_api.py")
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "test", "drive_folders.json")
ROOT = "Brave Buddies"
SUBS = ["reels", "posts", "books", "pages"]


def gapi(*args):
    out = subprocess.run([sys.executable, GAPI, *args], capture_output=True, text=True, encoding="utf-8")
    if out.returncode != 0:
        raise SystemExit(f"gapi failed: {' '.join(args)}\n{out.stderr[:500]}")
    txt = out.stdout.strip()
    try:
        return json.loads(txt)
    except ValueError:
        return txt


def find_folder(name, parent=None):
    q = f"name = '{name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    if parent:
        q += f" and '{parent}' in parents"
    res = gapi("drive", "search", q, "--raw-query", "--max", "5")
    items = res if isinstance(res, list) else []
    return items[0]["id"] if items else None


def ensure_cache():
    try:
        with open(CACHE, encoding="utf-8") as f:
            c = json.load(f)
        ok = find_folder(ROOT) == c.get("root") and all(
            find_folder(s, c["root"]) == (c.get("subs") or {}).get(s) for s in SUBS
        )
        if ok:
            return c
    except Exception:
        pass
    root = find_folder(ROOT) or gapi("drive", "create-folder", ROOT)["id"]
    subs = {}
    for s in SUBS:
        subs[s] = find_folder(s, root) or gapi("drive", "create-folder", s, "--parent", root)["id"]
    c = {"root": root, "subs": subs}
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump(c, f, indent=1)
    return c


def main():
    a = sys.argv[1:]
    if not a:
        print(__doc__)
        return
    if a[0] == "init":
        print(json.dumps(ensure_cache(), indent=1))
        return
    if a[0] == "ls":
        c = ensure_cache()
        parent = c["subs"].get(a[1], c["root"]) if len(a) > 1 else c["root"]
        res = gapi("drive", "search", f"'{parent}' in parents and trashed = false", "--raw-query", "--max", "60")
        for it in res if isinstance(res, list) else []:
            print(f"{it['name']}")
        return
    if a[0] == "push":
        to = "pages"
        rest, name = [], None
        i = 1
        while i < len(a):
            if a[i] == "--to":
                to = a[i + 1]
                i += 2
            elif a[i] == "--name":
                name = a[i + 1]
                i += 2
            else:
                rest.append(a[i])
                i += 1
        if to not in SUBS:
            raise SystemExit(f"--to must be one of {SUBS}")
        c = ensure_cache()
        parent = c["subs"][to]
        files = [f for pat in rest for f in (glob.glob(pat) or [pat])]
        for f in files:
            if not os.path.isfile(f):
                print("skip (missing):", f)
                continue
            args = ["drive", "upload", f, "--parent", parent]
            if name and len(files) == 1:
                args += ["--name", name]
            res = gapi(*args)
            link = res.get("webViewLink", "") if isinstance(res, dict) else ""
            print(f"uploaded -> {to}: {os.path.basename(f)} {link}")
        return
    print(__doc__)


if __name__ == "__main__":
    main()
