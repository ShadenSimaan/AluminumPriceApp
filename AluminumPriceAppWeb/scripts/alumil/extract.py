"""Extract every 'Profile cuttings' table of an Alumil technical catalogue into JSON.
usage: extract.py catalogue.pdf out.json"""
import pymupdf, sys, json, re
sys.path.insert(0, __file__.rsplit("\\",1)[0].rsplit("/",1)[0])
from shapes import segs, shape_at
QTY = re.compile(r"(\d+)\s*τε[µμ]", re.I)
MAKAT = re.compile(r"\b([SMsm]\d{3,6}[A-Z]?)\b")
def lines(words):
    """group words into lines by (block, line)"""
    out = {}
    for w in words:
        out.setdefault((w[5], w[6]), []).append(w)
    res = []
    for ws in out.values():
        ws.sort(key=lambda w: w[0])
        res.append((min(w[0] for w in ws), min(w[1] for w in ws), max(w[2] for w in ws), max(w[3] for w in ws), " ".join(w[4] for w in ws)))
    return res
def page_tables(p):
    hdrs = p.search_for("Profile cuttings")
    if not hdrs: return []
    words = p.get_text("words"); sg = segs(p); L = lines(words)
    tables = []
    for h in hdrs:
        # table horizontal extent: the dark header band ≈ cell lines; estimate from the header text centre
        cx = (h.x0 + h.x1) / 2
        # find column: lines below the header within ±170pt of centre
        x0, x1 = cx - 175, cx + 175
        body = [l for l in L if l[1] > h.y1 - 1 and x0 < (l[0] + l[2]) / 2 < x1]
        body.sort(key=lambda l: l[1])
        # qty anchors
        rows = []
        stop = None
        for l in body:
            if "Profile cuttings" in l[4] or "Accessory cuttings" in l[4] or "Κοπές εξαρτημάτων" in l[4]:
                if l[1] > h.y1 + 5: stop = l[1]; break
        if stop: body = [l for l in body if l[1] < stop]
        anchors = [l for l in body if QTY.search(l[4]) or re.search(r"\bset\b|σέτ", l[4])]
        tables.append({"hdr": [h.x0, h.y0, h.x1, h.y1], "body": body, "anchors": anchors, "sg": sg})
    return tables
def parse_table(t):
    body, anchors, sg = t["body"], sorted(t["anchors"], key=lambda l: l[1]), t["sg"]
    if not anchors: return []
    qx = min(a[0] for a in anchors)
    ys = [ (a[1]+a[3])/2 for a in anchors ]
    bounds = [ys[0]-17] + [ (ys[i]+ys[i+1])/2 for i in range(len(ys)-1) ] + [ys[-1]+17]
    sub = None; out = []
    # sub-headers: lines above first band or lines without qty that sit alone between bands and are centred
    subs = [l for l in body if l[3] < bounds[0] + 2 and "cuttings" not in l[4]]
    if subs: sub = " ".join(l[4] for l in subs)
    for i, a in enumerate(anchors):
        y0, y1 = bounds[i], bounds[i+1]
        cell = [l for l in body if y0 <= (l[1]+l[3])/2 < y1 and l is not a]
        # a sub-header inside a band (spanning row): detect lines containing '|' and a makat with no formula/qty — handled below
        label = [l for l in cell if l[2] < qx - 60 and l[0] < (t["hdr"][0]+t["hdr"][2])/2 - 40]
        form = [l for l in cell if l not in label and l[0] < qx - 5]
        ftxt = " ".join(l[4] for l in sorted(form, key=lambda l: l[0]))
        ltxt = " ".join(l[4] for l in sorted(label, key=lambda l: (l[1], l[0])))
        shape = None
        if form:
            f = max(form, key=lambda l: len(l[4]))
            shape = shape_at(sg, (f[0]+f[2])/2, (f[1]+f[3])/2, (f[0]+f[2])/2-95, (f[0]+f[2])/2+95)
        out.append({"label": ltxt, "eq": ftxt, "qty": a[4], "shape": shape, "y": a[1]})
    return [{"sub": sub, "rows": out}]
def main(pdf, outp):
    d = pymupdf.open(pdf); res = []
    for i, p in enumerate(d):
        for t in page_tables(p):
            # title: english typology name near the top of the page
            words = p.get_text("words")
            title = " ".join(l[4] for l in sorted(lines(words), key=lambda l: l[1]) if l[1] < t["hdr"][1] and l[1] > 60 and re.search(r"[a-z]{3}", l[4]) and "INDEX" not in l[4] and "SMARTIA" not in l[4])[:200]
            for tb in parse_table(t):
                res.append({"pdfPage": i+1, "title": title, **tb})
    json.dump(res, open(outp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(res), "tables")
main(sys.argv[1], sys.argv[2])
