# Extract Graziani catalog items: makat, short name, description, section title, page, photo crop.
import sys, re, json, os
import pymupdf

src, outdir = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(outdir, "img"), exist_ok=True)
doc = pymupdf.open(src)
MIRROR = str.maketrans("()", ")(")
items = []
last_title = {}

def spans_of(page):
    # Word-level boxes (text runs in this PDF sometimes cross cell borders); font size from the span dict.
    sizes = []
    for b in page.get_text("dict")["blocks"]:
        for l in b.get("lines", []):
            for s in l["spans"]:
                sizes.append((pymupdf.Rect(s["bbox"]), s["size"]))
    out = []
    for x0, y0, x1, y1, t, *_ in page.get_text("words"):
        if not t.strip():
            continue
        c = pymupdf.Point((x0 + x1) / 2, (y0 + y1) / 2)
        size = next((sz for r, sz in sizes if c in r), 8.0)
        out.append({"t": t, "x0": x0, "y0": y0, "x1": x1, "y1": y1, "size": size})
    return out

def rtl_join(spans):
    # Visual right-to-left: rightmost first. Hebrew spans are already logical; numbers stay as written.
    parts = [s["t"].strip() for s in sorted(spans, key=lambda s: -s["x1"])]
    txt = " ".join(p for p in parts if p)
    txt = txt.translate(MIRROR)
    return re.sub(r"\s+", " ", txt).strip()

def lines_of(spans):
    rows = []
    for s in sorted(spans, key=lambda s: (s["y0"] + s["y1"]) / 2):
        yc = (s["y0"] + s["y1"]) / 2
        if rows and abs(rows[-1]["yc"] - yc) <= 3.2:
            rows[-1]["spans"].append(s)
        else:
            rows.append({"yc": yc, "spans": [s]})
    return rows

TOKEN = re.compile(r"[A-Za-z]{0,4}\d[\dA-Za-z\-\.]*")

for pno, page in enumerate(doc):
    W = page.rect.width
    spans = spans_of(page)
    rects = []
    for d in page.get_drawings():
        r = d.get("rect")
        if r is not None and d.get("fill") is not None and 60 < r.width < 260 and 40 < r.height < 260:
            rects.append(r)
    # Section titles per half page (large text near the top).
    titles = {}
    for half in (0, 1):
        tl = [s for s in spans if s["size"] >= 16 and s["y1"] < 90 and ((s["x0"] + s["x1"]) / 2 >= W / 2) == bool(half)]
        t = rtl_join(tl)
        n = len(t)
        if n % 2 == 0 and t[: n // 2] == t[n // 2 :]:
            t = t[: n // 2]
        titles[half] = t.strip() or last_title.get(half, "")
        last_title[half] = titles[half]
    headers = [s for s in spans if s["t"].strip() in ("מק״ט", "מק\"ט", "מקט")]
    for h in headers:
        desc_hdr = [s for s in spans if "תאור" in s["t"] and abs(s["y0"] - h["y0"]) < 3 and s["x1"] < h["x0"] and h["x0"] - s["x1"] < 120]
        if not desc_hdr:
            continue
        dh = max(desc_hdr, key=lambda s: s["x1"])
        split = dh["x1"] + 3
        cell_left = h["x1"] - 158
        cell_right = h["x1"] + 12
        body = [s for s in spans if s["y0"] >= h["y1"] - 0.5 and s["y0"] < h["y1"] + 75 and cell_left <= (s["x0"] + s["x1"]) / 2 <= cell_right and s is not h]
        # stop at the next header or big gap
        body = [s for s in body if not any(hh["y0"] > h["y0"] + 2 and hh["y0"] <= s["y0"] and abs(hh["x0"] - h["x0"]) < 30 for hh in headers)]
        rows = lines_of(body)
        kept, last = [], h["y1"]
        for r in rows:
            if r["yc"] - last > 14:
                break
            kept.append(r)
            last = r["yc"]
        # photo box above the header: from the previous row in this column (or the page top) to the header
        above = [hh for hh in headers if abs(hh["x1"] - h["x1"]) < 30 and hh["y0"] < h["y0"] - 20]
        top = (max(hh["y1"] for hh in above) + 34) if above else max(80, h["y0"] - 140)
        top = max(top, h["y0"] - 150)
        box = pymupdf.Rect(h["x1"] - 162, top, h["x1"] + 12, h["y0"] - 3)
        half = 1 if h["x0"] >= W / 2 else 0
        # Item rows: every row with a code in the makat column starts an item; following rows without
        # a code continue its description.
        cur = None
        group = []
        for r in kept:
            mk = [s for s in r["spans"] if s["x0"] >= split - 1]
            ds = [s for s in r["spans"] if s["x0"] < split - 1]
            mtxt = rtl_join(mk)
            codes = TOKEN.findall(mtxt)
            if codes:
                cur = {"makatCell": mtxt, "code": max(codes, key=len), "desc": [rtl_join(ds)] if ds else []}
                group.append(cur)
            elif cur is not None:
                if ds:
                    cur["desc"].append(rtl_join(ds))
                if mk:
                    cur["makatCell"] += " " + mtxt
        for g in group:
            name = re.sub(r"\s+", " ", TOKEN.sub("", g["makatCell"])).strip(" -")
            items.append({
                "page": pno + 1,
                "section": titles[half],
                "code": g["code"],
                "short": name,
                "description": " ".join(x for x in g["desc"] if x),
                "box": [round(box.x0, 1), round(box.y0, 1), round(box.x1, 1), round(box.y1, 1)] if box else None,
                "_hdr": [round(h["x0"]), round(h["y0"])],
            })

# Photos: one crop per box, shared by items under the same header.
seen = {}
for it in items:
    if not it["box"]:
        it["image"] = None
        continue
    key = (it["page"], tuple(it["box"]))
    if key not in seen:
        fn = f"p{it['page']:02d}_{int(it['box'][0])}_{int(it['box'][1])}.jpg"
        pix = doc[it["page"] - 1].get_pixmap(dpi=110, clip=pymupdf.Rect(*it["box"]))
        pix.save(os.path.join(outdir, "img", fn), jpg_quality=72)
        seen[key] = fn
    it["image"] = seen[key]

json.dump(items, open(os.path.join(outdir, "items.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(items), "items,", len(seen), "photos,", sum(1 for i in items if not i["box"]), "without photo")
