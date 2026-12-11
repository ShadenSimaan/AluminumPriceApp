"""Downloads the Klil pictures listed by build.mjs and stores them, cropped and resized, in public/klil.

Usage:  python -P images.py <crawl-dir> [--catalog-only]
Drawings cut from the series catalogs by catalog_pictures.py (<crawl-dir>/catalog/<makat>.png) fill in the
makats the site has no picture for. --catalog-only keeps the downloaded pictures and only adds those.
Line drawings (black on white) become 800 px 16-grey PNGs; colour photos become 700 px JPEGs.
Writes src/production/data/klilImages.json: {normalized makat: file name}.
"""
import io
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image, ImageChops, ImageOps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "klil")
INDEX = os.path.join(ROOT, "src", "production", "data", "klilImages.json")


def fetch(url: str) -> bytes | None:
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (catalog sync)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                if r.status != 200 or not r.headers.get("Content-Type", "").startswith("image/"):
                    return None
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except Exception:
            pass
        time.sleep(1 + i)
    return None


def is_colour(im: Image.Image) -> bool:
    rgb = im.convert("RGB").resize((96, 96))
    r, g, b = rgb.split()
    diff = ImageChops.lighter(ImageChops.difference(r, g), ImageChops.difference(g, b))
    hist = diff.histogram()
    strong = sum(hist[24:])
    return strong > 96 * 96 * 0.03


def process(key: str, data: bytes) -> str | None:
    im = Image.open(io.BytesIO(data))
    im.load()
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        im = Image.alpha_composite(bg, im)
    im = im.convert("RGB")
    grey = im.convert("L")
    box = ImageOps.invert(grey.point(lambda v: 255 if v > 242 else v)).getbbox()
    if box:
        im = im.crop(box)
    pad = max(6, int(max(im.size) * 0.03))
    im = ImageOps.expand(im, border=pad, fill=(255, 255, 255))
    if is_colour(im):
        im.thumbnail((700, 700), Image.LANCZOS)
        name = f"{key}.jpg"
        im.save(os.path.join(OUT, name), quality=82, optimize=True, progressive=True)
    else:
        g = im.convert("L")
        g.thumbnail((800, 800), Image.LANCZOS)
        name = f"{key}.png"
        g.quantize(16).save(os.path.join(OUT, name), optimize=True)
    return name


def main():
    crawl_dir = sys.argv[1]
    with open(os.path.join(crawl_dir, "pictures.json"), encoding="utf-8") as f:
        lists = json.load(f)
    os.makedirs(OUT, exist_ok=True)
    catalog_only = "--catalog-only" in sys.argv[2:]
    jobs = [(k, u, False) for k, u in lists["pictures"].items()] + [(k, u, True) for k, u in lists["fallbackPictures"].items()]
    if catalog_only:
        jobs = []

    def run(job):
        key, url, fallback = job
        data = fetch(url)
        if not data:
            return key, None, fallback
        try:
            return key, process(key, data), fallback
        except Exception as e:
            print("bad image", key, url, e)
            return key, None, fallback

    index, missing, fallbacks = {}, [], []
    if catalog_only:
        with open(INDEX, encoding="utf-8") as f:
            index = {k: v for k, v in json.load(f).items() if not v.startswith("catalog-")}
    with ThreadPoolExecutor(8) as ex:
        for i, (key, name, fallback) in enumerate(ex.map(run, jobs)):
            if name:
                index[key] = name
                if fallback:
                    fallbacks.append(key)
            elif not fallback:
                missing.append(key)
            if i % 250 == 0:
                print("images", i, "/", len(jobs))
    # Catalog drawings, only where the site has no picture.
    catalog_dir = os.path.join(crawl_dir, "catalog")
    from_catalog = []
    if os.path.isdir(catalog_dir):
        for f in sorted(os.listdir(catalog_dir)):
            key = f[:-4]
            if f.endswith(".png") and not f.startswith("review-") and key not in index:
                with open(os.path.join(catalog_dir, f), "rb") as fh:
                    index[key] = process(f"catalog-{key}", fh.read())
                from_catalog.append(key)
    # Remove files of an earlier run that are no longer listed.
    keep = set(index.values())
    for f in os.listdir(OUT):
        if f not in keep:
            os.remove(os.path.join(OUT, f))
    with open(INDEX, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(index.items())), f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    with open(os.path.join(crawl_dir, "images-report.json"), "w", encoding="utf-8") as f:
        json.dump({"missing": missing, "fallbacks": fallbacks, "fromCatalog": from_catalog}, f, indent=1)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f"done: {len(index)} pictures ({len(fallbacks)} for unlisted makats, {len(from_catalog)} from catalogs), {len(missing)} missing, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
