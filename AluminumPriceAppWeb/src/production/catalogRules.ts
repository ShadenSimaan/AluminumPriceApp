// Accessory rules of the series the Graziani catalog does not cover, read from the manufacturers' own catalogues:
//   Klil 5600, 4400 (hinged) · 1600, 7500, 7600 (sliding) · 2600 (lift & slide) — chapter ב, the accessory table
//   printed beside every cutting list, and chapter ד / the hardware pages for the size limits of the mechanisms;
//   Alumil M9660, S350 — "Accessory cuttings" tables.
// The items and prices are those of the suppliers' price lists (priceLists.ts); a part the lists do not carry has no
// accessory id and stays flagged for a price. Quantities start unverified, like the Graziani rules.
import seed from "./data/klilCatalog.json";
import { KLIL_SYSTEM } from "./klilSystem";
import { LIST_PRICES, PRICE_LIST_ACCESSORIES } from "./priceLists";
import type { AccessoryDef, HardwareRule, HardwareWhen, OpeningKind } from "./types";

type Opt = { when?: HardwareWhen; glassMm?: [number, number]; whole?: boolean; note?: string; name?: string; tag?: string };
type Row = [makat: string, basis: HardwareRule["basis"], qty: number, opt?: Opt | string];

const bare = (m: string) => m.replace(/\s+/g, "").replace(/^0+/, "");
const byMakat = new Map<string, AccessoryDef[]>();
for (const a of [...PRICE_LIST_ACCESSORIES, ...KLIL_SYSTEM.newAccessories, ...(seed as { accessories: AccessoryDef[] }).accessories]) {
  const k = bare(a.makat);
  byMakat.set(k, [...(byMakat.get(k) ?? []), a]);
}

/** Price-list item of a makat: the series' own entry first, then the general one, then any priced one. */
export function listedAccessory(series: string, makat: string): AccessoryDef | undefined {
  const all = byMakat.get(bare(makat)) ?? [];
  const listed = all.filter((a) => a.id.startsWith("pl-"));
  return (
    listed.find((a) => a.series === series) ??
    listed.find((a) => a.series === "*") ??
    listed[0] ??
    all.find((a) => a.series === series) ??
    all.find((a) => LIST_PRICES[a.id] != null) ??
    all[0]
  );
}

function build(prefix: string, supplier: string, series: string, openings: OpeningKind[], source: string, rows: Row[]): HardwareRule[] {
  return openings.flatMap((opening) =>
    rows.map(([makat, basis, qty, o]) => {
      const opt: Opt = typeof o === "string" ? { note: o } : (o ?? {});
      const item = listedAccessory(series, makat);
      return {
        id: `${prefix}${series}-${opening}-${makat}${opt.tag ? `-${opt.tag}` : ""}`,
        series,
        opening,
        ...(item ? { accessoryId: item.id } : {}),
        makat,
        name: opt.name ?? item?.name ?? makat,
        supplier: item?.supplier || supplier,
        basis,
        qty,
        verified: false,
        note: [opt.note, source].filter(Boolean).join(" · "),
        ...(opt.when ? { when: opt.when } : {}),
        ...(opt.glassMm ? { glassMm: opt.glassMm } : {}),
        ...(opt.whole ? { whole: true } : {}),
      };
    })
  );
}
const klil = (series: string, openings: OpeningKind[], source: string, rows: Row[]) => build("k", "קליל", series, openings, `קטלוג קליל ${series}, ${source}`, rows);
const alumil = (series: string, openings: OpeningKind[], source: string, rows: Row[]) => build("al", "אלומיל", series, openings, `קטלוג Alumil ${series}, ${source}`, rows);

const MAX = 99999;
const every = (mm: number) => Math.round((1000 / mm) * 100) / 100;
/** Glazing gaskets by total glass thickness: [from mm, makats of the two sides]. Each entry holds up to the next one. */
function glazing(table: [number, string, string][], lastTo: number): Row[] {
  return table.flatMap(([from, inner, outer], i) => {
    const glassMm: [number, number] = [from, i + 1 < table.length ? Math.round((table[i + 1][0] - 0.01) * 100) / 100 : lastTo];
    const row = (makat: string, qty: number, side: string): Row => [makat, "glass_perimeter_m", qty, { glassMm, tag: String(from), note: `אטם זיגוג ${side} לזכוכית ${from} מ״מ` }];
    return inner === outer ? [row(inner, 2, "פנים וחוץ")] : [row(inner, 1, "צד א"), row(outer, 1, "צד ב")];
  });
}

