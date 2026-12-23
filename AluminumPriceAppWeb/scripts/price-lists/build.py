"""Builds src/production/data/accessoryPriceLists.json from the suppliers' accessory price lists.

Sources:
  Klil   "מחירון אביזרים מעודכן 15-01-2026.xlsx"  code = Klil makat + 2-digit colour suffix (108036 = 1080 black)
  Alumil "doc1.xlsx" (הפרופיל אלומיניום חיפה — מחירון כללי)  Alumil 10-digit codes, series in the description
  klil-lookup.json      official Klil name + picture of each makat (klil_lookup.py)
  alumil-pictures.json  pictures cut from the Alumil technical catalogues (alumil_pictures.py)

Every price goes to the matching item already in the app (same makat in the same series: Alumin-Packer / Klil
centre items); the rest become new items, one per makat and series. Colour variants of a Klil makat are one item:
its price is the plain / natural variant and the other colours are listed in its notes.
Usage:  python -P build.py <klil.xlsx> <alumil.xlsx>
"""
import json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
DATA = os.path.join(ROOT, "src", "production", "data")
PUBLIC = os.path.join(ROOT, "public")
KLIL_PICS = os.path.join(PUBLIC, "accessories", "klil")
OUT = os.path.join(DATA, "accessoryPriceLists.json")

KLIL_SOURCE = "מחירון אביזרים קליל 15/01/2026"
ALUMIL_SOURCE = "מחירון הפרופיל אלומיניום חיפה (Alumil)"

# ---------- shared ----------

def kkey(m):
    return str(m or "").replace(" ", "").lstrip("0").upper()


def unit_of(u, name):
    u = str(u or "").strip()
    if u.startswith("מטר"):
        return "מ״א"
    if u.startswith("יח"):
        return "יח׳"
    return u or "יח׳"


def money(v):
    return round(float(v), 2)


# ---------- Klil ----------

# Series of the app (profiles / templates) a Klil series page or a number in the name stands for.
KLIL_APP_SERIES = ["1600", "1700", "2000", "2200", "2600", "4100", "4300", "4400", "4500", "4750", "4750WW", "4900", "4900 SG",
                   "5400", "5500", "5500D", "5600", "5800", "7000", "7000 MAGIC", "7100", "7300", "7400L", "7500", "7600", "7800",
                   "8300", "9000", "9200", "9400"]


def klil_page_series(title):
    t = title.upper()
    if "4750WW" in t:
        return "4750WW"
    if "4900 SG" in t:
        return "4900 SG"
    if "7000 MAGIC" in t:
        return "7000 MAGIC"
    m = re.search(r"\b(\d{4})(L|D)?\b", t)
    if not m:
        return None
    s = m.group(1) + (m.group(2) or "")
    if s == "7400":
        s = "7400L"
    return s if s in KLIL_APP_SERIES else None


def klil_name_series(text):
    out = []
    for m in re.finditer(r"(?<![\d.])(\d{4})(D|L|WW)?(?![\d.])", text):
        s = m.group(1) + (m.group(2) or "")
        if s == "7400":
            s = "7400L"
        if s in KLIL_APP_SERIES and s not in out:
            out.append(s)
    return out


COLORS = {"00": "", "30": "טבעי", "31": "101", "35": "פליז טבעי מט", "36": "שחור", "37": "שחור", "39": "לבן", "43": "פליז עתיק",
          "45": "פליז עתיק", "46": "פליז חלוד", "47": "כסף עתיק", "48": "כסף עתיק", "49": "כרום", "60": "לבן", "72": "RAL 1013",
          "95": "RAL 9001"}
PREFERRED = ["00", "30", "01", "36", "37", "60", "39"]
COLOR_WORDS = r"(טבעי|שחור|לבן|כסף עתיק|פליז עתיק|פליז חלוד|עתיק|כרום|RAL ?\d{4}|1013|9001|101)"
KLIL_TOOLS = re.compile(r"מבלט|שבלונה|יח' ידנית|יחידה פניאומטית|ביט טורקס|כלי עזר|סטופרים לפינוי|ארוסול|מניפת גוונים|מהדק להדבקת חציץ")


def clean_klil_name(name, several):
    n = re.sub(r"\s+", " ", str(name or "")).strip()
    if several:
        n = re.sub(r"\s*[-–]\s*" + COLOR_WORDS + r"\s*$", "", n)
    return n


def fetch(url):
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (catalog sync)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                if r.status == 200 and r.headers.get("Content-Type", "").startswith("image/"):
                    return r.read()
                return None
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except Exception:
            pass
        time.sleep(1 + i)
    return None


