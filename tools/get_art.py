"""Fill art.json with a cover address and a background color for each release.

Run from the app folder after releases.json or shows.json changes:  python3 tools/get_art.py [artist-ids.tsv]
Needs Pillow, and access to open.spotify.com and i.scdn.co.
Artist photos (for upcoming albums and shows) need the artist's Spotify ID, from the
optional file (one "ID<tab>name" per line). Artists already in art.json are kept.
"""
import colorsys, io, json, sys, time, urllib.parse, urllib.request
from PIL import Image

ARTISTS = {}
if len(sys.argv) > 1:
    for line in open(sys.argv[1], encoding="utf-8"):
        id, _, name = line.rstrip("\n").partition("\t")
        if name: ARTISTS.setdefault(name.split("\t")[0], id)

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20) as r:
        return r.read()

def image_url(kind, id):
    link = urllib.parse.quote(f"https://open.spotify.com/{kind}/{id}", safe="")
    thumb = json.loads(get(f"https://open.spotify.com/oembed?url={link}"))["thumbnail_url"]
    return "https://i.scdn.co/image/" + thumb.rsplit("/", 1)[1]

def color(url):
    """The cover's most present strong color, held dark enough for white text."""
    im = Image.open(io.BytesIO(get(url))).convert("RGB").resize((64, 64)).quantize(12)
    pal = im.getpalette()
    def parts(i): return colorsys.rgb_to_hls(*(c / 255 for c in pal[i * 3:i * 3 + 3]))
    def score(n, i):
        h, l, s = parts(i)
        return n * (0.08 + s * (1 - abs(2 * l - 1)))
    h, l, s = parts(max(im.getcolors(), key=lambda c: score(*c))[1])
    r, g, b = colorsys.hls_to_rgb(h, min(max(l, 0.24), 0.36), min(s, 0.62))
    return "#%02x%02x%02x" % tuple(round(c * 255) for c in (r, g, b))

data = json.load(open("releases.json"))
try: old = json.load(open("art.json"))
except FileNotFoundError: old = {}
art, failed = {"releases": {}, "artists": old.get("artists", {})}, []
for r in data["releases"]:
    known = old.get("releases", {}).get(r["id"])
    if known: art["releases"][r["id"]] = known; continue
    try:
        img = image_url("album", r["id"])
        art["releases"][r["id"]] = {"img": img, "color": color(img)}
        time.sleep(0.2)
    except Exception as e: failed.append(f"{r['t']}: {e}")
wanted = [u["a"] for u in data.get("upcoming", [])]
try: wanted += [name for s in json.load(open("shows.json"))["shows"] for name in s["a"]]
except FileNotFoundError: pass
for name in dict.fromkeys(wanted):
    if name in art["artists"]: continue
    if name not in ARTISTS: failed.append(f"{name}: no Spotify ID"); continue
    try: art["artists"][name] = image_url("artist", ARTISTS[name])
    except Exception as e: failed.append(f"{name}: {e}")
json.dump(art, open("art.json", "w"), indent=1)
print(len(art["releases"]), "covers,", len(art["artists"]), "artists"); print("\n".join(failed))
sys.exit(bool(failed))
