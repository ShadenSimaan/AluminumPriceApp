// Construction rules per series: how a window drawn with divisions (mullions, transoms, glazing bars, fixed lights
// next to sashes) is built — which profile each division is cut from and how much is taken off every length at each
// side. Used by drawingBuild.ts to turn the drawing of a quotation line into its profile pieces, glass units and beads,
// so that cutting, glass, hardware and cost all come from the same layout.
//
// Convention (as dimensioned in the Klil assembly drawings, e.g. 4300 פרק ב עמ׳ 7): every sub-size runs from the
// outer edge of the frame or from the centre line of a mullion / glazing bar. A length is that size minus a fixed
// amount at each side, and the amount depends on what is at that side:
//   frame   – the outer frame
//   mullion – a frame division (חציץ / קורת חלוקה) between panels
//   bar     – a glazing bar (חציץ זיגוג) between glass units inside one panel or sash
// The values come from the catalog formulas of the page named in `source`. A value that could only be inferred (the
// catalog shows the total of two sides, or a case the catalog does not draw) is marked `verified: false` and every
// piece that uses it is shown "לאימות" until the workshop confirms it (settings: הגדרות חלוקה).

import type { ShapeCode } from "./data/klilCutSheets";

export type EdgeKind = "frame" | "mullion" | "bar";
/** Deduction per side (mm) by what is at that side. */
export type SideDeduct = Record<EdgeKind, number>;
/** `w` = taken off a width (left / right sides), `h` = taken off a height (top / bottom sides). */
export type AxisDeduct = { w: SideDeduct; h: SideDeduct };

export type RuleValue<T> = T & { verified: boolean; source: string };

/** Glazing beads by glass thickness (from the series glazing table, פרק ד). */
export type BeadChoice = { minMm: number; maxMm: number; makats: string[] };

export type DivisionRules = {
  series: string;
  title: string;
  /** Frame profiles the values were measured with (a template framed with another profile is flagged). */
  frameMakats: string[];
  /** Outer frame when the line has no template to take it from. */
  frame?: RuleValue<{ makat: string; shape: ShapeCode }>;
  /** Frame division (חציץ): cut length = span − end deduction at each end (meets the frame / another mullion). */
  mullion?: RuleValue<{ makat: string; name: string; shape: ShapeCode; end: { frame: number; mullion: number }; joint?: string }>;
  /**
   * Glazing bar between glass units inside a panel: cut length = the glass length it crosses + `overGlass` at each end
   * (fixed light / inside a sash).
   */
  bar?: RuleValue<{ makat: string; name: string; shape: ShapeCode; overGlass: { fixed: number; sash: number } }>;
  /** Glass of a fixed light, from the light's sides. */
  fixedGlass?: RuleValue<AxisDeduct>;
  /** Glazing beads of a fixed light: width beads (top / bottom) and height beads (sides). */
  fixedBead?: RuleValue<AxisDeduct & { shape: ShapeCode; byThickness: BeadChoice[] }>;
  /** Opening sash inside a panel: outer sash size from the panel's sides; glass from the sash size. */
  sash?: RuleValue<{
    side: { frame: number; mullion: number };
    /** Glass = sash outer size − 2 × this (each direction). */
    glassPerSide: number;
    shape: ShapeCode;
    /** Sash profile when the template has none. */
    makat?: string;
    /** Profiles cut per sash from its width (drip, sill raiser…): length = sash width − minus. */
    extras: { makat: string; name: string; minus: number; qty: number }[];
    /**
     * Glazing beads inside the sash: 2 × (sash width − w) and 2 × (sash height − h). `makat` is the bead drawn in the
     * catalog; `byThickness` (the series glazing table) picks another bead for another glass thickness — same lengths.
     */
    bead?: { makat: string; w: number; h: number; byThickness?: { minMm: number; maxMm: number; makat: string }[] };
  }>;
  /** Glass deduction at a glazing bar (each side), in a fixed light or a sash. */
  barGlass?: RuleValue<{ perSide: number }>;
  notes?: string[];
};