// ------------------------------------------------------------------ Klil 5600 (Bauhaus, hinged)
const GLAZING_5600 = glazing(
  [
    [3, "2318", "2333"], [5.5, "2318", "2319"], [7.5, "2310", "2331"], [9.5, "2287", "2333"], [11.5, "2318", "2333"], [13.5, "2318", "2319"],
    [15.5, "2310", "2331"], [17.5, "2287", "2333"], [19.5, "2318", "2333"], [21.5, "2318", "2319"], [23.5, "2310", "2331"],
  ],
  26
);
const CLAMPS_5600: Row = ["5339", "frame_perimeter_m", every(300), { whole: true, note: "מהדק כל 300 מ״מ (לחלופין 5439)" }];
const FRAME_5600: Row[] = [
  ["5344", "item", 4, "פינת חיבור לכל פינת משקוף"],
  ["5331", "item", 4, "פינת יציקה לאטם המרכזי"],
  ["5365", "item", 4],
  CLAMPS_5600,
  ["5346", "sash", 4, "פינת חיבור לכל פינת כנף"],
  ["5512", "item", 4],
  ["2370", "frame_perimeter_m", 1, "אטם מרכזי"],
  ["2210", "sash_perimeter_m", 1, "אטם פנימי"],
  ["2206", "sash_perimeter_m", 1, "אטם חיצוני"],
];
const SECOND_LEAF_5600: Row[] = [
  ["5304", "extra_leaf", 2, "בריח לכנף השנייה"],
  ["5312", "extra_leaf", 1],
  ["2031", "extra_leaf", 1],
  ["5332", "extra_leaf", 1],
  ["5333", "extra_leaf", 1],
  ["1709", "extra_leaf", 1],
  ["1710", "extra_leaf", 1],
  ["5512", "extra_leaf", 2, { tag: "leaf" }],
];
const R5600: HardwareRule[] = [
  ...klil("5600", ["tilt_turn"], "פרק ב עמ׳ 2, 5", [
    ["4303", "item", 1, "ידית — ברירת מחדל דגם דרור, לבחירה (גם 2020)"],
    ["5301", "item", 1],
    ["5327", "item", 1, "סט צירים לכנף דריי-קיפ"],
    ["5329", "extra_leaf", 1, "סט צירים לכנף השנייה"],
    ["5322", "item", 1],
    ["2023", "item", 1, { when: { sashW: [0, 554] }, note: "מספריים לרוחב כנף 375–554 מ״מ" }],
    ["2024", "item", 1, { when: { sashW: [555, MAX] }, note: "מספריים לרוחב כנף מ-555 מ״מ" }],
    ["2025", "item", 1, { when: { sashW: [1200, MAX] }, note: "מספריים נוספות לרוחב כנף מ-1200 מ״מ" }],
    ["5326", "item", 1, { when: { sashW: [1200, MAX] }, tag: "w", note: "פינת נעילה נוספת לרוחב כנף מ-1200 מ״מ" }],
    ["5326", "item", 1, { when: { sashH: [1201, MAX] }, tag: "h", note: "פינת נעילה נוספת לגובה כנף מעל 1200 מ״מ" }],
    ...FRAME_5600,
    ...SECOND_LEAF_5600,
    ...GLAZING_5600,
  ]),
  ...klil("5600", ["casement"], "פרק ב עמ׳ 6, 10, 14", [
    ["4303", "item", 1, "ידית — ברירת מחדל דגם דרור, לבחירה"],
    ["5302", "item", 1],
    ["5315", "sash", 2, "שני צירים לכנף"],
    ["5321", "sash_height_m", every(500), { whole: true, note: "נקודת נעילה כל 500 מ״מ" }],
    ["5312", "item", 2],
    ["1207", "item", 1],
    ["1208", "item", 1],
    ["5313", "item", 1, { when: { sashW: [1201, MAX] }, note: "לרוחב כנף מעל 1200 מ״מ" }],
    ...FRAME_5600,
    ...SECOND_LEAF_5600.filter((r) => r[0] !== "5312"),
    ...GLAZING_5600,
  ]),
  ...klil("5600", ["top_hung"], "פרק ב עמ׳ 9", [
    ["1106", "item", 1, "שנפר מתכוונן"],
    ["5355", "item", 1, { when: { sashH: [0, 350] }, note: "מספריים לגובה כנף עד 350 מ״מ, עד 12 ק״ג" }],
    ["5356", "item", 1, { when: { sashH: [351, 400] }, note: "גובה כנף עד 400 מ״מ, עד 16 ק״ג" }],
    ["5357", "item", 1, { when: { sashH: [401, 550] }, note: "גובה כנף עד 550 מ״מ, עד 20 ק״ג" }],
    ["5358", "item", 1, { when: { sashH: [551, 750] }, note: "גובה כנף עד 750 מ״מ, עד 21 ק״ג" }],
    ["5359", "item", 1, { when: { sashH: [751, 850] }, note: "גובה כנף עד 850 מ״מ, עד 24 ק״ג" }],
    ["5360", "item", 1, { when: { sashH: [851, MAX] }, note: "גובה כנף עד 1200 מ״מ, עד 35 ק״ג" }],
    ...FRAME_5600,
    ...GLAZING_5600,
  ]),
  ...klil("5600", ["door"], "פרק ב עמ׳ 18, 22, 26", [
    ["4309", "item", 1, "סט ידית — ברירת מחדל דגם דרור, לבחירה"],
    ["5519", "item", 1, { when: { divided: true }, note: "צילינדר" }],
    ["5519", "item", 1, { when: { divided: false, leaves: [2, MAX] }, tag: "2", note: "צילינדר" }],
    ["5372", "item", 1, { when: { leaves: [1, 1], divided: true }, note: "מנעול לדלת כנף אחת עם חלוקה" }],
    ["5319", "item", 1, { when: { leaves: [1, 1], divided: false }, note: "דלת כנף אחת ללא חלוקה, עמ׳ 22" }],
    ["5378", "item", 1, { when: { leaves: [1, 1], divided: false }, note: "דלת כנף אחת ללא חלוקה, עמ׳ 22" }],
    ["5338", "item", 1, { when: { leaves: [2, MAX] }, note: "מנעול לדלת שתי כנפיים" }],
    ["5316", "sash", 3, "3 צירים לכנף עד רוחב 1200 מ״מ ו-80 ק״ג"],
    ["5316", "sash", 1, { when: { sashH: [2251, MAX] }, tag: "high", note: "ציר רביעי לגובה מעל 2250 מ״מ" }],
    ["5344", "item", 2],
    ["5343", "sash", 2],
    ["5370", "sash", 2, { when: { divided: true } }],
    ["5321", "item", 2],
    ["5330", "sash", 2],
    ["5336", "sash", 8, { when: { divided: true } }],
    ["5336", "sash", 2, { when: { divided: false }, tag: "plain" }],
    CLAMPS_5600,
    ["5303", "extra_leaf", 1],
    ["5304", "extra_leaf", 1],
    ["5312", "extra_leaf", 1],
    ["1744", "extra_leaf", 1],
    ["5335", "extra_leaf", 1],
    ["2372", "frame_perimeter_m", 1, "אטם אגף/משקוף"],
    ["2206", "sash_perimeter_m", 1],
    ["2231", "frame_width_m", 1, "אטם סף"],
    ...GLAZING_5600,
  ]),
];

