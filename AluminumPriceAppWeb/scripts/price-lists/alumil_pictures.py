"""Cuts the picture of every Alumil accessory code of the price list out of the Alumil technical catalogues.

Two layouts are read: the typology "List of accessories" tables (code | picture | description | quantity) and the
accessory cards (code in a dark header, photo under it). The picture is the union of the drawings / photos found
in the code's row (or card), rendered without the page text.
Usage:  python -P alumil_pictures.py <alumil-price-list.xlsx> <catalog-dir>
Writes public/accessories/alumil/<code>.png and alumil-pictures.json ({code: {catalog, page}}) next to this file.
"""
import io, json, os, re, sys
import openpyxl
import pymupdf as fitz
from PIL import Image, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "public", "accessories", "alumil")
INDEX = os.path.join(HERE, "alumil-pictures.json")
CATALOGS = ["S350", "M9660", "M630", "S650"]
CODE = re.compile(r"\b\d{3}[- ]?\d{2}[- ]?\d{3}[- ]?\d{2}\b")


def norm(s):
    return re.sub(r"\D", "", s)


def code_spans(page):
    """(code, rect, font size) of every catalogue code printed on the page."""
    out = []
    for b in page.get_text("dict")["blocks"]:
        for l in b.get("lines", []):
            for s in l["spans"]:
                for m in CODE.finditer(s["text"]):
                    out.append((norm(m.group()), fitz.Rect(s["bbox"]), s["size"]))
    return out


def picture_rects(page, region, drawings, images):
    """Drawings and photos inside region, without table rules and frames (long thin lines / big empty boxes)."""
    rs = []
    for d in drawings:
        r = d["rect"]
        if not region.intersects(r) or r.is_empty and r.width == 0 and r.height == 0:
            continue
        thin = min(r.width, r.height) < 1.2 and max(r.width, r.height) > 25
        rules_only = all(it[0] in ("l", "re") for it in d["items"]) and len(d["items"]) > 1 and max(r.width, r.height) > 60
        frame = r.width > region.width * 0.8 or r.height > region.height * 0.9
        dark_fill = d.get("fill") and sum(d["fill"]) < 0.6 and r.width > 60 and r.height < 40  # card header bar
        if thin or frame or dark_fill or rules_only:
            continue
        rs.append(r & region)
    for im in images:
        r = fitz.Rect(im["bbox"])
        if region.intersects(r):
            rs.append(r & region)
    rs = [r for r in rs if not r.is_empty]
    if not rs:
        return None
    u = fitz.Rect(rs[0])
    for r in rs[1:]:
        u |= r
    return u if u.width > 6 and u.height > 6 else None


def segments(drawings):
    """Every straight piece of the page's paths: (x0, y0, x1, y1)."""
    for d in drawings:
        for it in d["items"]:
            if it[0] == "l":
                yield it[1].x, it[1].y, it[2].x, it[2].y
            elif it[0] == "re":
                r = it[1]
                if min(r.width, r.height) < 1.5:
                    yield r.x0, (r.y0 + r.y1) / 2, r.x1, (r.y0 + r.y1) / 2
                else:
                    yield from ((r.x0, r.y0, r.x1, r.y0), (r.x0, r.y1, r.x1, r.y1), (r.x0, r.y0, r.x0, r.y1), (r.x1, r.y0, r.x1, r.y1))


def horizontal_rules(drawings):
    for x0, y0, x1, y1 in segments(drawings):
        if abs(y1 - y0) < 0.8 and abs(x1 - x0) > 60:
            yield round((y0 + y1) / 2, 1)


def table_regions(page, spans, codes):
    hdr = page.search_for("Accessory")
    if not hdr:
        return {}
    acc = hdr[0]
    ws = page.get_text("words")
    drawings = page.get_drawings()
    hlines = sorted(set(horizontal_rules(drawings)))
    ys = [s[1] for s in spans]
    out = {}
    for c, r, _ in spans:
        if c not in codes or r.x1 > acc.x0 + 5:
            continue
        cy = (r.y0 + r.y1) / 2
        above = [y for y in hlines if y < cy - 1]
        below = [y for y in hlines if y > cy + 1]
        if above and below:
            top, bot = above[-1], below[0]
        else:  # no rules: half-way to the neighbouring codes
            other = sorted(((s.y0 + s.y1) / 2) for s in ys if abs((s.y0 + s.y1) / 2 - cy) > 3)
            top = max([y for y in other if y < cy] or [cy - 25]); top = (top + cy) / 2
            bot = min([y for y in other if y > cy] or [cy + 25]); bot = (bot + cy) / 2
        desc = [w for w in ws if w[0] > acc.x1 - 2 and top < (w[1] + w[3]) / 2 < bot]
        right = min([w[0] for w in desc] or [acc.x1 + 40])
        left = max(r.x1, *(s.x1 for s in ys if top < (s.y0 + s.y1) / 2 < bot and s.x1 < acc.x0 + 5)) if ys else r.x1
        reg = fitz.Rect(left + 1, top + 1, right - 1, bot - 1)
        if reg.width > 8 and reg.height > 8:
            out.setdefault(c, reg)
    return out


