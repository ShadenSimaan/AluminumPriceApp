// Builds src/production/data/klilSystem.json from the crawl of the Klil professional centre (crawl.py) and the
// Alumin-Packer catalog (klilCatalog.json), and writes the list of pictures images.py must fetch.
//
//   node scripts/klil-system/build.mjs <crawl-dir>
//
// What it decides:
//  * which app profiles / accessories are the Klil item of the same makat (the names must agree — a makat typed
//    wrong in Alumin-Packer keeps its own data and drawing and is listed as a mismatch);
//  * Klil's weight where it differs (checked against the section area: aluminium weighs ≈ 2.7 g/m per mm²);
//  * Klil's bar length;
//  * profiles of Klil window/door series the app does not have yet (new series, and missing makats of existing
//    series), and the 2600 accessories and cutting templates (templates2600.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEMPLATES_2600 } from "./templates2600.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const crawlDir = process.argv[2];
const crawl = JSON.parse(fs.readFileSync(path.join(crawlDir, "klil-system.json"), "utf8"));
const app = JSON.parse(fs.readFileSync(path.join(root, "src/production/data/klilCatalog.json"), "utf8"));

const norm = (m) => String(m ?? "").replace(/\s+/g, "").replace(/^0+/, "").toUpperCase();
const KLIL = "קליל";

// ---------------------------------------------------------------- Klil items by makat
const detail = crawl.profileDetails;
const weightOfItem = (it) => {
  const d = detail[it.makat];
  if (d?.weightGm) return d.weightGm;
  const p = (it.params ?? []).find((x) => x.startsWith("משקל"));
  const n = p && parseFloat(p.split(":")[1]);
  return n || undefined;
};
const klil = new Map(); // norm makat -> { kind, makat, name, series[], ... }
for (const it of crawl.items) {
  if (!it.makat) continue;
  const key = norm(it.makat);
  const cur = klil.get(key);
  if (cur) {
    if (!cur.series.includes(it.series)) cur.series.push(it.series);
    continue;
  }
  const d = it.kind === "profile" ? detail[it.makat] ?? {} : {};
  const link = (ext) => it.links?.find((l) => l.toLowerCase().endsWith(ext));
  klil.set(key, {
    kind: it.kind,
    makat: it.makat,
    name: it.name.replace(/\s+/g, " ").trim(),
    family: it.family,
    series: [it.series],
    compatible: d.series,
    weightGm: it.kind === "profile" ? weightOfItem(it) : undefined,
    barLengthM: d.barLengthM,
    areaMm2: d.areaMm2,
    perimeterMm: d.perimeterMm,
    ixCm4: d.ixCm4,
    iyCm4: d.iyCm4,
    wxCm3: d.wxCm3,
    wyCm3: d.wyCm3,
    pdf: link(".pdf"),
    dwg: link(".dwg"),
    picture: it.img ? `https://system.klil.co.il/${it.img}` : undefined,
    inStock: it.stock ? it.stock === "במלאי" : undefined,
  });
}

// Profiles printed in the 2600 series catalog (page ד-6) that the website does not list.
const CATALOG_ONLY_2600 = [
  ["07716", "סרגל זיגוג לשולב חיצוני 6-11 מ״מ", 446, 210],
  ["07717", "סרגל זיגוג לשולב חיצוני 24-29 מ״מ", 333, 157],
  ["07718", "סרגל זיגוג לשולב חיצוני 18-23 מ״מ", 390, 186],
  ["07719", "סרגל זיגוג לשולב חיצוני 12-17 מ״מ", 418, 198],
  ["07862", "סרגל זיגוג לשולב חיצוני 30-34 מ״מ", 304, 142],
];
for (const [makat, name, w, per] of CATALOG_ONLY_2600) {
  if (klil.has(norm(makat))) continue;
  klil.set(norm(makat), {
    kind: "profile", makat, name, family: "באוהאוס", series: ["קליל באוהאוס 2600"], weightGm: w, perimeterMm: per,
    picture: `https://system.klil.co.il/Pictures/C${makat}.jpg`, catalogOnly: true,
    pdf: "https://system.klil.co.il/Files/2600.pdf",
  });
}
// The 2600 catalog prints 07825 as 123 g/m; the website's 213 g/m is a transposition (section 25.7×3.8 mm).
const WEIGHT_FIXES = { "7825": 123 };
for (const [m, w] of Object.entries(WEIGHT_FIXES)) if (klil.has(m)) klil.get(m).weightGm = w;

/** Weight agrees with the section area (6063 aluminium: 2.7 g/m per mm²), or no area to compare. */
const physical = (k, w) => !k.areaMm2 || Math.abs(w - k.areaMm2 * 2.7) / (k.areaMm2 * 2.7) < 0.12;