def klil_picture(key, img):
    """Downloads a Klil site picture into public/accessories/klil (700 px JPEG), once."""
    from PIL import Image, ImageOps
    import io
    name = f"{key}.jpg"
    path = os.path.join(KLIL_PICS, name)
    if os.path.exists(path):
        return name
    data = fetch(f"https://system.klil.co.il/Pictures/{img}")
    if not data:
        return None
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
            im = Image.alpha_composite(bg, im)
        im = im.convert("RGB")
        box = ImageOps.invert(im.convert("L").point(lambda v: 255 if v > 242 else v)).getbbox()
        if box:
            im = im.crop(box)
        im = ImageOps.expand(im, border=max(6, int(max(im.size) * 0.03)), fill=(255, 255, 255))
        im.thumbnail((700, 700), Image.LANCZOS)
        im.save(path, quality=82, optimize=True, progressive=True)
        return name
    except Exception as e:
        print("bad picture", key, e)
        return None


def build_klil(xlsx, existing, report):
    system = json.load(open(os.path.join(DATA, "klilSystem.json"), encoding="utf-8"))
    info = system["info"]
    images = json.load(open(os.path.join(DATA, "klilImages.json"), encoding="utf-8"))
    lookup = json.load(open(os.path.join(HERE, "klil-lookup.json"), encoding="utf-8"))
    graziani = {}
    for g in json.load(open(os.path.join(DATA, "grazianiCatalog.json"), encoding="utf-8"))["items"]:
        if g["series"] in KLIL_APP_SERIES:
            graziani.setdefault(kkey(g["makat"]), set()).add(g["series"])
    ws =openpyxl.load_workbook(xlsx, data_only=True).worksheets[0]
    groups = {}
    for r in list(ws.iter_rows(values_only=True))[3:]:
        if not r or r[0] is None or r[3] is None:
            continue
        code = str(r[0]).strip()
        if len(code) < 5:
            continue
        groups.setdefault(code[:-2], []).append({"code": code, "name": str(r[1] or "").strip(), "unit": r[2], "price": money(r[3])})

    # Pictures of makats the bundled Klil set has none for.
    os.makedirs(KLIL_PICS, exist_ok=True)
    need = [(kkey(b), (lookup.get(b) or {}).get("img")) for b in groups if kkey(b) not in images and (lookup.get(b) or {}).get("img")]
    with ThreadPoolExecutor(8) as ex:
        downloaded = dict(zip([k for k, _ in need], ex.map(lambda j: klil_picture(*j), need)))

    items, prices, skipped = [], {}, []
    for base, variants in sorted(groups.items()):
        key = kkey(base)
        names = " ".join(v["name"] for v in variants)
        if KLIL_TOOLS.search(names) or (len(base) == 4 and base.startswith("29")):
            skipped.append(f"{variants[0]['code']} {variants[0]['name']}")
            continue
        variants.sort(key=lambda v: (PREFERRED.index(v["code"][-2:]) if v["code"][-2:] in PREFERRED else 99, v["code"]))
        main = variants[0]
        off = info.get(key) if (info.get(key) or {}).get("kind") == "accessory" else None
        site = lookup.get(base) or {}
        several = len(variants) > 1
        name = clean_klil_name(site.get("name") or (off or {}).get("name") or main["name"], several)
        series = []
        for t in (off or {}).get("series", []):
            s = klil_page_series(t)
            if s and s not in series:
                series.append(s)
        if not series:
            series = klil_name_series(f"{names} {site.get('name') or ''}")
        if not series:  # Graziani sells the same Klil makat under a series
            series = sorted(graziani.get(key, set()) | set().union(*(graziani.get(kkey(v["code"]), set()) for v in variants)))
        if images.get(key):
            image = f"/klil/{images[key]}"
        elif downloaded.get(key):
            image = f"/accessories/klil/{downloaded[key]}"
        else:
            image = None
        note = [f"{KLIL_SOURCE} · מק״ט במחירון {main['code']}"]
        if several:
            note.append("גוונים: " + " · ".join(f"{v['code']}{(' ' + COLORS[v['code'][-2:]]) if COLORS.get(v['code'][-2:]) else ''} ₪{v['price']:g}" for v in variants))
        if not site and not off:
            note.append("לא נמצא באתר קליל — תיאור לפי המחירון")
        unit = unit_of(main["unit"], name)

        # Items already in the app with this makat get the price; the other series get a new item.
        have = existing.get(("קליל", key), {})
        for sid in have.values():
            prices[sid] = main["price"]
        targets = [s for s in (series or ["*"]) if s not in have]
        if have and targets == ["*"]:
            targets = []
        for s in targets:
            iid = f"pl-k-{s.replace(' ', '_')}-{key}"
            it = {"id": iid, "series": s, "makat": base, "name": name, "supplier": "קליל", "unit": unit, "section": KLIL_SOURCE, "notes": " | ".join(note)}
            if image:
                it["image"] = image
            items.append(it)
            prices[iid] = main["price"]
    report["klil"] = {"makats": len(groups), "skipped": skipped, "items": len(items), "pricedExisting": sum(1 for k in prices if not k.startswith("pl-")),
                      "withPicture": sum(1 for i in items if i.get("image")), "downloaded": sum(1 for v in downloaded.values() if v)}
    return items, prices


