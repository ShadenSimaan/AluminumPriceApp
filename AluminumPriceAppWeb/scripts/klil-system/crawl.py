"""Crawls the public Klil professional-centre catalog (system.klil.co.il) into JSON.

For every series of the profiles catalog (ItemType=1) and the accessories catalog (ItemType=2) it reads the item
list (makat, name, weight, picture, PDF / DWG links) and, for profiles, the detail popup (bar length, section
properties, compatible series). Usage:  python -I crawl.py <out-dir>
Writes <out-dir>/klil-system.json. Pictures are fetched separately by images.py.
"""
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

BASE = "https://system.klil.co.il/"
UA = {"User-Agent": "Mozilla/5.0 (catalog sync)", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"}

# Series of the download centre (מרכז הורדות): family -> {series title: VI_ID}.
SERIES = {
    "באוהאוס": {"קליל באוהאוס 5600": 66586, "קליל באוהאוס 7600": 66587, "קליל באוהאוס 2600": 66609, "קליל באוהאוס 1600": 102117,
               "רשת באוהאוס": 102522, "קליל באוהאוס תרמי 7800": 105788, "קליל באוהאוס תרמי 5800": 105789},
    "ZeroLine": {"KLIL 5400 ZeroLine": 62583, "KLIL 7400L ZeroLine": 66671, "משקוף עיוור Zero Line": 104356},
    "כללי": {"מעקים": 62575, "קליל 1300": 102118, "חלון עם מעקה זכוכית": 102208, "זוויות גומי": 102334, "תריס רפפה": 102335,
             "מסתורי כביסה": 102336, "הלבשות מעוגלות": 102338, "מסילות תריס גלילה": 102339, "תריס גלילה כללי": 102340,
             "הלבשות שונות": 102341, "פנלים לחלונות כיס": 102342, "הלבשות סמויות": 102343, "הצללה (רפפה קבועה)": 102344,
             "מונובלוק 10": 102345, "שלבי גלילה": 102346, "הלבשות משופעות": 102347, "הלבשות טריקה": 102348, "מונובלוק 30": 102349,
             "מסילות לתריס מונובלוק 30": 102350, "מונובלוק 40": 102351, "פנלים לריצוף": 102352, "רשתות": 102388, "קלילרף": 102521},
    "בלגי פלוס": {"קליל בלגי פלוס 7100 - הזזה": 62565, "קליל בלגי פלוס 4100 - ציר": 66672},
    "בלגי": {"קליל 1700 בלגי": 102100},
    "BASIC": {"KLIL 5500 BASIC": 62532, "KLIL 7500 BASIC": 62542, "KLIL 2200 BASIC": 62550, "KLIL 9200 BASIC": 62562,
              "KLIL 4750WW WINDOW WALL BASIC": 62579, "KLIL 7000 MAGIC BASIC": 62580, "KLIL 4900 BASIC": 66562, "KLIL 4750 BASIC": 66564,
              "KLIL 9000 BASIC": 66580, "KLIL 2000 BASIC": 66592, "KLIL 4400 BASIC": 66616, "KLIL 4500 BASIC": 66617,
              "KLIL 7000 BASIC": 66618, "KLIL 5500D BASIC": 66639, "KLIL 9400 BASIC": 66641, "ארגז תריס חיצוני 21": 104460,
              "ארגז תריס חיצוני 26": 104461},
    "SKY": {"KLIL 4900 SG SKY": 62534, "KLIL 8300 SKY": 66624},
}


def post(path: str, data: dict, tries: int = 4) -> str:
    body = urllib.parse.urlencode(data).encode()
    for i in range(tries):
        try:
            req = urllib.request.Request(BASE + path, data=body, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))
    return ""


