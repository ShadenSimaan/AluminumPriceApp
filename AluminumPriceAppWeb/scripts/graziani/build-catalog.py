# Turns the extractor output (items.json + img/) into the app's bundled Graziani catalog:
#   src/production/data/grazianiCatalog.json  and  public/graziani/*.jpg
# Usage (PyMuPDF needed only for extract.py):
#   python scripts/graziani/extract.py Graziani2.pdf out
#   python scripts/graziani/build-catalog.py out
import sys, os, json, re, shutil

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, "..", ".."))
items = json.load(open(os.path.join(src, "items.json"), encoding="utf-8"))
img_out = os.path.join(root, "public", "graziani")
os.makedirs(img_out, exist_ok=True)

def series_of(section):
    m = re.search(r"\b(W\s?45|W\s?60|\d{4})\b", section)
    return m.group(1).replace(" ", "") if m else "*"

out, seen, used = [], set(), set()
for it in items:
    desc = re.sub(r"\s+", " ", it["description"]).strip() or it["short"]
    key = (it["section"], it["code"], desc)
    if not it["code"] or key in seen:
        continue
    seen.add(key)
    n = sum(1 for o in out if o["makat"] == it["code"] and o["page"] == it["page"])
    out.append({
        "id": f"gz-{it['page']}-{it['code']}" + (f"-{n + 1}" if n else ""),
        "makat": it["code"],
        "catalogName": re.sub(r"\s+", " ", it["short"]).strip(),
        "name": desc,
        "section": it["section"],
        "series": series_of(it["section"]),
        "page": it["page"],
        "image": f"/graziani/{it['image']}" if it.get("image") else None,
    })
    if it.get("image"):
        used.add(it["image"])
for fn in used:
    shutil.copyfile(os.path.join(src, "img", fn), os.path.join(img_out, fn))
catalog = {
    "source": "Graziani (גרציאני) catalog — alucenter.co.il/wp-content/uploads/2020/12/Graziani2.pdf",
    "supplier": "גרציאני",
    "website": "https://www.graziani-il.com/",
    "items": out,
}
json.dump(catalog, open(os.path.join(root, "src", "production", "data", "grazianiCatalog.json"), "w", encoding="utf-8"), ensure_ascii=False)
print(len(out), "items,", len(used), "photos")