# ---------- Alumil ----------

ALUMIL_SERIES = {"S350", "M9660", "M630", "S650", "S560", "S700", "M450", "S67", "S77", "M11000"}
ALUMIL_TOOLS = re.compile(r"כרסום|כירסום|מכונ|מבלט")


def alumil_series(name):
    out = []
    for m in re.finditer(r"\b([MS])\s?-?(\d{2,5})\b", name):
        tok = m.group(1) + m.group(2)
        if tok in ALUMIL_SERIES:
            s = tok
        elif tok == "M560" or tok.startswith("S5") and len(tok) == 4:
            s = "S560"
        elif tok.startswith("M63") or tok == "M630":
            s = "M630"
        elif tok.startswith(("M196", "M197", "M198", "M96")):
            s = "M9660"
        elif tok.startswith(("S31", "S30")) and len(tok) >= 5:
            s = "S650"
        elif tok.startswith("S70") and len(tok) >= 5:
            s = "S700"
        elif tok.startswith("M45"):
            s = "M450"
        else:
            continue
        if s not in out:
            out.append(s)
    return out


def build_alumil(xlsx, existing, report):
    pics = json.load(open(os.path.join(HERE, "alumil-pictures.json"), encoding="utf-8"))
    ws = openpyxl.load_workbook(xlsx, data_only=True).worksheets[0]
    items, prices, skipped = [], {}, []
    for r in list(ws.iter_rows(values_only=True))[3:]:
        if not r or not r[1] or r[3] is None:
            continue
        code, name, price = str(r[1]).strip().rstrip("."), re.sub(r"\s+", " ", str(r[2] or "")).strip(), money(r[3])
        if ALUMIL_TOOLS.search(name) or code.startswith("85"):
            skipped.append(f"{code} {name}")
            continue
        series = alumil_series(name)
        pic = pics.get(code)
        if not series and pic:
            series = [pic["catalog"]]
        note = [f"{ALUMIL_SOURCE} · מחיר ללא מע״מ"]
        if pic:
            note.append(f"תמונה מקטלוג Alumil {pic['catalog']} עמ׳ {pic['page']}")
        unit = "מ״א" if re.match(r"(אטם|מברשת|גומי|ספוג)", name) and not re.search(r"פינ|סט|זוג|פקק|קוביה", name) else "יח׳"
        have = existing.get(("Alumil", code), {})
        for sid in have.values():
            prices[sid] = price
        for s in [x for x in (series or ["*"]) if x not in have]:
            iid = f"pl-a-{s}-{code}"
            it = {"id": iid, "series": s, "makat": code, "name": name, "supplier": "Alumil", "unit": unit, "section": ALUMIL_SOURCE, "notes": " | ".join(note)}
            if pic:
                it["image"] = f"/accessories/alumil/{code}.png"
            items.append(it)
            prices[iid] = price
    report["alumil"] = {"rows": ws.max_row, "skipped": skipped, "items": len(items), "withPicture": sum(1 for i in items if i.get("image"))}
    return items, prices


# ---------- the app's other accessories (Graziani, unmatched Alumin-Packer / Klil centre items) ----------

NAME_STOP = set("עבור עם ללא כולל לכנף לחלון לדלת בסט בשקית בגליל קליל סדרה סט זוג מתאים קיים".split())


def name_words(s):
    """Hebrew words of a description, without ל/ה/ו prefixes and plural endings, for comparing two names."""
    out = set()
    for w in re.sub(r"[()\"'״׳,.\-+/:]", " ", str(s or "")).split():
        if not re.search(r"[א-ת]", w):
            continue
        w = re.sub(r"^(ל|ה|ו)(?=[א-ת]{3,})", "", w)
        w = re.sub(r"(ים|ות)$", "", w) if len(w) > 4 else w
        if len(w) >= 3 and w not in NAME_STOP:
            out.add(w)
    return out