const T: ShapeCode = "45b|45b";
const R: ShapeCode = "90|90";


/**
 * 4300 — frame 04898, mullion 04892, glazing bar 05217, sash 04891/05202 (from the catalog window "כנף אחת עם קבוע
 * צד, עליון ותחתון", פרק ב עמ׳ 6, and its section drawing עמ׳ 7):
 *   mullion L-20 (frame to frame) and H2-8 (between transoms)       → end at frame 10, at a mullion 4
 *   sash L-18 (ב2) and L1-12 / H2-6 (ב6)                              → sash side 9 at the frame, 3 at a mullion
 *   sash glass L1-76 / H2-70 for sash L1-12 / H2-6                   → glass = sash − 2×32
 *   drip 06062 L1-74 and L-80 (sash −62), sill raiser 00111 (sash −2)
 *   fixed glass: L-40 (frame–frame), L2-30 (frame–mullion), H1-30, H4-21, H5-15 (between bars)
 *   fixed beads: L-30, L2-24, H1-29, H4-20, H5-17.5
 *   glazing bar 05217: L2-14 for glass L2-30 (fixed: glass + 8 per end); L2-76 in a door sash = the sash glass (ב19)
 */
const RULES_4300: DivisionRules = {
  series: "4300",
  title: "קליל בלגי 4300 — חלון ציר",
  frameMakats: ["04898"],
  frame: { makat: "04898", shape: T, verified: true, source: "4300 ב2" },
  mullion: {
    makat: "04892",
    name: "חציץ",
    shape: R,
    end: { frame: 10, mullion: 4 },
    joint: "צומת חציצים (צלב): 2 מוטות פלב״מ 1/8״ (⌀3.2) וקדח ⌀3 — פרק ד עמ׳ 18–19",
    verified: true,
    source: "4300 ב6: L-20, H2-8",
  },
  bar: {
    makat: "05217",
    name: "חציץ זיגוג",
    shape: R,
    overGlass: { fixed: 8, sash: 0 },
    verified: true,
    source: "4300 ב6: L2-14 (זיגוג L2-30); ב19: L2-76 בכנף",
  },
  fixedGlass: {
    // Width: frame 20 (L-40), mullion 10 (L2-30). Height: frame + transom = 30 (H1-30); transom + bar = 21 (H4-21);
    // bar + bar = 15 (H5-15) → bar 7.5, transom 13.5, frame 16.5.
    w: { frame: 20, mullion: 10, bar: 7.5 },
    h: { frame: 16.5, mullion: 13.5, bar: 7.5 },
    verified: true,
    source: "4300 ב7: L-40, L2-30, H1-30, H4-21, H5-15 (זיגוג)",
  },
  fixedBead: {
    // Width beads: frame 15 (L-30), mullion 9 (L2-24). Height beads: frame + transom = 29 (H1-29), transom + bar = 20
    // (H4-20), bar + bar = 17.5 (H5-17.5) → bar 8.75, transom 11.25, frame 17.75. A bar crossing a width bead is not
    // drawn: taken as the height value.
    w: { frame: 15, mullion: 9, bar: 8.75 },
    h: { frame: 17.75, mullion: 11.25, bar: 8.75 },
    shape: R,
    byThickness: [
      { minMm: 3, maxMm: 5, makats: ["05209", "05210"] },
      { minMm: 6, maxMm: 11, makats: ["05264", "05265"] },
      { minMm: 14, maxMm: 16, makats: ["05212", "05213"] },
      { minMm: 28, maxMm: 33.5, makats: ["05214"] },
      { minMm: 29, maxMm: 34, makats: ["04876"] },
    ],
    verified: true,
    source: "4300 ב7 (סרגלים 05209, 05210); טבלת זיגוג ד4",
  },
  sash: {
    side: { frame: 9, mullion: 3 },
    glassPerSide: 32,
    shape: T,
    makat: "04891",
    extras: [
      { makat: "06062", name: "אף מים", minus: 62, qty: 1 },
    ],
    verified: true,
    source: "4300 ב2, ב6–7: כנף L-18, L1-12, H2-6; זיגוג L1-76, H2-70; אף מים L1-74; הגבהת מים L1-14",
  },
  barGlass: { perSide: 7.5, verified: true, source: "4300 ב7: H5-15 (זיגוג בין שני חציצי זיגוג)" },
  notes: [
    "סרגל זיגוג גבוה בצד המשקוף ונמוך בצד החציץ (כמו בקטלוג ב6) — לאמת לפי כיוון החציץ בפועל.",
    "הגבהת מים 00111 (כנף − 2, בקטלוג L1-14) אינה בקטלוג הפרופילים — להוסיף ידנית אם נדרשת.",
    "ערכי החיתוך נמדדו עם משקוף 04898. משקוף אחר (05222, 05218) — לאמת את הערכים בהגדרות החלוקה.",
  ],
};