// ---------------------------------------------------------------- name agreement
const KEYWORDS = [
  "מסילה", "מסילת", "מזוזה", "מזוה", "משקוף", "כנף", "שולב", "נושק", "חציץ", "סרגל", "סרגיל", "מעבר", "הלבשה", "פקק",
  "מחבר", "עמוד", "קורה", "תריס", "שתל", "מתאם", "פי", "בסיס", "מוט", "מכסה", "זוית", "זווית", "פינה", "פינת",
  "מברשת", "רשת", "קבוע", "מעצור", "תפס", "סגר", "מרחיק", "מרחיקה", "ארגז", "שלב", "פנל", "מחיצה", "מתהפך", "סף",
  "ידית", "גלגל", "גלגלים", "ציר", "צירים", "אטם", "בורג", "ברגים", "מנעול", "נעילה", "נגדי", "שבלונה", "ספייסר",
];
const SYN = { מסילת: "מסילה", מזוה: "מזוזה", סרגיל: "סרגל", זווית: "זוית", פינת: "פינה", מרחיקה: "מרחיק", גלגל: "גלגלים", צירים: "ציר", ברגים: "בורג", מעצור: "מעצור" };
const words = (s) =>
  new Set(
    String(s)
      .split(/[^א-ת]+/)
      .map((w) => w.replace(/^[לוהב](?=[א-ת]{2,})/, ""))
      .flatMap((w) => {
        const hit = KEYWORDS.find((k) => w === k || w === k + "ים" || w === k + "ות");
        return hit ? [SYN[hit] ?? hit] : [];
      }),
  );
function namesAgree(a, b) {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return true;
  return [...x].some((w) => y.has(w));
}

// ---------------------------------------------------------------- app profiles
const info = {}; // norm makat -> data shown in the app
const used = new Set();
const keep = (key) => used.add(key);
const corrections = []; // weight / bar length changes of catalog profiles
const mismatches = [];
const unlisted = [];
for (const p of app.profiles) {
  if (p.supplier !== KLIL) continue;
  const key = norm(p.makat);
  const k = klil.get(key);
  if (!k) {
    unlisted.push({ id: p.id, series: p.series, makat: p.makat, name: p.name });
    continue;
  }
  // Same weight = same profile even when Alumin-Packer describes it differently.
  const sameWeight = k.weightGm && Math.abs(k.weightGm - p.weightGm) <= 2;
  if (!sameWeight && !namesAgree(p.name, k.name)) {
    mismatches.push({ id: p.id, series: p.series, makat: p.makat, appName: p.name, klilName: k.name, appWeight: p.weightGm, klilWeight: k.weightGm });
    continue;
  }
  keep(key);
  const set = {};
  if (k.kind === "profile" && k.weightGm && Math.abs(k.weightGm - p.weightGm) > 2) {
    if (physical(k, k.weightGm)) set.weightGm = k.weightGm;
    else mismatches.push({ id: p.id, series: p.series, makat: p.makat, appName: p.name, klilName: k.name, appWeight: p.weightGm, klilWeight: k.weightGm, reason: "weight-vs-area" });
  }
  if (k.barLengthM && !p.stockLengthMm) set.stockLengthMm = Math.round(k.barLengthM * 1000);
  if (Object.keys(set).length) corrections.push({ id: p.id, makat: p.makat, from: { weightGm: p.weightGm, stockLengthMm: p.stockLengthMm }, set });
}

// ---------------------------------------------------------------- app accessories (Klil)
const accessoryImages = {}; // accessory id -> klil makat key
for (const a of app.accessories) {
  if (a.supplier !== KLIL) continue;
  const key = norm(a.makat);
  const k = klil.get(key);
  if (!k || !namesAgree(a.name, k.name)) continue;
  keep(key);
  accessoryImages[a.id] = key;
}

// ---------------------------------------------------------------- series to add
const FAMILIES = new Set(["באוהאוס", "ZeroLine", "בלגי", "בלגי פלוס", "BASIC", "SKY"]);
function seriesKey(title) {
  const t = title.replace(/\s+/g, " ");
  if (/ארגז|משקוף עיוור|^רשת/.test(t)) return null;
  const m = t.match(/(\d{4}[A-Z]*)(?:\s+(SG|MAGIC))?/);
  return m ? m[1] + (m[2] ? " " + m[2] : "") : null;
}
const appSeriesMakats = new Map();
for (const p of app.profiles) {
  if (!appSeriesMakats.has(p.series)) appSeriesMakats.set(p.series, new Set());
  appSeriesMakats.get(p.series).add(norm(p.makat));
}
const newProfiles = [];
const seen = new Set();
for (const it of crawl.items) {
  if (it.kind !== "profile" || !FAMILIES.has(it.family) || !it.makat) continue;
  const series = seriesKey(it.series);
  if (!series) continue;
  const key = norm(it.makat);
  const id = `ks-${series.replace(/\s+/g, "")}-${it.makat}`;
  if (seen.has(id) || appSeriesMakats.get(series)?.has(key)) continue;
  seen.add(id);
  const k = klil.get(key);
  keep(key);
  newProfiles.push({
    id, series, makat: it.makat, name: k.name, weightGm: k.weightGm ?? 0, supplier: KLIL,
    ...(k.barLengthM ? { stockLengthMm: Math.round(k.barLengthM * 1000) } : {}),
  });
}
for (const [makat] of CATALOG_ONLY_2600) {
  const key = norm(makat);
  const k = klil.get(key);
  keep(key);
  newProfiles.push({ id: `ks-2600-${makat}`, series: "2600", makat, name: k.name, weightGm: k.weightGm, supplier: KLIL, notes: "מקטלוג הסדרה 2600 (לא מופיע באתר)" });
}

