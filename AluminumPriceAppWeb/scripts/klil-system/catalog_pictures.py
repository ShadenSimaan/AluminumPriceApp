"""Cuts profile drawings out of a Klil series catalog (PDF pages rendered to PNG) by their makat label.

Usage:  python -P catalog_pictures.py <crawl-dir> <pages-dir> <ocr.json>
  <pages-dir>  page*.png rendered at ~4000 px wide (the profile chapter of the catalog, e.g. 1700 pages 75-88)
  <ocr.json>   {page: [[text, x, y, w, h], ...]} from the Windows OCR engine (see README)
Writes <crawl-dir>/catalog/<makat>.png (full-resolution crop) and <crawl-dir>/catalog/review-<page>.png
(each crop with its OCR'd makat, to check the pairing by eye). images.py uses these crops only for
makats the Klil site has no picture for.
"""
import json
import os
import re
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageDraw

CELL, GROW = 10, 4


def blocks(page: Image.Image):
    """Boxes of ink separated by white space (labels and drawings are separate boxes)."""
    a = np.array(page.convert("L")) < 150
    H, W = a.shape
    a[: int(H * 0.07)] = False  # page header
    a[int(H * 0.965):] = False  # footer
    gh, gw = H // CELL, W // CELL
    g = a[: gh * CELL, : gw * CELL].reshape(gh, CELL, gw, CELL).any(axis=(1, 3))
    d = g.copy()
    for _ in range(GROW):
        e = d.copy()
        e[1:] |= d[:-1]; e[:-1] |= d[1:]; e[:, 1:] |= d[:, :-1]; e[:, :-1] |= d[:, 1:]
        d = e
    seen = np.zeros(d.shape, bool)
    out = []
    for y in range(gh):
        for x in range(gw):
            if d[y, x] and not seen[y, x]:
                q = deque([(y, x)]); seen[y, x] = True; y0 = y1 = y; x0 = x1 = x
                while q:
                    cy, cx = q.popleft()
                    y0, y1, x0, x1 = min(y0, cy), max(y1, cy), min(x0, cx), max(x1, cx)
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < gh and 0 <= nx < gw and d[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx))
                if (y1 - y0) * (x1 - x0) > 60:
                    out.append((x0 * CELL, y0 * CELL, (x1 + 1) * CELL, (y1 + 1) * CELL))
    return out


def gap(a, b):
    dx = max(0, b[0] - a[2], a[0] - b[2])
    dy = max(0, b[1] - a[3], a[1] - b[3])
    return (dx * dx + dy * dy) ** 0.5


def inside(pt, b):
    return b[0] <= pt[0] <= b[2] and b[1] <= pt[1] <= b[3]


def main():
    crawl_dir, pages_dir, ocr_path = sys.argv[1:4]
    out_dir = os.path.join(crawl_dir, "catalog")
    os.makedirs(out_dir, exist_ok=True)
    with open(ocr_path, encoding="utf-8-sig") as f:
        ocr = json.load(f)
    index_path = os.path.join(out_dir, "index.json")
    found = {}
    if os.path.exists(index_path):  # several catalogs feed one folder
        with open(index_path, encoding="utf-8") as f:
            found = json.load(f)
    for name in sorted(os.listdir(pages_dir)):
        m = re.fullmatch(r"page(\d+)\.png", name)
        if not m:
            continue
        pg = m.group(1)
        page = Image.open(os.path.join(pages_dir, name)).convert("L")
        W, H = page.size
        bx = blocks(page)
        words = [w for w in ocr.get(pg, []) if re.fullmatch(r"0\d{4}", w[0]) and w[4] >= 0.0145 * W]  # bold labels; dimension figures are smaller
        centres = [(w[1] + w[3] / 2, w[2] + w[4] / 2) for w in words]
        label_blocks = {i for i, b in enumerate(bx) for c in centres if inside(c, b)}

        def is_drawing(i, b):
            w, h = b[2] - b[0], b[3] - b[1]
            if i in label_blocks:
                return False
            if (b[1] + b[3]) / 2 < H * 0.14 and h < H * 0.08:  # chapter title / legend
                return False
            if (b[1] + b[3]) / 2 > H * 0.93:  # copyright footer
                return False
            return h > H * 0.02 and w > W * 0.03

        crops = []
        for word, c in zip(words, centres):
            own = next((b for b in bx if inside(c, b)), None)
            if own is None:
                continue
            if own[2] - own[0] > W * 0.3 or own[3] - own[1] > H * 0.15:
                drawing = own  # the label sits inside the drawing's box
            else:
                cands = [b for i, b in enumerate(bx) if is_drawing(i, b)]
                if not cands:
                    continue
                drawing = min(cands, key=lambda b: gap(own, b))
            key = word[0].lstrip("0")
            crop = page.crop(drawing)
            crop.save(os.path.join(out_dir, f"{key}.png"), optimize=True)
            found[key] = f"{os.path.basename(os.path.normpath(pages_dir))} page {pg}"
            crops.append((word[0], crop))
        if crops:
            tw = 360
            rows = (len(crops) + 3) // 4
            sheet = Image.new("L", (4 * tw, rows * (tw + 40)), 255)
            dr = ImageDraw.Draw(sheet)
            for k, (label, im) in enumerate(crops):
                t = im.copy(); t.thumbnail((tw - 10, tw - 10))
                x, y = (k % 4) * tw, (k // 4) * (tw + 40)
                sheet.paste(t, (x + 5, y + 36)); dr.text((x + 6, y + 4), label, fill=0, font_size=28)
            sheet.save(os.path.join(out_dir, f"review-{os.path.basename(os.path.normpath(pages_dir))}-{pg}.png"))
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump(found, f, indent=1)
    print(f"{len(found)} drawings cut from {pages_dir}")


if __name__ == "__main__":
    main()