/**
 * 4500 — frame 03403 (or 02943 / 04172 with trim), mullion / transom 02955 · 03410, sash 03847, beads 02942 (fixed)
 * and 02894 (sash). From the catalog window "דריי-קיפ + קבוע צד" (פרק ב עמ׳ 10, section drawing עמ׳ 11) and the
 * single windows and the fixed window of the same frame:
 *   mullion H-46 (02955), transom L-46 (03410, ב17)                → end at the frame 23
 *   sash L-45 (ב2) and L2-43 (ב10)                                  → sash side 22.5 at the frame, 20.5 at a mullion
 *   sash glass L2-143 / H-145 for sash L2-43 / H-45                → glass = sash − 2×50
 *   sash beads L2-133 / H-173 (02894); L-134 / H-172 (02942, sash L-44) → beads = sash − 90 (width), − 128 (height)
 *   fixed glass L1-64 / H-66 (ב11); fixed window L-66 / H-66      → 33 at the frame, 31 at a mullion
 *   fixed beads L1-54 / H-94 (ב11); fixed window L-56 / H-94       → width beads 28 at the frame, height beads 47
 * The catalog draws no mullion meeting another mullion and no glazing bar in a 4500 window: those values are inferred
 * (half the mullion face, from the 2 mm the glass gains at a mullion) and marked for checking; glazing bars are not
 * built for 4500.
 */
const RULES_4500: DivisionRules = {
  series: "4500",
  title: "קליל 4500 — חלון ציר / דריי-קיפ",
  frameMakats: ["03403", "02943", "04172", "03614"],
  frame: { makat: "03403", shape: T, verified: true, source: "4500 ב10" },
  mullion: {
    makat: "02955",
    name: "חציץ (עמוד/קורה)",
    shape: R,
    end: { frame: 23, mullion: 21 },
    verified: false,
    source: "4500 ב10–11: H-46 (02955), ב17: L-46 (03410); בצומת חציצים — 21 משוער",
  },
  fixedGlass: {
    w: { frame: 33, mullion: 31, bar: 31 },
    h: { frame: 33, mullion: 31, bar: 31 },
    verified: true,
    source: "4500 ב11: זיגוג L1-64, H-66; קבוע (t77): L-66, H-66",
  },
  fixedBead: {
    w: { frame: 28, mullion: 26, bar: 26 },
    h: { frame: 47, mullion: 45, bar: 45 },
    shape: R,
    byThickness: [{ minMm: 0, maxMm: 99, makats: ["02942"] }],
    verified: false,
    source: "4500 ב11: סרגלים 02942 L1-54, H-94; קבוע: L-56, H-94 (צד החציץ — משוער)",
  },
  sash: {
    side: { frame: 22.5, mullion: 20.5 },
    glassPerSide: 50,
    shape: T,
    makat: "03847",
    extras: [],
    bead: { makat: "02894", w: 90, h: 128 },
    verified: true,
    source: "4500 ב2, ב10–11: כנף L-45, L2-43, H-45; זיגוג L2-143, H-145; סרגלים L2-133, H-173",
  },
  notes: [
    "סרגלי הזיגוג (02942 בקבוע, 02894 בכנף) לפי השרטוט בקטלוג; לעובי זכוכית אחר — טבלת הזיגוג בפרק ד של 4500.",
    "בכנף פתיחה (ציר) הכנף L-44 — הערכים נמדדו עם כנף דריי-קיפ (L-45); הפרש של 0.5 מ״מ לצד.",
  ],
};

