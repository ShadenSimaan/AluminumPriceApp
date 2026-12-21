"""Looks up the makats of the Klil accessories price list on the Klil professional centre (system.klil.co.il):
official name and picture file of every makat (the price-list code without its 2-digit colour suffix).
Usage:  python -P klil_lookup.py <klil-price-list.xlsx>   → writes klil-lookup.json next to this file.
"""
import json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "klil-lookup.json")
URL = "https://system.klil.co.il/GenericHendler/GetProductsAjaxSelect2Search.ashx?search="


def search(q):
    for i in range(4):
        try:
            req = urllib.request.Request(URL + urllib.parse.quote(q), headers={"User-Agent": "Mozilla/5.0 (catalog sync)"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read().decode("utf-8", "replace") or "[]")
        except Exception:
            time.sleep(2 * (i + 1))
    return None


def main():
    ws = openpyxl.load_workbook(sys.argv[1], data_only=True).worksheets[0]
    bases = sorted({str(r[0]).strip()[:-2] for r in list(ws.iter_rows(values_only=True))[3:] if r and r[0] and len(str(r[0]).strip()) > 4})
    have = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    todo = [b for b in bases if b not in have and len(b.lstrip("0")) >= 3]

    def run(b):
        res = search(b.lstrip("0"))
        if res is None:
            return b, None
        hit = next((x for x in res if str(x.get("makat", "")).lstrip("0").upper() == b.lstrip("0").upper()), None)
        return b, ({"name": hit.get("name"), "img": hit.get("img")} if hit else {})

    with ThreadPoolExecutor(6) as ex:
        for i, (b, v) in enumerate(ex.map(run, todo)):
            if v is not None:
                have[b] = v
            if i % 200 == 0:
                print("lookup", i, "/", len(todo), flush=True)
    json.dump(dict(sorted(have.items())), open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("found", sum(1 for v in have.values() if v), "of", len(have))


if __name__ == "__main__":
    main()