class Items(HTMLParser):
    """Collects the item cards (div.simplegallery) of GetAllProdsBySeries."""

    def __init__(self):
        super().__init__()
        self.items, self.cur, self.capture, self.depth = [], None, None, 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class") or ""
        if tag == "div" and "simplegallery" in cls:
            self.cur = {"params": [], "links": []}
            self.items.append(self.cur)
        if self.cur is None:
            return
        if tag == "a" and "gopopup" in cls and "addtocart" not in cls:
            self.cur.update(viid=a.get("data-viid"), makat=a.get("data-makat"))
            self.capture, self.cur["name"] = "name", ""
        elif tag == "img" and "img" not in self.cur:
            self.cur["img"] = a.get("src")
        elif tag == "a" and a.get("href", "").startswith("http") and "/Files/" in a.get("href", ""):
            self.cur["links"].append(a["href"])
        elif tag == "span" and self.capture is None and self.cur.get("_inparams"):
            self.capture, self._buf = "param", ""
        elif tag == "div" and cls == "parameters":
            self.cur["_inparams"] = True
        elif tag == "div" and cls == "blue":
            self.capture, self._buf = "stock", ""

    def handle_endtag(self, tag):
        if self.capture == "name" and tag == "a":
            self.capture = None
        elif self.capture == "param" and tag == "span":
            self.cur["params"].append(self._buf.strip())
            self.capture = None
        elif self.capture == "stock" and tag == "div":
            self.cur["stock"] = self._buf.strip()
            self.capture = None
            self.cur["_inparams"] = False

    def handle_data(self, data):
        if self.cur is None:
            return
        if self.capture == "name":
            self.cur["name"] += data
        elif self.capture in ("param", "stock"):
            self._buf += data


def parse_list(text: str) -> list:
    p = Items()
    p.feed(text)
    out = []
    for it in p.items:
        it.pop("_inparams", None)
        it["name"] = html.unescape(it.get("name", "")).strip()
        out.append(it)
    return out


NUM = re.compile(r"(-?\d+(?:\.\d+)?)")
FIELDS = {"משקל": "weightGm", "שטח חתך": "areaMm2", "היקף כללי": "perimeterMm", "היקף חיצוני": "outerPerimeterMm",
          "מומנט אינרציה (ציר X)": "ixCm4", "מומנט אינרציה (ציר Y)": "iyCm4", "מומנט התנגדות (ציר X)": "wxCm3",
          "מומנט התנגדות (ציר Y)": "wyCm3", "אורך מוט": "barLengthM"}


def parse_popup(text: str) -> dict:
    out: dict = {}
    m = re.search(r"<h3>\s*תואם לסדרות:\s*</h3>\s*<ul>(.*?)</ul>", text, re.S)
    if m:
        out["series"] = [html.unescape(re.sub(r"\s+", " ", s)).strip() for s in re.findall(r"<li>(.*?)</li>", m.group(1), re.S)]
    for label, value in re.findall(r"<span>([^<:]+):\s*([^<]*)</span>", text):
        label = html.unescape(label).strip()
        for k, key in FIELDS.items():
            if label.startswith(k):
                n = NUM.search(value)
                if n:
                    out[key] = float(n.group(1))
    return out


def main():
    out_dir = sys.argv[1]
    items = []
    jobs = [(t, fam, s, vi) for t in (1, 2) for fam, ss in SERIES.items() for s, vi in ss.items()]

    def fetch_series(job):
        t, fam, s, vi = job
        rows = parse_list(post("GenericHendler/GetAllProdsBySeries.ashx", {"VI_ID": vi, "ItemType": t}))
        return [dict(r, kind="profile" if t == 1 else "accessory", family=fam, series=s, seriesViid=vi) for r in rows]

    with ThreadPoolExecutor(6) as ex:
        for rows in ex.map(fetch_series, jobs):
            items.extend(rows)
    print("items", len(items), "profiles", sum(i["kind"] == "profile" for i in items))

    # Detail popup once per profile makat.
    seen = {}
    for it in items:
        if it["kind"] == "profile" and it.get("makat") and it["makat"] not in seen:
            seen[it["makat"]] = it

    def fetch_popup(it):
        try:
            return it["makat"], parse_popup(post("GenericHendler/OpenCurrentPopup.ashx",
                                                 {"VI_ID": it["viid"], "PI_Title": it["name"], "PI_Makat": it["makat"]}))
        except Exception as e:  # keep going; the list data is still there
            return it["makat"], {"error": str(e)}

    details = {}
    with ThreadPoolExecutor(6) as ex:
        for i, (makat, d) in enumerate(ex.map(fetch_popup, seen.values())):
            details[makat] = d
            if i % 200 == 0:
                print("popups", i, "/", len(seen))
    with open(f"{out_dir}/klil-system.json", "w", encoding="utf-8") as f:
        json.dump({"source": BASE, "fetchedAt": time.strftime("%Y-%m-%d"), "items": items, "profileDetails": details}, f,
                  ensure_ascii=False, indent=1)
    print("done", len(items), "items,", len(details), "profile details")


if __name__ == "__main__":
    main()
