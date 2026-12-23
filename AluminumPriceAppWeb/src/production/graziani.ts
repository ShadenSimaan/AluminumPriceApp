// Graziani (גרציאני) hardware catalog: items with photos, and the default accessory rules that say which
// items each window / door needs and how many. Item numbers follow the catalog (Klil-compatible codes).
// Quantities are standard workshop counts and start unverified — confirm against the supplier.
import data from "./data/grazianiCatalog.json";
import type { AccessoryDef, HardwareRule } from "./types";

export type GrazianiItem = {
  id: string;
  makat: string;
  catalogName: string;
  name: string;
  section: string;
  series: string;
  page: number;
  image: string | null;
};

export const GRAZIANI_SUPPLIER = "גרציאני";
export const GRAZIANI_ITEMS = (data as { items: GrazianiItem[] }).items;

/** Graziani items as accessories of the production catalog (with photo and catalog section). */
export const GRAZIANI_ACCESSORIES: AccessoryDef[] = GRAZIANI_ITEMS.map((i) => ({
  id: i.id,
  series: i.series,
  makat: i.makat,
  name: i.name,
  supplier: GRAZIANI_SUPPLIER,
  unit: /אטם|מברשת|גומי/.test(i.name) ? "מ״א" : "יח׳",
  image: i.image ?? undefined,
  section: i.section,
}));

/** Item of a series section by catalog number (and a word of its description when the number repeats). */
export function grazianiItem(series: string, makat: string, nameHas?: string): GrazianiItem | undefined {
  const match = (i: GrazianiItem) => i.makat === makat && (!nameHas || i.name.includes(nameHas));
  return GRAZIANI_ITEMS.find((i) => i.series === series && match(i)) ?? GRAZIANI_ITEMS.find(match);
}

type Seed = [
  id: string,
  ruleSeries: string,
  opening: HardwareRule["opening"],
  catalogSeries: string,
  makat: string,
  nameHas: string | undefined,
  basis: HardwareRule["basis"],
  qty: number,
  note?: string,
  glassMm?: [number, number],
];