/**
 * 4400 — frame / sash 04221 ("משקוף/כנף"), mullion 04574 (חציץ 66). The 4400 drawings measure L and H 17.5 mm inside
 * the frame's outer edge (frame cut L+35):
 *   sash L-42 / H-42 (ב2)                                   → sash side 21 at the frame
 *   sash glass L-141 / H-141 (ב2), vitrine H-H1-191 / sash H-H1-92.5 (ב40) → glass = sash − 2×49.5
 *   sash beads L-131 / H-169 (ב2), vitrine H-H1-219.5 (ב40); 2-sash window L/2-101 / H-169 → beads = sash − 89 / − 127
 *   drip 04220 L-102, sill raiser 04585 L-44 (ב2)          → sash − 60, sash − 2
 *   bead by glass thickness: straight beads table, פרק ד עמ׳ 3
 *   mullion 04574 L-46 (the workshop's template "חלון 4400 עם קבוע תחתון"; also ב40)  → end 23 at the frame
 * The sash side at a mullion (22, from the same template: h-43-450) and a mullion meeting another mullion are not
 * dimensioned in the catalog — marked for checking. The catalog gives no glass formula for a fixed light in a 4400
 * frame, so fixed lights are left to the template.
 */
const RULES_4400: DivisionRules = {
  series: "4400",
  title: "קליל קלאסי 4400 — חלון ציר",
  frameMakats: ["04221", "04290"],
  frame: { makat: "04221", shape: T, verified: true, source: "4400 ב2: L+35, H+35" },
  mullion: {
    makat: "04574",
    name: "חציץ 66",
    shape: R,
    end: { frame: 23, mullion: 23 },
    verified: false,
    source: "תבנית הסדנה 'חלון 4400 עם קבוע תחתון': L-46; 4400 ב40 (04574); בצומת חציצים — משוער",
  },
  sash: {
    side: { frame: 21, mullion: 22 },
    glassPerSide: 49.5,
    shape: T,
    makat: "04221",
    extras: [
      { makat: "04220", name: "אף מים", minus: 60, qty: 1 },
      { makat: "04585", name: "הגדלת עומד מים", minus: 2, qty: 1 },
    ],
    bead: {
      makat: "02775",
      w: 89,
      h: 127,
      byThickness: [
        { minMm: 0, maxMm: 6, makat: "02775" },
        { minMm: 7, maxMm: 10, makat: "02942" },
        { minMm: 11, maxMm: 16, makat: "02776" },
        { minMm: 17, maxMm: 20, makat: "03296" },
        { minMm: 21, maxMm: 24, makat: "04576" },
        { minMm: 25, maxMm: 30, makat: "03674" },
        { minMm: 31, maxMm: 33.5, makat: "04876" },
      ],
    },
    verified: false,
    source: "4400 ב2: כנף L-42, זיגוג L-141, סרגלים L-131/H-169, אף מים L-102, 04585 L-44; ב40: H-H1-92.5/191/219.5; צד החציץ 22 — מתבנית הסדנה",
  },
  notes: [
    "בקבוע בתוך משקוף 4400 אין בקטלוג נוסחת זכוכית — חלון עם קבוע נחתך לפי התבנית.",
    "תבניות הסדנה עם סרגל גבוה 05212 (זיגוג בידודי) מנכות 80 מהכנף — שונה מטבלת הסרגלים הישרים בקטלוג; ניתן לשנות כאן.",
  ],
};

export const BUNDLED_DIVISION_RULES: DivisionRules[] = [RULES_4300, RULES_4500, RULES_4400];

export function divisionRulesFor(series: string | undefined, custom: DivisionRules[] = []): DivisionRules | undefined {
  if (!series) return undefined;
  return custom.find((r) => r.series === series) ?? BUNDLED_DIVISION_RULES.find((r) => r.series === series);
}