// ------------------------------------------------------------------ Klil 4400 (Basic, hinged)
const GLAZING_4400 = glazing(
  [
    [3, "2236", "2208"], [5.5, "2202", "2208"], [7.5, "2236", "2208"], [9.5, "2202", "2208"], [11.5, "2204", "2209"], [13.5, "2236", "2208"],
    [15.5, "2202", "2208"], [17.5, "2236", "2209"], [19.5, "2203", "2208"], [21.5, "2204", "2209"], [23.5, "2236", "2208"], [25.5, "2243", "2209"],
    [27.5, "2236", "2209"], [29.5, "2203", "2208"], [33, "2202", "2208"],
  ],
  34
);
const SASH_4400: Row[] = [
  ["1561", "sash", 4, "פינת מתיחה לכל פינת כנף"],
  ["8022", "item", 4],
  ["1727", "item", 4],
  ["1735", "item", 2, "פקק ניקוז"],
  ["2266", "sash_perimeter_m", 1, "אטם אגף משקוף"],
];
const R4400: HardwareRule[] = [
  ...klil("4400", ["casement"], "פרק ב עמ׳ 2, 5", [
    ["1032", "item", 1, "ידית — ברירת מחדל, לבחירה"],
    ["1427", "sash", 1, "סט צירים לכנף"],
    ["2011", "item", 2, { when: { leaves: [1, 1] }, note: "2–3 נקודות נעילה" }],
    ["1751", "sash", 4],
    ...SASH_4400,
    ["1203", "extra_leaf", 1],
    ["1205", "extra_leaf", 1],
    ["1727", "extra_leaf", 2, { tag: "leaf" }],
    ["1212", "extra_leaf", 4],
    ["1207", "extra_leaf", 1],
    ["1208", "extra_leaf", 1],
    ["1744", "extra_leaf", 1],
    ["1745", "extra_leaf", 1],
    ["1728", "extra_leaf", 1],
    ["1729", "extra_leaf", 1],
    ...GLAZING_4400,
  ]),
  ...klil("4400", ["tilt_turn"], "פרק ב עמ׳ 6", [
    ["2020", "item", 1, "ידית — ברירת מחדל, לבחירה"],
    ["2027", "item", 1, "סט צירים"],
    ["2022", "item", 1, "מנגנון דריי-קיפ"],
    ["2023", "item", 1, { when: { sashW: [0, 554] }, note: "רוחב כנף 375–554 מ״מ" }],
    ["2024", "item", 1, { when: { sashW: [555, MAX] }, note: "רוחב כנף מ-555 מ״מ" }],
    ["2025", "item", 1, { when: { sashW: [1200, MAX] }, note: "רוחב כנף מ-1200 מ״מ" }],
    ["2026", "item", 1, { when: { sashW: [1200, MAX] }, tag: "w", note: "רוחב כנף מ-1200 מ״מ" }],
    ["2026", "item", 1, { when: { sashH: [1201, MAX] }, tag: "h", note: "גובה כנף מעל 1200 מ״מ" }],
    ["1751", "sash", 6],
    ...SASH_4400,
    ...GLAZING_4400,
  ]),
  ...klil("4400", ["top_hung"], "פרק ב עמ׳ 10", [
    ["1106", "item", 1],
    ["1320", "item", 1, { when: { sashH: [0, 350] }, note: "גובה כנף עד 350 מ״מ" }],
    ["1321", "item", 1, { when: { sashH: [351, 400] }, note: "גובה כנף עד 400 מ״מ" }],
    ["1322", "item", 1, { when: { sashH: [401, 550] }, note: "גובה כנף עד 550 מ״מ" }],
    ["1323", "item", 1, { when: { sashH: [551, 750] }, note: "גובה כנף עד 750 מ״מ" }],
    ["1324", "item", 1, { when: { sashH: [751, 850] }, note: "גובה כנף עד 850 מ״מ" }],
    ["1325", "item", 1, { when: { sashH: [851, MAX] }, note: "גובה כנף עד 1200 מ״מ" }],
    ["1751", "sash", 8],
    ...SASH_4400,
    ...GLAZING_4400,
  ]),
  ...klil("4400", ["door"], "פרק ב עמ׳ 29, 33, 37", [
    ["1055", "item", 1, "ידית — ברירת מחדל, לבחירה"],
    ["1930", "item", 1, "מנעול"],
    ["1944", "item", 1, "נגדי למנעול"],
    ["1943", "item", 1, "צילינדר"],
    ["1414", "sash", 3, "3 צירים לכנף"],
    ["1751", "sash", 4],
    ["1708", "sash", 2],
    ["1531", "sash", 2],
    ["1507", "sash", 4],
    ["1705", "sash", 4],
    ["8022", "item", 2],
    ["1249", "extra_leaf", 1, "בריח תחתון עם נגדי"],
    ["1205", "extra_leaf", 1],
    ["1212", "extra_leaf", 1],
    ["1743", "extra_leaf", 1],
    ["2230", "sash_perimeter_m", 1, "אטם אגף משקוף"],
    ["2231", "frame_width_m", 1, "אטם סף"],
    ...GLAZING_4400,
  ]),
];