def card_regions(page, spans, codes):
    """Accessory cards: a big code (≥ 12 pt) in a header; the card runs down to the next header in its column."""
    heads = [(c, r) for c, r, sz in spans if sz >= 12]
    out = {}
    for c, r in heads:
        if c not in codes:
            continue
        x0, x1 = r.x0 - 25, r.x1 + 25
        nxt = [h.y0 for _, h in heads if h.y0 > r.y1 + 5 and h.x0 < x1 and h.x1 > x0]
        bot = min(nxt or [page.rect.y1 - 30]) - 4
        reg = fitz.Rect(x0, r.y1 + 3, x1, bot)
        if reg.height > 20:
            out.setdefault(c, reg)
    return out


def erase_rules(im):
    """Whitens table rules crossing the picture: pixel rows / columns that are dark over most of their length."""
    g = im.convert("L"); w, h = g.size; px = g.load(); out = im.copy(); po = out.load()
    for y in range(h):
        if sum(1 for x in range(0, w, 2) if px[x, y] < 160) > 0.8 * (w / 2):
            for x in range(w):
                po[x, y] = (255, 255, 255)
    for x in range(w):
        if sum(1 for y in range(0, h, 2) if px[x, y] < 160) > 0.8 * (h / 2):
            for y in range(h):
                po[x, y] = (255, 255, 255)
    return out


def render(page, clip):
    clip = fitz.Rect(clip.x0 - 2, clip.y0 - 2, clip.x1 + 2, clip.y1 + 2)
    pix = page.get_pixmap(dpi=300, clip=clip)
    im = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
    im = erase_rules(im)
    box = ImageOps.invert(im.convert("L").point(lambda v: 255 if v > 240 else v)).getbbox()
    if box:
        im = im.crop(box)
    im = ImageOps.expand(im, border=max(6, int(max(im.size) * 0.04)), fill=(255, 255, 255))
    im.thumbnail((420, 420), Image.LANCZOS)
    return im


def main():
    ws = openpyxl.load_workbook(sys.argv[1], data_only=True).worksheets[0]
    codes = {str(r[1]).strip() for r in list(ws.iter_rows(values_only=True))[3:] if r and r[1]}
    os.makedirs(OUT, exist_ok=True)
    index = {}
    for name in CATALOGS:
        doc = fitz.open(os.path.join(sys.argv[2], f"{name}.pdf"))
        for pno in range(doc.page_count):
            page = doc[pno]
            spans = code_spans(page)
            if not any(c in codes and c not in index for c, _, _ in spans):
                continue
            regions = {**card_regions(page, spans, codes), **table_regions(page, spans, codes)}
            if not regions:
                continue
            drawings, images = page.get_drawings(), page.get_image_info()
            # Render the page without its text, so codes and captions stay out of the pictures.
            clean = fitz.open()
            clean.insert_pdf(doc, from_page=pno, to_page=pno)
            cp = clean[0]
            for b in cp.get_text("dict")["blocks"]:
                if b.get("type") == 0:
                    cp.add_redact_annot(fitz.Rect(b["bbox"]))
            cp.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_NONE)
            for c, reg in regions.items():
                if c in index:
                    continue
                pic = picture_rects(page, reg, drawings, images)
                if not pic:
                    continue
                im = render(cp, pic)
                if im.size[0] < 30 or im.size[1] < 20:
                    continue
                im.convert("L").quantize(32).save(os.path.join(OUT, f"{c}.png"), optimize=True) if _grey(im) else im.save(os.path.join(OUT, f"{c}.png"), optimize=True)
                index[c] = {"catalog": name, "page": pno + 1}
        print(name, "pictures so far", len(index), flush=True)
    json.dump(dict(sorted(index.items())), open(INDEX, "w", encoding="utf-8"), indent=0)
    print("done", len(index), "of", len(codes))


def _grey(im):
    r, g, b = im.split()
    from PIL import ImageChops
    d = ImageChops.lighter(ImageChops.difference(r, g), ImageChops.difference(g, b))
    return sum(d.histogram()[24:]) < im.size[0] * im.size[1] * 0.02


if __name__ == "__main__":
    main()