GENERIC_WORDS = set("אטם פקק פינה פינת ידית גלגל סגר ציר ניקוז כנף נעילה מנעול נגדי מברשת קוביה חלון דלת בורג מחבר סט".split())


def same_item(a, b, exact):
    """Two descriptions of one item: two shared words, or one when the full code matched exactly or the shared word
    is specific (שנפר, בולם…); a different number of tracks (2 / 3 נתיבים) is another item."""
    la, lb = re.findall(r"(\d)\s*נת", a), re.findall(r"(\d)\s*נת", b)
    if la and lb and la[0] != lb[0]:
        return False
    shared = name_words(a) & name_words(b)
    return len(shared) >= 2 or (len(shared) == 1 and (exact or not shared <= GENERIC_WORDS))


def price_by_name(klil_xlsx, items, report):
    """Klil list price of app items sold under a Klil code (Graziani writes them as 220200, 1623, (108036)…).
    A code found in the list counts only when the two descriptions share at least two words: Graziani reuses some
    numbers for other items (1602 = a tilt handle at Graziani, a wheel set at Klil)."""
    ws = openpyxl.load_workbook(klil_xlsx, data_only=True).worksheets[0]
    full, base = {}, {}
    for r in list(ws.iter_rows(values_only=True))[3:]:
        if not r or r[0] is None or r[3] is None:
            continue
        c = str(r[0]).strip()
        if len(c) < 5 or KLIL_TOOLS.search(str(r[1] or "")):
            continue
        v = (c, re.sub(r"\s+", " ", str(r[1] or "")).strip(), money(r[3]))
        full[kkey(c)] = v
        base.setdefault(kkey(c[:-2]), []).append(v)
    prices, sources, unmatched = {}, {}, []
    for a in items:
        k = kkey(a["makat"])
        keys = [k] + [kkey(m) for m in re.findall(r"\b(\d{4,8})\b", a["name"]) if kkey(m) != k]
        found = None
        for key in keys:
            cands = []
            if key in full:
                cands.append(full[key])
            if len(key) >= 6 and kkey(key[:-2]) in base:
                cands += base[kkey(key[:-2])]
            cands += base.get(key, [])
            pref = ["36", "37"] if "שחור" in a["name"] else ["60", "39"] if "לבן" in a["name"] else []
            cands.sort(key=lambda v: (kkey(v[0]) != key, v[0][-2:] not in pref, PREFERRED.index(v[0][-2:]) if v[0][-2:] in PREFERRED else 99))
            for v in cands:
                if same_item(a["name"], v[1], exact=len(key) >= 6 and kkey(v[0]) == key):
                    found = v
                    break
            if found:
                break
        if not found:
            unmatched.append(f"{a['id']} {a['makat']} {a['name']}")
            continue
        prices[a["id"]] = found[2]
        sources[a["id"]] = f"מחיר לפי {KLIL_SOURCE}: {found[0]} {found[1]}"
    report["byName"] = {"priced": len(prices), "unmatched": unmatched}
    return prices, sources


def main():
    catalog = json.load(open(os.path.join(DATA, "klilCatalog.json"), encoding="utf-8"))
    system = json.load(open(os.path.join(DATA, "klilSystem.json"), encoding="utf-8"))
    existing = {}
    for a in catalog["accessories"] + system["newAccessories"]:
        sup = "Alumil" if a["series"] in ("M9660", "s350", "S350") else "קליל"
        k = kkey(a["makat"]) if sup == "קליל" else a["makat"].strip()
        existing.setdefault((sup, k), {}).setdefault(a["series"], a["id"])
    report = {}
    k_items, k_prices = build_klil(sys.argv[1], existing, report)
    a_items, a_prices = build_alumil(sys.argv[2], existing, report)
    prices = {**k_prices, **a_prices}
    gz = json.load(open(os.path.join(DATA, "grazianiCatalog.json"), encoding="utf-8"))["items"]
    others = [a for a in catalog["accessories"] + system["newAccessories"] + gz if a["id"] not in prices]
    extra, sources = price_by_name(sys.argv[1], others, report)
    out = {
        "sources": {"klil": KLIL_SOURCE, "alumil": ALUMIL_SOURCE},
        "items": k_items + a_items,
        "prices": {**prices, **extra},
        "priceSources": sources,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    with open(os.path.join(HERE, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: {kk: (len(vv) if isinstance(vv, list) else vv) for kk, vv in v.items()} for k, v in report.items()}, ensure_ascii=False))


if __name__ == "__main__":
    main()