// ------------------------------------------------------------------ Klil 1600 (Bauhaus, sliding)
const R1600 = klil("1600", ["sliding", "door"], "פרק ב עמ׳ 2–8", [
  ["18004", "item", 1, "סט אביזרים ל-2 כנפיים"],
  ["18019", "item", 1, { when: { leaves: [3, MAX] }, note: "סט אביזרים לכנף שלישית" }],
  ["1002", "item", 2, "ידית"],
  ["18002", "item", 2],
  ["18003", "item", 2],
  ["2420", "item", 2],
  ["1612", "item", 1, { when: { screen: true }, note: "סט לרשת" }],
  ["26006", "item", 1],
  ["17012", "sash_height_m", every(200), { whole: true, note: "תפסן למכסה הנתיב במזוזה — כל 200 מ״מ" }],
  ["2699", "frame_width_m", every(350), { whole: true, note: "פקק ניקוז כל 350 מ״מ" }],
  ["2619", "item", 2],
  ["1712", "frame_perimeter_m", every(300), { whole: true, note: "תפס הלבשה כל 300 מ״מ — כשיש הלבשה" }],
  ["1528", "item", 4, "פינות הלבשה — כשיש הלבשה"],
  ["2505", "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
  ["2156", "sash_height_m", 1, "אטם סגירה"],
  ...glazing([[5, "2332", "2332"], [7.5, "2319", "2319"], [9.5, "2331", "2331"], [11.5, "2332", "2332"], [13.5, "2319", "2319"], [15.5, "2331", "2331"], [17.5, "2311", "2311"]], 19),
]);

// ------------------------------------------------------------------ Klil 7600 (Bauhaus, sliding)
const GLAZING_7600 = glazing(
  [
    [5, "2333", "2333"], [7.5, "2332", "2332"], [9.5, "2319", "2319"], [11.5, "2331", "2331"], [13.5, "2333", "2333"], [15.5, "2332", "2332"], [17.5, "2319", "2319"],
    [19.5, "2331", "2331"], [21.5, "2332", "2332"], [23.5, "2319", "2319"], [25.5, "2331", "2331"], [27.5, "2311", "2311"],
  ],
  29
);
const R7600: HardwareRule[] = [
  ...klil("7600", ["sliding"], "פרק ב עמ׳ 2", [
    ["5577", "item", 2, "ידית — ברירת מחדל, לבחירה"],
    ["7678", "item", 2, "סט פין ריבועי לידית"],
    ["7670", "item", 2, "סט כנף צד — מנגנון 2 נקודות"],
    ["18025", "item", 1, "סט אטמי פרצים ומובילים"],
    ["18025", "item", 1, { when: { leaves: [3, MAX] }, tag: "3", note: "סט נוסף לשלוש כנפיים ומעלה" }],
    ["7313", "item", 1, "בולם כנף"],
    ["1613", "item", 1, { when: { screen: true }, note: "סט לרשת" }],
    ["1885", "item", 2],
    ["18081", "item", 2],
    ["2417", "item", 2],
    ["2619", "frame_width_m", every(800), { whole: true, note: "כל 800 מ״מ (לפחות 2)" }],
    ["1707", "frame_width_m", every(350), { whole: true, note: "פקק ניקוז כל 350 מ״מ" }],
    ["1712", "frame_perimeter_m", every(300), { whole: true, note: "תפס הלבשה כל 300 מ״מ" }],
    ["2505", "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
    ...GLAZING_7600,
  ]),
  ...klil("7600", ["door"], "פרק ב עמ׳ 6, 10", [
    ["5577", "item", 2, "ידית — ברירת מחדל, לבחירה"],
    ["7678", "item", 2, "סט פין ריבועי לידית"],
    ["1081", "item", 2, "ידית דמה"],
    ["7672", "item", 2, "סט כנף צד — מנגנון 3 נקודות"],
    ["18025", "item", 1],
    ["18025", "item", 1, { when: { leaves: [3, MAX] }, tag: "3" }],
    ["7313", "item", 1, "בולם כנף"],
    ["7313", "item", 1, { when: { leaves: [3, MAX] }, tag: "3" }],
    ["1885", "item", 4, { when: { leaves: [1, 2] } }],
    ["1892", "item", 4, { when: { leaves: [3, MAX] }, note: "3 נתיבים" }],
    ["2690", "item", 1],
    ["2679", "item", 1, { when: { screen: true }, note: "סט לרשת" }],
    ["1735", "item", 2, "פקק ניקוז — לפחות 2"],
    ["1712", "frame_perimeter_m", every(300), { whole: true, note: "תפס הלבשה כל 300 מ״מ" }],
    ["2505", "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
    ...GLAZING_7600,
  ]),
];

// ------------------------------------------------------------------ Klil 7500 (Basic, sliding)
const GLAZING_7500 = glazing(
  [[5, "2331", "2310"], [7.5, "2319", "2318"], [9.5, "2331", "2310"], [10.5, "2311", "2310"], [13, "2332", "2318"], [15.5, "2319", "2310"], [17.5, "2311", "2310"], [19.5, "2319", "2310"], [21.5, "2311", "2310"]],
  23
);
const COMMON_7500: Row[] = [
  ["1829", "sash", 1],
  ["1522", "sash", 8, "זווית פינה לכנף"],
  ["7305", "sash", 4, "פינה לכנף"],
  ["1704", "frame_perimeter_m", every(500), { whole: true, note: "מרחקייה כל 500 מ״מ" }],
  ["1712", "frame_perimeter_m", every(300), { whole: true, note: "תפס הלבשה כל 300 מ״מ" }],
  ["2511", "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
];
const R7500: HardwareRule[] = [
  ...klil("7500", ["sliding"], "פרק ב עמ׳ 2, 18", [
    ["7339", "item", 2, { when: { sashH: [0, 1599] }, name: "מנגנון נעילה 2 נקודות (600 מ״מ)", note: "לא במחירון — להשלים מחיר" }],
    ["7338", "item", 2, { when: { sashH: [1600, MAX] }, note: "מנגנון 3 נקודות (1500 מ״מ)" }],
    ["7313", "item", 1, "בולם כנף"],
    ["1838", "item", 2, { when: { leaves: [1, 2], screen: false } }],
    ["1833", "item", 2, { when: { leaves: [3, MAX] } }],
    ["1830", "extra_leaf", 1, "סט אטמי פרצים ומובילים"],
    ["1629", "sash", 0.5, "סט גלגלים ל-2 כנפיים"],
    ["1636", "item", 0.5, { when: { screen: true }, note: "חצי סט גלגלים לכנף הרשת" }],
    ["1833", "item", 2, { when: { screen: true, leaves: [1, 2] }, tag: "screen", note: "3 נתיבים — עם כנף רשת" }],
    ["2619", "item", 2, "2–3 דלתיות ניקוז"],
    ["2477", "item", 2],
    ["2452", "item", 2, { when: { leaves: [3, MAX] }, name: "קוביה מוקצפת למסילה 3 נתיבים" }],
    ...COMMON_7500,
    ...GLAZING_7500,
  ]),
  ...klil("7500", ["door"], "פרק ב עמ׳ 10", [
    ["7338", "item", 2, "מנגנון נעילה 3 נקודות"],
    ["1081", "item", 2, "ידית דמה"],
    ["7313", "item", 1, "בולם כנף"],
    ["1838", "item", 4],
    ["1830", "extra_leaf", 1, "סט אטמי פרצים ומובילים"],
    ["1635", "sash", 0.5, "סט גלגלים כפולים ל-2 כנפיים"],
    ["1735", "item", 2, "2–3 פקקי ניקוז"],
    ...COMMON_7500.filter((r) => r[0] !== "1829"),
    ...GLAZING_7500,
  ]),
];

// ------------------------------------------------------------------ Klil 2600 (Bauhaus, lift & slide)
const R2600 = klil("2600", ["door", "sliding"], "פרק ב עמ׳ 2, 5, 6", [
  ["66002", "item", 2, "סט מנגנון הרם-והזז לכנף צד"],
  ["66003", "extra_leaf", 1, "סט שולב בסיסי"],
  ["66004", "extra_leaf", 1, "כנף ימנית פנימית; לשמאלית 66005"],
  ["66001", "item", 4],
  ["66014", "item", 2, "סט מוביל כנף צד — אפשר 66012/66013 (סגירה רכה) בתוספת מחיר"],
  ["6627", "sash", 1, "מוט חיבור לגלגלים, 2.7 מ׳"],
  ["26014", "item", 2],
  ["66022", "item", 2],
  ["7313", "item", 2, "בולם כנף"],
  ["26010", "sash", 2],
  ["18027", "item", 2, { when: { leaves: [1, 2] } }],
  ["18029", "item", 2, { when: { leaves: [1, 2] } }],
  ["2402", "item", 2, { when: { leaves: [1, 2] } }],
  ["18028", "item", 2, { when: { leaves: [3, MAX] }, note: "3 נתיבים" }],
  ["18030", "item", 2, { when: { leaves: [3, MAX] }, note: "3 נתיבים" }],
  ["2403", "item", 2, { when: { leaves: [3, MAX] }, note: "3 נתיבים" }],
  ["26019", "item", 4, { when: { leaves: [3, MAX] }, note: "כנף אמצעית" }],
  ["2619", "item", 3, "לפחות 3 דלתיות ניקוז"],
  ["2506", "sash_perimeter_m", 1, "מברשת כנף מזוזה"],
  ["2383", "sash_perimeter_m", 1, "אטם עליון לכנף"],
  ["2382", "sash_height_m", 1, "אטם לשולב"],
  ["2287", "glass_perimeter_m", 1, "אטם זיגוג חוץ"],
  ["2333", "glass_perimeter_m", 1, { glassMm: [20, 30], note: "אטם זיגוג פנים לזכוכית 24 מ״מ" }],
  ["2319", "glass_perimeter_m", 1, { glassMm: [36, 44], note: "אטם זיגוג פנים לזכוכית 41 מ״מ" }],
]);

// ------------------------------------------------------------------ Alumil M9660 (hinged)
const M9660_GLAZING: Row[] = [
  ["2000900401", "glass_perimeter_m", 1, "אטם זיגוג — הגודל לפי עובי הזכוכית"],
  ["2000686101", "glass_perimeter_m", 1, "אטם זיגוג פנים כנף"],
];
const M9660_WINDOW: Row[] = [
  ["1132319600", "item", 4, "פינת נעיצה למשקוף"],
  ["1132305800", "item", 4, "פינה חיצונית למשקוף"],
  ["1132325100", "sash", 4, "פינה טרודה לכנף"],
  ["1130907400", "sash", 4, "פינה טרודה חיצונית לכנף"],
  ["1802004000", "item", 4, "פינת התאמה — משקוף"],
  ["1802004000", "sash", 4, { tag: "sash", note: "פינת התאמה — כנף" }],
  ["1802001003", "item", 2],
  ["1802001003", "sash", 2, { tag: "sash" }],
  ["2559660103", "item", 4, "פינה לאטם המרכזי"],
  ["2109660103", "frame_perimeter_m", 1, "אטם מרכזי"],
  ["2200093003", "sash_perimeter_m", 2, "אטם לכנף — פנים וחוץ"],
  ["3101150103", "item", 2, "דלתית ניקוז"],
  ["3101150103", "item", 1, { when: { frameW: [1000, MAX] }, tag: "wide", note: "דלתית נוספת לרוחב מ-1000 מ״מ" }],
  ["3131003200", "sash_perimeter_m", 1, "ספוג בידוד מתחת לזיגוג"],
  ["3001975603", "extra_leaf", 1, "זוג פקקים לחלון דו-כנפי"],
  ...M9660_GLAZING,
];
const TYPICAL = "כמות טיפוסית, לא מודפסת בטבלת הקטלוג";
const M9660: HardwareRule[] = [
  ...alumil("M9660", ["tilt_turn"], "עמ׳ 83, 89", [
    ["3809072533", "item", 1, `ידית — לבחירה · ${TYPICAL}`],
    ["4155060011", "item", 1, `מנגנון דריי-קיפ · ${TYPICAL}`],
    ["4151580003", "item", 1, `ציר עד 80 ק״ג · ${TYPICAL}`],
    ["4157770611", "item", 1, { when: { sashW: [0, 700] }, note: `מספריים לרוחב כנף 410–700 מ״מ` }],
    ["4157780611", "item", 1, { when: { sashW: [701, MAX] }, note: `מספריים לרוחב כנף 700–1000 מ״מ; מעל 1000 לבדוק מול הספק` }],
    ["4155282611", "item", 1, { when: { sashH: [1201, MAX] }, note: `נעילה נוספת לכנף גבוהה · ${TYPICAL}` }],
    ["4153726100", "item", 4, `נגדי נעילה · ${TYPICAL}`],
    ["4155900011", "extra_leaf", 1, `נעילה לכנף השנייה · ${TYPICAL}`],
    ["3509730033", "extra_leaf", 2, `צירים לכנף השנייה · ${TYPICAL}`],
    ...M9660_WINDOW,
  ]),
  ...alumil("M9660", ["casement"], "עמ׳ 83, 89", [
    ["3809072533", "item", 1, `ידית — לבחירה · ${TYPICAL}`],
    ["4151581800", "item", 1, `סט פלחי נעילה · ${TYPICAL}`],
    ["3509730033", "sash", 2, `שני צירים לכנף · ${TYPICAL}`],
    ["3509730033", "sash", 1, { when: { sashH: [1401, MAX] }, tag: "high", note: `ציר שלישי לכנף גבוהה · ${TYPICAL}` }],
    ["4155900011", "extra_leaf", 1, `נעילה לכנף השנייה · ${TYPICAL}`],
    ...M9660_WINDOW,
  ]),
  ...alumil("M9660", ["top_hung"], "עמ׳ 83", [
    ["3809072533", "item", 1, `ידית — לבחירה · ${TYPICAL}`],
    ["4151581800", "item", 1, `סט פלחי נעילה · ${TYPICAL}`],
    ["3509730033", "sash", 2, `שני צירים לכנף · ${TYPICAL}`],
    ["4150641200", "sash", 2, `מגביל פתיחה · ${TYPICAL}`],
    ...M9660_WINDOW,
  ]),
  ...alumil("M9660", ["door"], "עמ׳ 118, 124", [
    ["3803067103", "item", 1, `זוג ידיות — לבחירה · ${TYPICAL}`],
    ["4603305500", "item", 1, `צילינדר · ${TYPICAL}`],
    ["4407853500", "item", 1, `סט מנעול ונגדי · ${TYPICAL}`],
    ["3601100009", "sash", 3, `3 צירים לכנף · ${TYPICAL}`],
    ["1132319600", "item", 2, "פינת נעיצה למשקוף"],
    ["1132305800", "item", 2, "פינה חיצונית למשקוף"],
    ["1134325100", "sash", 4, "פינה פנימית לכנף דלת"],
    ["1132907500", "sash", 4, "פינה חיצונית לכנף דלת"],
    ["1802004000", "item", 2, "פינת התאמה — משקוף"],
    ["1802004000", "sash", 4, { tag: "sash", note: "פינת התאמה — כנף" }],
    ["2559660103", "sash", 4, "פינה לאטם המרכזי"],
    ["2109660103", "sash_perimeter_m", 1, "אטם מרכזי"],
    ["2200093003", "sash_perimeter_m", 2, "אטם לכנף"],
    ["2201986003", "frame_width_m", 1, "אטם לסף הנמוך"],
    ["2900000500", "sash", 4, "הגבהת זיגוג 5 מ״מ"],
    ["3101986003", "sash", 1, "זוג פקקי צד"],
    ["3101986200", "item", 1, "זוג מכסים לסף הנמוך"],
    ["3001968213", "extra_leaf", 1],
    ["3101968203", "extra_leaf", 1],
    ["3101150103", "item", 2, "דלתית ניקוז"],
    ["3101150103", "item", 2, { when: { frameW: [1000, MAX] }, tag: "wide", note: "לרוחב מ-1000 מ״מ" }],
    ["3131003200", "sash_perimeter_m", 1, "ספוג בידוד מתחת לזיגוג"],
    ...M9660_GLAZING,
  ]),
];

// ------------------------------------------------------------------ Alumil S350 (sliding)
const S350 = alumil("S350", ["sliding", "door"], "עמ׳ 47, 55", [
  ["6000235200", "sash", 2, "גלגל כפול — 2 לכנף"],
  ["6307161611", "item", 2, `מנגנון 2 נקודות נעילה · ${TYPICAL}`],
  ["3809072533", "item", 2, `ידית — לבחירה · ${TYPICAL}`],
  ["6308800011", "item", 2, `נגדי נעילה · ${TYPICAL}`],
  ["1261131300", "sash", 4, "פינת חיבור לכנף"],
  ["1803501300", "sash", 8, "פינת עזר לכנף"],
  ["1401123000", "item", 8, "פינת חיבור למשקוף"],
  ["6600045000", "frame_width_m", 0.571, { whole: true, note: "שתל פלדה למסילה — מוט 3.5 מ׳ לכל נתיב, 2 נתיבים" }],
  ["6606252103", "sash", 1, "בלם לכנף"],
  ["6500325103", "sash", 1, "בולם זעזועים"],
  ["3113502700", "sash", 1, "פקקי סגירה לשולב"],
  ["6603501701", "extra_leaf", 1, "תוספת PVC לשולב — מוט 4.6 מ׳ לשני שולבים"],
  ["2401434503", "extra_leaf", 1, "אטם פרצים מרכזי 34.5 מ״מ"],
  ["2400031201", "sash_perimeter_m", 1, "אטם למסילה"],
  ["6206910503", "frame_perimeter_m", 1, "מברשת 5 מ״מ"],
  ["6206910803", "frame_width_m", 1, "מברשת 8 מ״מ"],
  ["6206930803", "sash_perimeter_m", 2, "מברשת סנפיר 8 מ״מ"],
  ["2900000400", "sash", 4, "הגבהת זיגוג 4 מ״מ"],
  ["6604408803", "item", 2, "דלתית ניקוז"],
  ["3111036003", "item", 1, { when: { leaves: [4, MAX] }, note: "פקקי מפגש כנפיים" }],
  ["2000900401", "glass_perimeter_m", 2, "אטם זיגוג, שני הצדדים — הגודל לפי עובי הזכוכית"],
]);

export const CATALOG_RULES: HardwareRule[] = [...R5600, ...R4400, ...R1600, ...R7600, ...R7500, ...R2600, ...M9660, ...S350];