// Opening kinds: sliding (incl. sliding doors in sliding series), casement, tilt_turn, top_hung, door.
const SEEDS: Seed[] = [
  // ---------------- 1700 sliding window ----------------
  ["g1700-wheel", "1700", "sliding", "1700", "1623", undefined, "sash", 2, "שני גלגלים לכנף"],
  ["g1700-lock", "1700", "sliding", "1700", "116530", undefined, "item", 1, "סגר אחד לחלון"],
  ["g1700-brush", "1700", "sliding", "1700", "3104", undefined, "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
  ["g1700-guide", "1700", "sliding", "1700", "176936", undefined, "sash", 1, "מוביל לכנף צד"],
  ["g1700-seals", "1700", "sliding", "1700", "186137", undefined, "item", 1, "סט אטמי פרצים לחלון"],
  ["g1700-stop", "1700", "sliding", "1700", "115137", undefined, "sash", 1, "כולא כנף"],
  ["g1700-drain", "1700", "sliding", "1700", "1809", undefined, "item", 2, "פקק ניקוז"],
  ["g1700-flap", "1700", "sliding", "1700", "173500", undefined, "item", 1, "דלתית ניקוז"],
  ["g1700-rub4", "1700", "sliding", "1700", "17", "4 מ", "glass_perimeter_m", 1, "גומי זיגוג לפי היקף הזכוכית", [3, 5]],
  ["g1700-rub6", "1700", "sliding", "1700", "17", "6 מ", "glass_perimeter_m", 1, "גומי זיגוג לפי היקף הזכוכית", [5.5, 8]],
  ["g1700-rub14", "1700", "sliding", "1700", "1417", undefined, "glass_perimeter_m", 1, "גומי בידודית 14 לפי היקף הזכוכית", [12, 16]],

  // ---------------- 7000 sliding ----------------
  ["g7000-wheel", "7000", "sliding", "7000", "6110", undefined, "sash", 1, "סט גלגל כפול לכנף"],
  ["g7000-lock", "7000", "sliding", "7000", "50", "לחץ והזז", "item", 1, "סגר לחץ והזז"],
  ["g7000-keep", "7000", "sliding", "7000", "50", "נגדי", "item", 1, "נגדי לסגר"],
  ["g7000-brush", "7000", "sliding", "7000", "3102", undefined, "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
  ["g7000-endcap", "7000", "sliding", "7000", "200720", undefined, "item", 2, "פחית סוף 2 נתיבים"],
  ["g7000-drain", "7000", "sliding", "7000", "1811", undefined, "item", 2, "פקק ניקוז"],
  ["g7000-flap", "7000", "sliding", "7000", "7000", "דלתית ניקוז חדשה", "item", 1, "דלתית ניקוז"],
  ["g7000-seal", "7000", "sliding", "7000", "2224", undefined, "item", 2, "אטם צורתי 2 נתיבים"],
  ["g7000-cube", "7000", "sliding", "7000", "2009", undefined, "item", 2, "קוביה מוקצפת"],
  ["g7000-wheel-d", "7000", "door", "7000", "6110", undefined, "sash", 1, "סט גלגל כפול לכנף דלת"],
  ["g7000-lock-d", "7000", "door", "7000", "70", "מנעול כפול", "item", 1, "מנעול כפול לדלת"],
  ["g7000-brush-d", "7000", "door", "7000", "3102", undefined, "sash_perimeter_m", 1],
  ["g7000-drain-d", "7000", "door", "7000", "1811", undefined, "item", 2],

  // ---------------- 7300 sliding window / door ----------------
  ["g7300-wheel", "7300", "sliding", "7300", "1635", undefined, "sash", 2, "גלגל ניילון כפול מתכוונן"],
  ["g7300-corner", "7300", "sliding", "7300", "7305", undefined, "sash", 4, "פינה לכל פינת כנף"],
  ["g7300-lock", "7300", "sliding", "7300", "1080", undefined, "item", 1, "סגר שקוע רב נקודתי"],
  ["g7300-transfer", "7300", "sliding", "7300", "7302", undefined, "item", 1, "מעביר תנועה לנעילה"],
  ["g7300-point", "7300", "sliding", "7300", "7310", undefined, "item", 2, "סט נקודת נעילה"],
  ["g7300-keep", "7300", "sliding", "7300", "7309", undefined, "item", 2, "סט נגדי נעילה"],
  ["g7300-dummy", "7300", "sliding", "7300", "73", "ידית דמי", "item", 1, "ידית דמי"],
  ["g7300-seals", "7300", "sliding", "7300", "1830", undefined, "item", 1, "סט אטמי פרצים ומוביל כנף"],
  ["g7300-bumper", "7300", "sliding", "7300", "731338", undefined, "item", 2, "בולם כנף"],
  ["g7300-brush", "7300", "sliding", "7300", "4880", undefined, "sash_perimeter_m", 1, "מברשת לפי היקף כנף"],
  ["g7300-drain", "7300", "sliding", "7300", "1808", undefined, "item", 2, "פקק ניקוז"],
  ["g7300-flap", "7300", "sliding", "7300", "173500", undefined, "item", 1, "דלתית ניקוז"],
  ["g7300-seal-top", "7300", "sliding", "7300", "187400", undefined, "item", 1, "אטם צורתי עליון"],
  ["g7300-seal-bot", "7300", "sliding", "7300", "189400", undefined, "item", 1, "אטם צורתי תחתון"],
  ["g7300-cube", "7300", "sliding", "7300", "247200", undefined, "item", 2, "קוביה מוקצפת"],
  ["g7300-glz-out", "7300", "sliding", "7300", "2310", undefined, "glass_perimeter_m", 1, "אטם זיגוג חוץ לפי היקף הזכוכית"],
  ["g7300-glz-in", "7300", "sliding", "7300", "2311", undefined, "glass_perimeter_m", 1, "אטם זיגוג פנים לפי היקף הזכוכית"],
  ["g7300-wheel-d", "7300", "door", "7300", "6112", undefined, "sash", 2, "גלגל כפול לדלת"],
  ["g7300-corner-d", "7300", "door", "7300", "7305", undefined, "sash", 4],
  ["g7300-lock-d", "7300", "door", "7300", "1080", undefined, "item", 1],
  ["g7300-transfer-d", "7300", "door", "7300", "7302", undefined, "item", 1],
  ["g7300-point-d", "7300", "door", "7300", "7310", undefined, "item", 3, "3 נקודות נעילה לדלת"],
  ["g7300-keep-d", "7300", "door", "7300", "7309", undefined, "item", 3],
  ["g7300-seals-d", "7300", "door", "7300", "1830", undefined, "item", 1],
  ["g7300-bumper-d", "7300", "door", "7300", "731338", undefined, "item", 2],
  ["g7300-brush-d", "7300", "door", "7300", "4880", undefined, "sash_perimeter_m", 1],
  ["g7300-drain-d", "7300", "door", "7300", "1808", undefined, "item", 2],
  ["g7300-glz-out-d", "7300", "door", "7300", "2310", undefined, "glass_perimeter_m", 1],
  ["g7300-glz-in-d", "7300", "door", "7300", "2311", undefined, "glass_perimeter_m", 1],

  // ---------------- 9000 / 9200 sliding (9200 is cut from the 9000 production series) ----------------
  ["g9000-wheel", "9000", "sliding", "9000", "1605", undefined, "sash", 2, "גלגל כפול מתכוונן"],
  ["g9000-lock", "9000", "sliding", "9000", "02983", undefined, "item", 1, "סגר בריו"],
  ["g9000-handle", "9000", "sliding", "9000", "02980", undefined, "item", 1, "ידית דמי בריו"],
  ["g9000-bumper", "9000", "sliding", "9000", "7313", undefined, "item", 2, "בולם"],
  ["g9000-drain", "9000", "sliding", "9000", "1802", undefined, "item", 2, "פקק ניקוז"],
  ["g9000-valve", "9000", "sliding", "9000", "1832", undefined, "item", 1, "שסתום חד כיווני"],
  ["g9000-flap", "9000", "sliding", "9000", "173500", undefined, "item", 1, "דלתית ניקוז"],
  ["g9000-wheel-d", "9000", "door", "9000", "1605", undefined, "sash", 2],
  ["g9000-lock-d", "9000", "door", "9000", "1080", undefined, "item", 1, "סגר שקוע רב נקודתי"],
  ["g9000-keep-d", "9000", "door", "9000", "9000", "פלח", "item", 1, "פלח + נגדי"],
  ["g9000-bumper-d", "9000", "door", "9000", "7313", undefined, "item", 2],
  ["g9000-drain-d", "9000", "door", "9000", "1802", undefined, "item", 2],

  // ---------------- 4300 hinged (Belgian) ----------------
  ["g4300-hinge", "4300", "casement", "4300", "4300", "ציר ל", "sash", 2, "שני צירים לכנף"],
  ["g4300-corner", "4300", "casement", "4300", "104430", undefined, "sash", 4, "פינה לכל פינת כנף"],
  ["g4300-corner-f", "4300", "casement", "4300", "104430", undefined, "item", 4, "פינות משקוף"],
  ["g4300-transfer", "4300", "casement", "4300", "430200", undefined, "sash", 1, "מעביר תנועה לידית"],
  ["g4300-lock", "4300", "casement", "4300", "1106", undefined, "sash", 1, "סגר שנפר"],
  ["g4300-drain", "4300", "casement", "4300", "501300", undefined, "item", 2, "פקק ניקוז"],
  ["g4300-capR", "4300", "casement", "4300", "431200", undefined, "sash", 1, "פקק השלמה ימין"],
  ["g4300-capL", "4300", "casement", "4300", "431300", undefined, "sash", 1, "פקק השלמה שמאל"],
  ["g4300-gasket", "4300", "casement", "4300", "226600", undefined, "sash_perimeter_m", 1, "אטם אגף משקוף"],
  ["g4300-glz-in", "4300", "casement", "4300", "220200", undefined, "glass_perimeter_m", 1, "אטם זיגוג פנים"],
  ["g4300-glz-out", "4300", "casement", "4300", "220800", undefined, "glass_perimeter_m", 1, "אטם זיגוג חוץ"],
  ["g4300-tt-hinge", "4300", "tilt_turn", "4300", "4300", "ציר ל", "sash", 2],
  ["g4300-tt-corner", "4300", "tilt_turn", "4300", "104430", undefined, "sash", 4],
  ["g4300-tt-corner-f", "4300", "tilt_turn", "4300", "104430", undefined, "item", 4],
  ["g4300-tt-transfer", "4300", "tilt_turn", "4300", "430100", undefined, "sash", 1, "מעביר תנועה לדרי-קיפ"],
  ["g4300-tt-ctransfer", "4300", "tilt_turn", "4300", "04019", undefined, "sash", 1, "פינה מעבירת תנועה"],
  ["g4300-tt-scissors", "4300", "tilt_turn", "4300", "4508", undefined, "sash", 1, "מספריים"],
  ["g4300-tt-pin", "4300", "tilt_turn", "4300", "1433", undefined, "sash", 2, "פין נעילה"],
  ["g4300-tt-keep", "4300", "tilt_turn", "4300", "121200", undefined, "sash", 2, "נגדי נעילה"],
  ["g4300-tt-drain", "4300", "tilt_turn", "4300", "501300", undefined, "item", 2],
  ["g4300-tt-gasket", "4300", "tilt_turn", "4300", "226600", undefined, "sash_perimeter_m", 1],
  ["g4300-tt-glz-in", "4300", "tilt_turn", "4300", "220200", undefined, "glass_perimeter_m", 1],
  ["g4300-tt-glz-out", "4300", "tilt_turn", "4300", "220800", undefined, "glass_perimeter_m", 1],
  ["g4300-th-scissors", "4300", "top_hung", "4500", "1033", undefined, "sash", 1, "מספרי קיפ"],
  ["g4300-th-limit", "4300", "top_hung", "4300", "02030", undefined, "sash", 2, "מגביל פתיחה"],
  ["g4300-th-lock", "4300", "top_hung", "4300", "1106", undefined, "sash", 1],
  ["g4300-th-corner", "4300", "top_hung", "4300", "104430", undefined, "sash", 4],
  ["g4300-th-corner-f", "4300", "top_hung", "4300", "104430", undefined, "item", 4],
  ["g4300-door-lock", "4300", "door", "4300", "430700", undefined, "item", 1, "מנעול שפרוץ CISA"],
  ["g4300-door-cyl", "4300", "door", "4300", "70", "צילינדר", "item", 1, "צילינדר"],
  ["g4300-door-keep", "4300", "door", "4300", "430800", undefined, "item", 1, "נגדי למנעול"],
  ["g4300-door-hinge", "4300", "door", "4300", "4300", "ציר ל", "sash", 3, "שלושה צירים לכנף דלת"],
  ["g4300-door-bolt", "4300", "door", "4300", "124900", undefined, "extra_leaf", 1, "בריח תחתון לכנף הנוספת"],
  ["g4300-door-corner", "4300", "door", "4300", "104430", undefined, "sash", 4],
  ["g4300-door-corner-f", "4300", "door", "4300", "104430", undefined, "item", 4],
  ["g4300-door-gasket", "4300", "door", "4300", "223000", undefined, "sash_perimeter_m", 1, "אטם אגף משקוף לדלת"],

  // ---------------- 4500 hinged ----------------
  ["g4500-hinge", "4500", "casement", "4500", "4500", "ציר ברגי", "sash", 2, "שני צירים לכנף"],
  ["g4500-handle", "4500", "casement", "4500", "3319", undefined, "sash", 1, "ידית סיבובית"],
  ["g4500-corner", "4500", "casement", "4500", "150800", undefined, "sash", 4, "פינה טרודה לכנף"],
  ["g4500-corner-f", "4500", "casement", "4500", "1709", undefined, "item", 4, "פינות משקוף"],
  ["g4500-cover", "4500", "casement", "4500", "171300", undefined, "sash", 4, "כיסוי מגן לפינת כנף"],
  ["g4500-pin", "4500", "casement", "4500", "1433", undefined, "sash", 2],
  ["g4500-keep", "4500", "casement", "4500", "121200", undefined, "sash", 2],
  ["g4500-drain", "4500", "casement", "4500", "170800", undefined, "item", 2, "פקק ניקוז"],
  ["g4500-gasket", "4500", "casement", "4500", "220500", undefined, "sash_perimeter_m", 1, "אטם מרכזי"],
  ["g4500-glz-in", "4500", "casement", "4500", "220200", undefined, "glass_perimeter_m", 1],
  ["g4500-glz-out", "4500", "casement", "4500", "220800", undefined, "glass_perimeter_m", 1],
  ["g4500-tt-hinge", "4500", "tilt_turn", "4500", "4500", "ציר ברגי", "sash", 2],
  ["g4500-tt-handle", "4500", "tilt_turn", "4500", "3319", undefined, "sash", 1],
  ["g4500-tt-scissors", "4500", "tilt_turn", "4500", "4508", undefined, "sash", 1, "מספריים"],
  ["g4500-tt-ctransfer", "4500", "tilt_turn", "4500", "04019", undefined, "sash", 1],
  ["g4500-tt-corner", "4500", "tilt_turn", "4500", "150800", undefined, "sash", 4],
  ["g4500-tt-corner-f", "4500", "tilt_turn", "4500", "1709", undefined, "item", 4],
  ["g4500-tt-pin", "4500", "tilt_turn", "4500", "1433", undefined, "sash", 2],
  ["g4500-tt-keep", "4500", "tilt_turn", "4500", "121200", undefined, "sash", 2],
  ["g4500-tt-drain", "4500", "tilt_turn", "4500", "170800", undefined, "item", 2],
  ["g4500-tt-gasket", "4500", "tilt_turn", "4500", "220500", undefined, "sash_perimeter_m", 1],
  ["g4500-th-scissors", "4500", "top_hung", "4500", "1033", undefined, "sash", 1],
  ["g4500-th-limit", "4500", "top_hung", "4500", "2302", undefined, "sash", 2, "מגביל פתיחה"],
  ["g4500-th-corner", "4500", "top_hung", "4500", "150800", undefined, "sash", 4],
  ["g4500-th-corner-f", "4500", "top_hung", "4500", "1709", undefined, "item", 4],
  ["g4500-door-hinge", "4500", "door", "4500", "05160", undefined, "sash", 3, "ציר דומינה — 3 לכנף"],
  ["g4500-door-lock", "4500", "door", "4500", "4500", "מנעול", "item", 1, "מנעול שפרוץ ייל"],
  ["g4500-door-cyl", "4500", "door", "4500", "60", undefined, "item", 1, "צילינדר"],
  ["g4500-door-handle", "4500", "door", "4500", "6030", undefined, "item", 1, "ידית קפיצית"],
  ["g4500-door-keep", "4500", "door", "4500", "193100", undefined, "item", 1, "נגדי למנעול"],
  ["g4500-door-bolt", "4500", "door", "4500", "45", "בריח סמוי", "extra_leaf", 1, "בריח סמוי לכנף הנוספת"],
  ["g4500-door-corner", "4500", "door", "4500", "151400", undefined, "sash", 4, "פינה טרודה לדלת"],
  ["g4500-door-corner-f", "4500", "door", "4500", "1709", undefined, "item", 4],
  ["g4500-door-sill", "4500", "door", "4500", "223100", undefined, "item", 1, "אטם סף"],

  // ---------------- 5500 hinged ----------------
  ["g5500-hinge", "5500", "casement", "5500", "4300", "ציר בלגי", "sash", 2],
  ["g5500-handle", "5500", "casement", "5500", "01024", undefined, "sash", 1, "ידית פרימה"],
  ["g5500-corner", "5500", "casement", "5500", "5502", undefined, "sash", 4, "פינה כנף"],
  ["g5500-corner-f", "5500", "casement", "5500", "5501", undefined, "item", 4, "פינת משקוף"],
  ["g5500-pin", "5500", "casement", "5500", "1433", undefined, "sash", 2],
  ["g5500-keep", "5500", "casement", "5500", "121200", undefined, "sash", 2],
  ["g5500-drain", "5500", "casement", "5500", "170800", undefined, "item", 2],
  ["g5500-gasket", "5500", "casement", "5500", "220500", undefined, "sash_perimeter_m", 1],
  ["g5500-tt-transfer", "5500", "tilt_turn", "5500", "430100", undefined, "sash", 1],
  ["g5500-tt-ctransfer", "5500", "tilt_turn", "5500", "04019", undefined, "sash", 1],
  ["g5500-tt-scissors", "5500", "tilt_turn", "5500", "4508", undefined, "sash", 1],
  ["g5500-tt-corner", "5500", "tilt_turn", "5500", "5502", undefined, "sash", 4],
  ["g5500-tt-corner-f", "5500", "tilt_turn", "5500", "5501", undefined, "item", 4],
  ["g5500-door-corner", "5500", "door", "5500", "5508", undefined, "sash", 4, "פינה לדלת"],
  ["g5500-door-lock", "5500", "door", "5500", "430700", undefined, "item", 1],
  ["g5500-door-cyl", "5500", "door", "5500", "80", undefined, "item", 1],
  ["g5500-door-keep", "5500", "door", "5500", "193100", undefined, "item", 1],

  // ---------------- 4900 doors ----------------
  ["g4900-hinge", "4900", "door", "4900", "05160", undefined, "sash", 3, "ציר דומינה — 3 לכנף"],
  ["g4900-lock", "4900", "door", "4900", "30", undefined, "item", 1, "מנעול 30"],
  ["g4900-cyl", "4900", "door", "4900", "80", undefined, "item", 1, "צילינדר 80"],
  ["g4900-keep", "4900", "door", "4900", "195900", undefined, "item", 1, "נגדי למנעול"],
  ["g4900-corner-f", "4900", "door", "4900", "157201", undefined, "item", 4, "פינה טרודה למשקוף"],
  ["g4900-caps", "4900", "door", "4900", "1820", undefined, "sash", 1, "סט פקקי השלמה"],
  ["g4900-gasket", "4900", "door", "4900", "228001", undefined, "sash_perimeter_m", 1, "אטם מרכזי לדלת"],
];

/** Rules whose catalog item exists; ids are stable so saved edits keep applying. */
export const GRAZIANI_RULES: HardwareRule[] = SEEDS.flatMap(([id, series, opening, catSeries, makat, nameHas, basis, qty, note, glassMm]) => {
  const item = grazianiItem(catSeries, makat, nameHas);
  if (!item) return [];
  return [
    {
      id,
      series,
      opening,
      accessoryId: item.id,
      makat: item.makat,
      name: item.name,
      supplier: GRAZIANI_SUPPLIER,
      basis,
      qty,
      verified: false,
      ...(note ? { note } : {}),
      ...(glassMm ? { glassMm } : {}),
    },
  ];
});

/** Version of the bundled accessory rules; saved settings below it get the newer sets merged in (2 Graziani, 3 catalogRules.ts). */
export const HARDWARE_RULES_VERSION = 3;

/** Ids of the first, Alumin-Packer-based default rules (replaced by the Graziani set when untouched). */
export const LEGACY_RULE_ID = /^r(7300|1700|4300)-/;
