"""Generate src/production/data/klilCutSheetsSeries.ts from the hand transcriptions in data/<series>.txt.

Transcription format (one file per series):
  # series 4300 ; pdfPage = page + 15            header: offset for chapter ב pages
  @<page>|<title>                                  chapter ב sheet
  @<chapter><page>|<title>|<pdfPage>               sheet of another chapter (e.g. @ד4|...|78)
  makat|desc|qty|eq|shape                          shape R T D E S, "-" = no cut length (+)
  B|makat|glass                                    glazing bead from a glazing table (two rows: L and H, straight)
  N|makat,makat|text|chapter|page|pdfPage          manufacturing note
  G|makat,makat|note                               interchangeable profiles listed together by the catalog
"""
import json, re, sys, pathlib

SOURCES = {
    "1700": ("קליל 1700 — סדרות הזזה", "1700_20250304151216901.pdf", "מהדורה 5"),
    "4300": ("קליל בלגי 4300 — סדרות ציר", "4300.pdf", "מהדורה 6"),
    "4500": ("קליל 4500 — סדרות ציר", "4500[1].pdf", "מהדורה 1"),
    "7300": ("קליל 7300 — סדרות הזזה", "7300.pdf", ""),
    "4400": ("קליל קלאסי 4400 — סדרות ציר", "4400.pdf", "מהדורה 2"),
    "2600": ("קליל באוהאוס 2600 — הרם והזז", "2600.pdf", "מהדורה 1"),
    "2000": ("קליל 2000", "2000.pdf", ""),
    "4900": ("קליל אופיס 4900 — דלתות ציר", "4900.pdf", "מהדורה 3"),
    "9000": ("קליל בייסיק 9000", "klil 9000 full.pdf", ""),
    "7000": ("קליל 7000", "", ""),
}
CH = {"ב": "b", "ג": "c", "ד": "d", "ה": "e", "ו": "f", "א": "a"}
SHAPE = {"R": "R", "T": "T", "D": "D", "E": "E", "S": "S"}

def q(s):
    return json.dumps(s, ensure_ascii=False)

def parse(path):
    series = None; offset = 0; sheets = []; notes = []; groups = []; meta = {}
    for ln, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            m = re.search(r"series\s+(\S+)", line)
            if m: series = m.group(1)
            m = re.search(r"pdfPage\s*=\s*page\s*\+\s*(\d+)", line)
            if m: offset = int(m.group(1))
            for k in ("title", "file", "edition", "url"):
                m = re.search(rf"\b{k}\s*=\s*([^;]+)", line)
                if m: meta[k] = m.group(1).strip()
            continue
        f = [x.strip() for x in line.split("|")]
        if line.startswith("@"):
            head = f[0][1:]
            m = re.fullmatch(r"([א-ת]?)(\d+)", head)
            if not m: sys.exit(f"{path}:{ln}: bad sheet header {line}")
            chap = m.group(1) or "ב"; page = int(m.group(2))
            pdf = int(f[2]) if len(f) > 2 and f[2] else page + offset
            sheets.append({"chapter": chap, "page": page, "pdf": pdf, "title": f[1], "rows": []})
            continue
        if f[0] == "N":
            notes.append((f[1].split(","), f[2], f[3], int(f[4]), int(f[5]))); continue
        if f[0] == "G":
            groups.append((f[1].split(","), f[2])); continue
        if not sheets: sys.exit(f"{path}:{ln}: row before sheet")
        if f[0] == "B":
            makat, glass = f[1], f[2]
            for ax, word in (("L", "רוחב"), ("H", "גובה")):
                sheets[-1]["rows"].append((makat, f"סרגל זיגוג – {word} (זיגוג {glass} מ״מ)", "לפי השרטוט", f"{ax} (לפי שרטוט החלון)", "R"))
            continue
        if len(f) != 5: sys.exit(f"{path}:{ln}: expected 5 fields: {line}")
        makat, desc, qty, eq, shape = f
        if not re.fullmatch(r"\d{5}", makat): sys.exit(f"{path}:{ln}: bad makat {makat}")
        if shape != "-" and shape not in SHAPE: sys.exit(f"{path}:{ln}: bad shape {shape}")
        sheets[-1]["rows"].append((makat, desc, qty, eq, shape))
    return series, offset, sheets, notes, groups, meta

