"""Builds src/production/data/alumilSystem.json from the Alumil sources in this folder.

Sources (all taken from Alumil Connect, alumilcom.sharepoint.com, with the user's own sign-in):
  <S>.index.json      profile index of the technical catalogue (gr/m, Ix, Iy, page) — tools: index.py
  <S>.connect.json    Alumil Connect "Profiles" list: makat as listed, use, standard bar length, status
  <S>.templates.txt   typologies transcribed from the catalogue's "Profile cuttings" tables (extract.py +
                      shapes.py read the drawn outline of each piece: rectangle = 90°, trapezoid = 45°)
usage: python scripts/alumil/build.py
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "src", "production", "data", "alumilSystem.json")
SERIES = {"S350": {"catalog": "S350.pdf", "title": "Alumil S350 — Technical Catalogue"}}
USE_HE = {
    "TRACK PROFILE": "מסילה (משקוף)", "SASH PROFILE": "כנף", "INTERLOCK PROFILE": "שולב (אגף)", "MOSQUITO NET PROFILE": "רשת",
    "ADD-ON PROFILE": "פרופיל תוספת", "ADJOINING PROFILE": "פרופיל חיבור", "TRIM PROFILE": "הלבשה", "GLAZING BEAD": "סרגל זיגוג",
    "T PROFILE": "קורת T", "FRAME": "משקוף", "COVER PROFIL": "כיסוי", "SHUTTERS SYSTEM PROFILE": "תריס", "ROD PROFILE": "מוט",
    "DECORATIVE PROFILE": "פרופיל דקורטיבי", "STIFFENER": "מחזק", "NOT ASSIGNED": "פרופיל עזר",
}
CATEGORY = {"מסילה (משקוף)": "משקופים", "משקוף": "משקופים", "כנף": "כנפיים", "שולב (אגף)": "שולבים", "רשת": "רשתות", "סרגל זיגוג": "סרגלים", "תריס": "תריסים"}
def main():
    profiles, info, templates = [], {}, []
    for s, meta in SERIES.items():
        idx = json.load(open(os.path.join(HERE, f"{s}.index.json"), encoding="utf-8"))
        con = json.load(open(os.path.join(HERE, f"{s}.connect.json"), encoding="utf-8"))
        for makat in sorted(idx):
            row = idx[makat]; c = con.get(makat)
            use = c[1] if c else ""
            he = USE_HE.get(use, "פרופיל")
            p = {"id": f"as-{s.lower()}-{makat}", "series": s, "makat": makat, "name": he, "weightGm": row["gm"], "supplier": "Alumil",
                 "notes": f"קטלוג Alumil {s} עמ׳ {row['page']}: {row['gm']} גרם/מ׳, Ix {row['ix']} Iy {row['iy']} cm⁴" + (f" · Alumil Connect: {use}" if use else "")}
            if c and c[2]: p["stockLengthMm"] = int(c[2])
            if he in CATEGORY: p["category"] = CATEGORY[he]
            profiles.append(p)
            info[makat] = {"series": s, "use": use, "connectMakat": c[0] if c else None, "weightGm": row["gm"], "ixCm4": row["ix"], "iyCm4": row["iy"], "page": row["page"], "barMm": int(c[2]) if c and c[2] else None}
        ids = {p["makat"]: p["id"] for p in profiles if p["series"] == s}
        cur = None
        for ln, raw in enumerate(open(os.path.join(HERE, f"{s}.templates.txt"), encoding="utf-8"), 1):
            line = raw.strip()
            if not line or line.startswith("#"): continue
            f = line.split("|")
            if line.startswith("@"):
                tid, page, name, title = f[0][1:], int(f[1]), f[2], f[3]
                cur = {"id": f"at-{tid}", "series": s, "name": name, "notes": f"מקור: Alumil {s}, קטלוג טכני עמ׳ {page} — {title}. נוסחאות הקטלוג: Fw = L, Fh = H.", "parts": [], "glass": []}
                templates.append(cur); continue
            src = f"Alumil {s} · עמ׳ {page}"
            if f[0] == "G":
                cur["glass"].append({"label": "זכוכית", "eqW": f[1], "eqH": f[2], "qty": int(f[3]), "note": f"קטלוג: {f[4]}"}); continue
            makat, label, eq, qty, left, right, ceq = f
            if makat not in ids: sys.exit(f"{s}.templates.txt:{ln}: {makat} not in the profile index")
            cur["parts"].append({"profileId": ids[makat], "label": label, "eq": eq, "qty": int(qty),
                                 "cut": {"left": left, "right": right, "axis": label, "source": src, "note": f"בקטלוג: {ceq}"}})
    data = {"source": "Alumil Connect (alumilcom.sharepoint.com) — technical catalogues and the Profiles list",
            "catalogs": {s: m["catalog"] for s, m in SERIES.items()}, "info": info, "newProfiles": profiles, "templates": templates}
    json.dump(data, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(profiles), "profiles,", len(templates), "templates →", os.path.normpath(OUT))
main()
