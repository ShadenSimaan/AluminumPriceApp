"""Profile index of an Alumil catalogue: makat → gr/m, Ix, Iy (rows: makat, 4×mm, Ix, Iy, gr/m)."""
import pymupdf, sys, re, json
MK = re.compile(r"^(?:[SM]\d{2,6}[A-Z]?\d?|AL\d{2,6}[A-Z]?|\d{7})(?:-\w+)?$")
NUM = re.compile(r"^\d+(?:,\d+)?$")
def run(pdf, pages):
    d = pymupdf.open(pdf); out = {}
    for pn in pages:
        p = d[pn - 1]; ws = p.get_text("words")
        if not any(w[4] == "gr/m" for w in ws): continue
        for m in [w for w in ws if MK.match(w[4])]:
            cy = (m[1] + m[3]) / 2
            nxt = [w for w in ws if MK.match(w[4]) and w is not m and abs((w[1]+w[3])/2 - cy) < 4 and w[0] > m[0]]
            xlim = min([w[0] for w in nxt], default=9999)
            vals = sorted([w for w in ws if NUM.match(w[4]) and m[2] < w[0] < xlim and abs((w[1]+w[3])/2 - cy) < 4], key=lambda w: w[0])
            if len(vals) >= 7:
                v = [float(w[4].replace(",", ".")) for w in vals[:7]]
                out[m[4]] = {"gm": v[6], "ix": v[4], "iy": v[5], "page": pn}
    return out
if __name__ == "__main__":
    a, b = map(int, sys.argv[2].split("-"))
    r = run(sys.argv[1], range(a, b + 1))
    json.dump(r, open(sys.argv[3], "w"), indent=0)
    print(len(r), sorted(r)[:200])