def main(datadir, out):
    files = sorted(pathlib.Path(datadir).glob("*.txt"))
    sources, sheet_ts, note_ts, group_ts = [], [], [], []
    for p in files:
        series, offset, sheets, notes, groups, meta = parse(p)
        if not sheets: continue
        title, file, edition = SOURCES[series]
        title = meta.get("title", title); file = meta.get("file", file); edition = meta.get("edition", edition)
        url = meta.get("url", "https://system.klil.co.il/Files/" + file if file else "")
        sources.append(f"  {{ series: {q(series)}, title: {q(title)}, file: {q(file)}, url: {q(url)}, edition: {q(edition)} }},")
        sheet_ts.append(f"  // ---- {series} ({len(sheets)} sheets)")
        for s in sheets:
            sid = f"{series}-{CH[s['chapter']]}{s['page']}"
            rows = []
            for makat, desc, qty, eq, shape in s["rows"]:
                if shape == "-":
                    rows.append(f"    row({q(makat)}, {q(desc)}, {q(qty)}, {q(eq)}, null),")
                elif shape == "R":
                    rows.append(f"    row({q(makat)}, {q(desc)}, {q(qty)}, {q(eq)}),")
                else:
                    rows.append(f"    row({q(makat)}, {q(desc)}, {q(qty)}, {q(eq)}, {SHAPE[shape]}),")
            sheet_ts.append(
                f"  sheet({q(sid)}, {q(series)}, {q(s['chapter'])}, {s['page']}, {s['pdf']}, {q(s['title'])}, [\n" + "\n".join(rows) + "\n  ]),"
            )
        for makats, text, chap, page, pdf in notes:
            note_ts.append(f"  {{ series: {q(series)}, makats: {q(makats)}, text: {q(text)}, chapter: {q(chap)}, page: {page}, pdfPage: {pdf} }},")
        for makats, note in groups:
            group_ts.append(f"  {{ series: {q(series)}, makats: {q(makats)}, note: {q(note)} }},")
    ts = f"""// GENERATED from the hand transcriptions of the Klil series catalogs (scripts/klil-cuts/*.txt) — do not edit by
// hand: fix the transcription and run `python scripts/klil-cuts/gen.py`. Same conventions as klilCutSheets.ts.
// Glazing beads (סרגלי זיגוג) are printed as "**" in the chapter ב tables (chosen by glass thickness) and are always
// drawn as rectangles there; their makats come from the glazing tables of chapter ד.

import type {{ CutRow, CutSheet, CutSource, EquivalentGroup, ProcessNote, ShapeCode }} from "./klilCutSheets";

const T: ShapeCode = "45b|45b";
const R: ShapeCode = "90|90";
const S: ShapeCode = "90|45t";
const D: ShapeCode = "45b|90";
const E: ShapeCode = "90|45b";
void S; void E;

const row = (makat: string, desc: string, qty: string, eq: string, shape: ShapeCode | null = R): CutRow => ({{ makat, desc, qty, eq, shape }});
const sheet = (id: string, series: string, chapter: string, page: number, pdfPage: number, title: string, rows: CutRow[]): CutSheet => ({{
  id,
  series,
  chapter,
  page,
  pdfPage,
  title,
  rows,
}});

export const SERIES_CUT_SOURCES: CutSource[] = [
{chr(10).join(sources)}
];

export const SERIES_CUT_SHEETS: CutSheet[] = [
{chr(10).join(sheet_ts)}
];

export const SERIES_PROCESS_NOTES: ProcessNote[] = [
{chr(10).join(note_ts)}
];

export const SERIES_EQUIVALENT_GROUPS: EquivalentGroup[] = [
{chr(10).join(group_ts)}
];
"""
    pathlib.Path(out).write_text(ts, encoding="utf-8", newline="\n")
    print("wrote", out, sum(1 for l in ts.splitlines() if l.strip().startswith("row(")), "rows")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