// 2600 accessories for the price list.
const newAccessories = [];
const seenAcc = new Set();
for (const it of crawl.items) {
  if (it.kind !== "accessory" || it.series !== "קליל באוהאוס 2600" || !it.makat || seenAcc.has(it.makat)) continue;
  seenAcc.add(it.makat);
  const key = norm(it.makat);
  keep(key);
  newAccessories.push({ id: `ka-2600-${it.makat}`, series: "2600", makat: it.makat, name: klil.get(key).name, supplier: KLIL });
}

// 2600 templates.
const byMakat2600 = new Map(newProfiles.filter((p) => p.series === "2600").map((p) => [norm(p.makat), p.id]));
const templates = TEMPLATES_2600.map((t) => ({
  id: `kt-${t.key}`,
  series: "2600",
  name: t.name,
  notes: [`מקור: ${t.source}.`, t.alternative, `אביזרים לפי הקטלוג: ${t.accessories}.`].filter(Boolean).join("\n"),
  parts: t.parts.map(([makat, label, eq, qty]) => {
    const profileId = byMakat2600.get(norm(makat));
    if (!profileId) throw new Error(`2600 template ${t.key}: no profile ${makat}`);
    return { profileId, label, eq, qty };
  }),
  glass: t.glass.map(([label, eqW, eqH, qty]) => ({ label, eqW, eqH, qty, note: "" })),
}));

// ---------------------------------------------------------------- output
const pictures = {};
for (const key of [...used].sort()) {
  const k = klil.get(key);
  info[key] = Object.fromEntries(
    Object.entries({
      makat: k.makat, kind: k.kind, name: k.name, series: k.series, compatible: k.compatible, weightGm: k.weightGm,
      barLengthM: k.barLengthM, areaMm2: k.areaMm2, perimeterMm: k.perimeterMm, ixCm4: k.ixCm4, iyCm4: k.iyCm4,
      wxCm3: k.wxCm3, wyCm3: k.wyCm3, pdf: k.pdf, dwg: k.dwg, catalogOnly: k.catalogOnly, inStock: k.inStock,
    }).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)),
  );
  if (k.picture) pictures[key] = k.picture;
}
// Unlisted Klil makats of the app: Klil's server often still has the drawing under the same file name.
const fallbackPictures = Object.fromEntries(
  unlisted.map((u) => [norm(u.makat), `https://system.klil.co.il/Pictures/C${norm(u.makat).padStart(5, "0")}.jpg`]),
);

const out = {
  source: "https://system.klil.co.il (מרכז מקצועי קליל)",
  fetchedAt: crawl.fetchedAt,
  info,
  corrections,
  mismatches,
  accessoryImages,
  newProfiles,
  newAccessories,
  templates,
};
fs.writeFileSync(path.join(root, "src/production/data/klilSystem.json"), JSON.stringify(out, null, 0) + "\n");
fs.writeFileSync(path.join(crawlDir, "pictures.json"), JSON.stringify({ pictures, fallbackPictures }, null, 1));
fs.writeFileSync(path.join(crawlDir, "report.json"), JSON.stringify({ mismatches, unlisted, corrections }, null, 1));
const bySeries = {};
for (const p of newProfiles) bySeries[p.series] = (bySeries[p.series] ?? 0) + 1;
console.log({
  info: Object.keys(info).length, corrections: corrections.length, weightChanges: corrections.filter((c) => c.set.weightGm).length,
  barLengths: corrections.filter((c) => c.set.stockLengthMm).length, mismatches: mismatches.length, unlisted: unlisted.length,
  accessoryImages: Object.keys(accessoryImages).length, newProfiles: newProfiles.length, newAccessories: newAccessories.length,
  templates: templates.length, pictures: Object.keys(pictures).length, fallback: Object.keys(fallbackPictures).length,
});
console.log("new profiles by series", JSON.stringify(bySeries));
