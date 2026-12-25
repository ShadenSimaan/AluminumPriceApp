// The EKLIEN options catalog: every series, mechanism, glass, screen, blind, motor and addition that can be chosen
// for an EKLIEN window, in one place: name, picture, short Hebrew description and benefit, supplier price (USD, as
// set in the EKLIEN settings), pricing unit, compatible series, included / required / optional, and where the price
// comes from (price list, a separate agreement, one project's quotation, or not confirmed).
//
// The prices themselves live in eklienPricing.ts (the calculator uses them); this module describes the options for
// the picker in the item dialog, the settings, and the customer's "קטלוג המוצרים שלך" / "אפשרויות שדרוג" pages.
// Nothing here is printed with a supplier price: the customer sees only the selling price (₪, with the markup).

import type { LineItem } from "../types";
import {
  CASEMENT_MIN_M2,
  EKLIEN_BLINDS,
  EKLIEN_CUSTOM_OPTIONS,
  EKLIEN_BLIND_COLORS,
  EKLIEN_GLASS,
  EKLIEN_GLASS_OPTIONS,
  EKLIEN_LIFT_SLIDE_SETS,
  EKLIEN_SERIES,
  eklienExtraUsd,
  eklienReviewNote,
  eklienSellIls,
  eklienSeriesPriced,
  findEklienSeries,
  glassTracksOf,
  hasIncludedScreen,
  standardGlassPrice,
  type EklienDefaults,
  type EklienGlassOptionId,
  type EklienLineConfig,
  type EklienPriceUnit,
  type EklienSeries,
} from "./eklienPricing";

export type EklienOptionCategory =
  | "series"
  | "mechanism"
  | "liftSlide"
  | "glass"
  | "glassOption"
  | "handle"
  | "screen"
  | "blinds"
  | "shading"
  | "motor"
  | "extra";

export const EKLIEN_CATEGORY_LABELS: Record<EklienOptionCategory, string> = {
  series: "סדרות",
  mechanism: "מנגנוני פתיחה ופרזול",
  liftSlide: "הרמה והזזה והזזה חשמלית",
  glass: "זכוכית",
  glassOption: "שדרוגי זכוכית",
  handle: "ידיות",
  screen: "רשתות נגד חרקים",
  blinds: "צילונים משולבים בזכוכית",
  shading: "הצללה חיצונית",
  motor: "מנועים",
  extra: "תוספות",
};

export const EKLIEN_UNIT_LABELS: Record<EklienPriceUnit, string> = { m2: "למ״ר", unit: "ליחידה", sash: "לכנף", set: "לערכה", door: "לדלת" };

export type EklienPriceSource = "price_list" | "agreement" | "quotation" | "unconfirmed" | "custom";

export const EKLIEN_SOURCE_LABELS: Record<EklienPriceSource, string> = {
  price_list: "מחירון הספק",
  agreement: "הסכם ספק",
  quotation: "מהצעת מחיר לפרויקט",
  unconfirmed: "לא אושר",
  custom: "נוסף בהגדרות",
};

export type EklienImageKind = "photo" | "diagram" | "uploaded" | "none";

export type EklienOption = {
  id: string;
  category: EklienOptionCategory;
  nameHe: string;
  /** Brand / model, when there is one (GU, Roto, CMECH…). */
  model?: string;
  descriptionHe: string;
  benefitHe: string;
  /** Supplier price as currently set (USD); 0 = included; null = no price on any list. */
  usd: number | null;
  unit: EklienPriceUnit;
  /** Compatible series ids. */
  series: string[];
  status: "included" | "required" | "optional";
  source: EklienPriceSource;
  /** Internal review note while the price is not a confirmed supplier rate; undefined = confirmed. */
  review?: string;
  /** Picture: uploaded in the settings, the manufacturer's product photo, or a drawn diagram. */
  image?: string;
  imageKind: EklienImageKind;
  /** Typed in the settings (can be edited / removed there). */
  custom?: boolean;
};

const ALL = EKLIEN_SERIES.map((s) => s.id);
const SLIDING_DOORS = ["SLM2-118", "SLM3-182"];
const SLIDING = ["SLM2-118", "SLM3-182", "SWR90-2", "SWR110-3"];
const CASEMENT = ["AWR75", "AWR88"];

/** Manufacturer product photos bundled with the app (KLEIN catalogue / ekleindoor.com), by product type. */
const SERIES_PHOTO: Record<string, string> = {
  "SLM2-118": "/series/eklien/SD/photo.jpg",
  "SLM3-182": "/series/eklien/SD/photo.jpg",
  "SWR90-2": "/series/eklien/SW/photo.jpg",
  "SWR110-3": "/series/eklien/SW/photo.jpg",
  AWR75: "/series/eklien/CS/photo.jpg",
  AWR88: "/series/eklien/CS/photo.jpg",
  SERIES86: "/series/eklien/TT/photo.jpg",
};

const SERIES_TEXT: Record<string, { description: string; benefit: string }> = {
  "SLM2-118": {
    description: "דלת הזזה בשתי מסילות עם נתק תרמי וזכוכית בידודית 5+22A+5. הכנפיים נעות זו לצד זו ואינן תופסות מקום בחדר.",
    benefit: "פתח רחב ובהיר עם בידוד חום ורעש",
  },
  "SLM3-182": {
    description: "דלת הזזה בשלוש מסילות עם נתק תרמי וזכוכית בידודית 5+22A+5. הכנפיים נאספות זו מאחורי זו ופותחות מעבר רחב יותר.",
    benefit: "מעבר רחב במיוחד בין הבית למרפסת",
  },
  "SWR90-2": {
    description: "חלון הזזה בשתי מסילות עם נתק תרמי וזכוכית בידודית 5+12A+5.",
    benefit: "חלון שקט ומבודד שאינו תופס מקום בפתיחה",
  },
  "SWR110-3": {
    description: "חלון הזזה בשלוש מסילות עם נתק תרמי וזכוכית בידודית 5+12A+5; המסילה השלישית מיועדת לרשת נגד חרקים הכלולה במחיר.",
    benefit: "רשת נגד חרקים מובנית, בלי לוותר על הזזה חלקה",
  },
  AWR75: {
    description: "חלון או דלת ציר עם נתק תרמי של 34 מ״מ וזכוכית בידודית 5+16A+5. אפשר לשלב חלק קבוע וכנף נפתחת.",
    benefit: "אטימה מלאה לרוח, לגשם ולרעש",
  },
  AWR88: {
    description: "חלון או דלת ציר עם נתק תרמי של 44 מ״מ; הכנף והמשקוף במישור אחד למראה נקי וזכוכית בידודית 5+16A+5.",
    benefit: "בידוד גבוה ומראה שטוח ומודרני",
  },
  SERIES86: {
    description: "חלון הנפתח פנימה או נטוי לאוורור (Tilt & Turn), במשקוף צר שמשאיר יותר זכוכית.",
    benefit: "יותר אור ומראה דק",
  },
};

// ---------- Diagrams (drawn, never a photo of a different product) ----------

const svgUrl = (body: string, w = 120, h = 90) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}"><rect width="${w}" height="${h}" fill="#ffffff"/>${body}</svg>`)}`;

const FRAME = (x = 25, y = 8, w = 70, h = 74) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#eef6fb" stroke="#334155" stroke-width="3"/>`;

/** Opening diagrams in the usual window-drawing convention (the point of the triangle is the hinge side). */
function openingDiagram(kind: "casement" | "tilt" | "tiltTurn" | "sliding" | "liftSlide" | "electric" | "door"): string {
  const dash = `stroke="#0369a1" stroke-width="1.6" stroke-dasharray="4 3" fill="none"`;
  /** Horizontal arrow from x1 to x2 at height y. */
  const arrow = (x1: number, y: number, x2: number) => {
    const back = x2 - Math.sign(x2 - x1) * 7;
    return `<line x1="${x1}" y1="${y}" x2="${back}" y2="${y}" stroke="#0f172a" stroke-width="2.4"/><polygon points="${x2},${y} ${back},${y - 4} ${back},${y + 4}" fill="#0f172a"/>`;
  };
  switch (kind) {
    case "casement":
      return svgUrl(`${FRAME()}<polyline points="95,8 25,45 95,82" ${dash}/><rect x="85" y="40" width="4" height="12" rx="1" fill="#0f172a"/>`);
    case "door":
      return svgUrl(`${FRAME(32, 4, 56, 82)}<polyline points="88,4 32,45 88,86" ${dash}/><rect x="78" y="40" width="4" height="12" rx="1" fill="#0f172a"/>`);
    case "tilt":
      return svgUrl(`${FRAME()}<polyline points="25,8 60,82 95,8" ${dash}/>`);
    case "tiltTurn":
      return svgUrl(`${FRAME()}<polyline points="95,8 25,45 95,82" ${dash}/><polyline points="25,8 60,82 95,8" ${dash}/><rect x="85" y="40" width="4" height="12" rx="1" fill="#0f172a"/>`);
    case "sliding":
      return svgUrl(`<rect x="12" y="10" width="96" height="70" fill="#eef6fb" stroke="#334155" stroke-width="3"/><line x1="60" y1="10" x2="60" y2="80" stroke="#334155" stroke-width="3"/>${arrow(30, 45, 52)}${arrow(90, 45, 68)}`);
    case "liftSlide":
      return svgUrl(`<rect x="12" y="10" width="96" height="70" fill="#eef6fb" stroke="#334155" stroke-width="3"/><line x1="60" y1="10" x2="60" y2="80" stroke="#334155" stroke-width="3"/><polyline points="30,62 30,40 50,40" stroke="#0f172a" stroke-width="2.4" fill="none"/><polygon points="50,36 57,40 50,44" fill="#0f172a"/><polygon points="26,46 30,38 34,46" fill="#0f172a"/>`);
    case "electric":
      return svgUrl(`<rect x="12" y="10" width="96" height="70" fill="#eef6fb" stroke="#334155" stroke-width="3"/><line x1="60" y1="10" x2="60" y2="80" stroke="#334155" stroke-width="3"/>${arrow(28, 58, 50)}<polygon points="34,18 24,36 32,36 27,50 42,30 34,30 39,18" fill="#f59e0b" stroke="#92400e" stroke-width="1"/>`);
  }
}

/** Cross-section of a glass build-up ("5+12A+5", "5+0.76PVB+5", "5+A+5+PVB+5"), outside on the right. */
export function glassSectionDiagram(composition: string, opts: { lowE?: boolean; argon?: boolean; frosted?: boolean } = {}): string {
  const tokens = composition.replace(/\s/g, "").split("+");
  type Layer = { kind: "glass" | "gap" | "pvb"; mm: number };
  const layers: Layer[] = tokens.map((t) => {
    if (/PVB/i.test(t)) return { kind: "pvb", mm: Math.max(1.5, Number.parseFloat(t) || 1) };
    if (/A$/i.test(t)) return { kind: "gap", mm: Number.parseFloat(t) || 12 };
    return { kind: "glass", mm: Number.parseFloat(t) || 5 };
  });
  const total = layers.reduce((s, l) => s + l.mm, 0) || 1;
  const width = 84;
  const scale = width / total;
  let x = 18;
  let body = "";
  let firstGlass = true;
  for (const l of layers) {
    const w = Math.max(l.kind === "pvb" ? 2 : 3, l.mm * scale);
    if (l.kind === "glass") {
      body += `<rect x="${x}" y="10" width="${w}" height="66" fill="${opts.frosted && firstGlass ? "#cbd5e1" : "#bae6fd"}" stroke="#0c4a6e" stroke-width="1"/>`;
      if (opts.lowE && firstGlass) body += `<line x1="${x + w}" y1="10" x2="${x + w}" y2="76" stroke="#16a34a" stroke-width="2.2"/>`;
      firstGlass = false;
    } else if (l.kind === "pvb") {
      body += `<rect x="${x}" y="10" width="${w}" height="66" fill="#fde68a" stroke="#a16207" stroke-width="0.8"/>`;
    } else {
      body += `<rect x="${x}" y="12" width="${w}" height="62" fill="${opts.argon ? "#ede9fe" : "#ffffff"}"/>`;
      body += `<rect x="${x}" y="70" width="${w}" height="6" fill="#64748b"/><rect x="${x}" y="10" width="${w}" height="6" fill="#64748b"/>`;
      if (opts.argon) body += `<text x="${x + w / 2}" y="47" font-size="9" text-anchor="middle" fill="#6d28d9" font-family="Arial">Ar</text>`;
    }
    x += w;
  }
  body += `<text x="60" y="88" font-size="8.5" text-anchor="middle" fill="#0f172a" font-family="Arial">${composition}</text>`;
  return svgUrl(body);
}

/** Insect screen that rolls sideways: the box stands on the left and the mesh is pulled to the right. */
function sideRoller(priceMark: string): string {
  const mesh = [
    ...Array.from({ length: 7 }, (_, i) => `<line x1="${29 + i * 6}" y1="8" x2="${29 + i * 6}" y2="82" stroke="#64748b" stroke-width="0.6"/>`),
    ...Array.from({ length: 11 }, (_, i) => `<line x1="23" y1="${14 + i * 6}" x2="69" y2="${14 + i * 6}" stroke="#64748b" stroke-width="0.6"/>`),
  ].join("");
  return svgUrl(
    `<rect x="14" y="8" width="92" height="74" fill="#eef6fb" stroke="#334155" stroke-width="3"/>${mesh}<rect x="11" y="5" width="12" height="80" rx="3" fill="#94a3b8" stroke="#334155" stroke-width="2"/><rect x="68" y="8" width="5" height="74" fill="#475569"/>` +
      `<line x1="77" y1="45" x2="92" y2="45" stroke="#0f172a" stroke-width="3"/><polygon points="101,45 91,39 91,51" fill="#0f172a"/>` +
      `<rect x="76" y="62" width="27" height="16" rx="4" fill="#0369a1"/><text x="89.5" y="74" font-size="11" font-weight="bold" text-anchor="middle" fill="#ffffff" font-family="Arial">${priceMark}</text>`
  );
}

const ICONS = {
  screen: svgUrl(
    `${FRAME()}${Array.from({ length: 9 }, (_, i) => `<line x1="${25 + (i + 1) * 7}" y1="8" x2="${25 + (i + 1) * 7}" y2="82" stroke="#64748b" stroke-width="0.6"/>`).join("")}${Array.from({ length: 9 }, (_, i) => `<line x1="25" y1="${8 + (i + 1) * 7.4}" x2="95" y2="${8 + (i + 1) * 7.4}" stroke="#64748b" stroke-width="0.6"/>`).join("")}`
  ),
  slidingScreen: svgUrl(
    `<rect x="12" y="10" width="96" height="70" fill="#eef6fb" stroke="#334155" stroke-width="3"/>${Array.from({ length: 7 }, (_, i) => `<line x1="${60 + (i + 1) * 6}" y1="10" x2="${60 + (i + 1) * 6}" y2="80" stroke="#64748b" stroke-width="0.6"/>`).join("")}${Array.from({ length: 10 }, (_, i) => `<line x1="60" y1="${10 + (i + 1) * 6.4}" x2="108" y2="${10 + (i + 1) * 6.4}" stroke="#64748b" stroke-width="0.6"/>`).join("")}<rect x="60" y="10" width="48" height="70" fill="none" stroke="#334155" stroke-width="3"/><line x1="54" y1="45" x2="30" y2="45" stroke="#0f172a" stroke-width="2.4"/><polygon points="22,45 31,40 31,50" fill="#0f172a"/>`
  ),
  folding: svgUrl(`${FRAME()}<polyline points="${Array.from({ length: 11 }, (_, i) => `${27 + i * 6.6},${i % 2 ? 10 : 80}`).join(" ")}" stroke="#64748b" stroke-width="1.2" fill="none"/>`),
  roller: svgUrl(`<rect x="25" y="4" width="70" height="12" rx="3" fill="#94a3b8" stroke="#334155" stroke-width="2"/>${FRAME(25, 16, 70, 66)}${Array.from({ length: 6 }, (_, i) => `<line x1="25" y1="${22 + i * 6}" x2="95" y2="${22 + i * 6}" stroke="#64748b" stroke-width="0.7"/>`).join("")}`),
  blinds: svgUrl(`${FRAME()}${Array.from({ length: 10 }, (_, i) => `<line x1="30" y1="${14 + i * 7}" x2="90" y2="${14 + i * 7}" stroke="#a16207" stroke-width="3" stroke-linecap="round"/>`).join("")}`),
  sideRollerM2: sideRoller("m²"),
  sideRollerUnit: sideRoller("× 1"),
  // The window with the sun outside: the fabric comes down in front of the glass, between two side rails.
  extBlind: svgUrl(
    `<rect width="120" height="90" fill="#f5efe6"/><rect x="36" y="16" width="70" height="66" fill="#dbeefa" stroke="#334155" stroke-width="2.5"/><line x1="71" y1="16" x2="71" y2="82" stroke="#334155" stroke-width="2.5"/>` +
      `<rect x="36" y="15" width="70" height="38" fill="#b8ab98"/>${Array.from({ length: 8 }, (_, i) => `<line x1="36" y1="${19 + i * 4.4}" x2="106" y2="${19 + i * 4.4}" stroke="#94866f" stroke-width="0.6"/>`).join("")}<rect x="35" y="52" width="72" height="4" rx="2" fill="#475569"/>` +
      `<rect x="32" y="5" width="78" height="11" rx="3" fill="#475569"/><rect x="32" y="16" width="4" height="67" fill="#475569"/><rect x="106" y="16" width="4" height="67" fill="#475569"/>` +
      `<line x1="71" y1="59" x2="71" y2="70" stroke="#0f172a" stroke-width="3"/><polygon points="71,78 65,69 77,69" fill="#0f172a"/>` +
      `<circle cx="13" cy="17" r="7" fill="#f59e0b"/><line x1="20" y1="22" x2="30" y2="29" stroke="#f59e0b" stroke-width="2.2"/><line x1="16" y1="26" x2="29" y2="40" stroke="#f59e0b" stroke-width="2.2"/><line x1="12" y1="27" x2="20" y2="43" stroke="#f59e0b" stroke-width="2.2"/>`
  ),
  motor: svgUrl(`<rect x="18" y="32" width="76" height="26" rx="13" fill="#e2e8f0" stroke="#334155" stroke-width="2.5"/><rect x="94" y="40" width="10" height="10" fill="#334155"/><polygon points="54,26 42,46 52,46 46,64 66,40 56,40 62,26" fill="#f59e0b" stroke="#92400e" stroke-width="1"/>`),
  handle: svgUrl(`<rect x="52" y="16" width="16" height="30" rx="4" fill="#cbd5e1" stroke="#334155" stroke-width="2"/><rect x="56" y="40" width="8" height="40" rx="4" fill="#475569"/>`),
  extra: svgUrl(`<circle cx="60" cy="45" r="28" fill="#f1f5f9" stroke="#334155" stroke-width="2.5"/><line x1="60" y1="31" x2="60" y2="59" stroke="#334155" stroke-width="4"/><line x1="46" y1="45" x2="74" y2="45" stroke="#334155" stroke-width="4"/>`),
};

// ---------- The catalog ----------

const review = (id: string, base: EklienPriceSource): { source: EklienPriceSource; review?: string } => {
  const note = eklienReviewNote(id);
  return note ? { source: base, review: note } : { source: base === "unconfirmed" ? "agreement" : base };
};

const LIFT_SLIDE_TEXT: Record<string, { brand: string; country?: string }> = {
  simingo: { brand: "Simingo" },
  truth: { brand: "Truth", country: "ארה״ב" },
  gu: { brand: "GU", country: "גרמניה" },
  roto: { brand: "Roto", country: "גרמניה" },
};

/** Every option with its current price; with `defaults`, the pictures uploaded in the settings. */
export function eklienOptions(defaults?: Pick<EklienDefaults, "images">): EklienOption[] {
  const out: EklienOption[] = [];
  const add = (o: Omit<EklienOption, "imageKind"> & { imageKind?: EklienImageKind }) => out.push({ imageKind: o.image ? o.imageKind ?? "photo" : "none", ...o });

  for (const s of EKLIEN_SERIES) {
    add({
      id: `series:${s.id}`,
      category: "series",
      nameHe: `${s.titleHe}`,
      model: `EKLIEN ${s.name}`,
      descriptionHe: SERIES_TEXT[s.id]?.description ?? s.titleHe,
      benefitHe: SERIES_TEXT[s.id]?.benefit ?? "",
      usd: eklienSeriesPriced(s) ? s.usdPerM2 : null,
      unit: "m2",
      series: [s.id],
      status: "required",
      ...(s.priceToConfirm ? { source: "unconfirmed" as const, review: "המחיר והמינימום לא אושרו על ידי הספק" } : { source: "price_list" as const }),
      image: SERIES_PHOTO[s.id],
      imageKind: "photo",
    });
  }

  // Mechanisms
  add({
    id: "mech:std-sliding",
    category: "mechanism",
    nameHe: "פרזול הזזה סטנדרטי",
    descriptionHe: "גלגלות, נעילה וידית ההזזה של הסדרה.",
    benefitHe: "הזזה שקטה וחלקה",
    usd: 0,
    unit: "unit",
    series: SLIDING,
    status: "included",
    source: "price_list",
    image: openingDiagram("sliding"),
    imageKind: "diagram",
  });
  for (const s of EKLIEN_SERIES.filter((x) => x.operableSash && !x.priceToConfirm)) {
    add({
      id: `mech:hopo-${s.id}`,
      category: "mechanism",
      nameHe: "כנף נפתחת לחלון — פרזול HOPO",
      model: "HOPO",
      descriptionHe: "פרזול ציר, נעילה וידית לכל כנף נפתחת בחלון. נכלל אוטומטית בכל כנף נפתחת.",
      benefitHe: "פתיחה ונעילה בטוחה לאוורור",
      usd: s.operableSash!.window,
      unit: "sash",
      series: [s.id],
      status: "required",
      source: "price_list",
      image: openingDiagram("casement"),
      imageKind: "diagram",
    });
    add({
      id: `mech:cmech-door-${s.id}`,
      category: "mechanism",
      nameHe: "כנף נפתחת לדלת — פרזול CMECH",
      model: "CMECH",
      descriptionHe: "פרזול ציר ונעילה רב־נקודתית לכל כנף נפתחת בדלת. נכלל אוטומטית בכל כנף דלת.",
      benefitHe: "דלת יציבה ונעולה היטב",
      usd: s.operableSash!.door,
      unit: "sash",
      series: [s.id],
      status: "required",
      source: "price_list",
      image: openingDiagram("door"),
      imageKind: "diagram",
    });
    const ttKey = `mech:tilt-turn-${s.id}`;
    add({
      id: `mech:tilt-turn-${s.id}`,
      category: "mechanism",
      nameHe: "דריי קיפ (Tilt & Turn)",
      descriptionHe: "מנגנון המאפשר לפתוח את החלון בהטיה לאוורור או בפתיחה מלאה כמו חלון ציר רגיל.",
      benefitHe: "אוורור בטוח גם כשאין איש בבית, וניקוי נוח",
      usd: s.tiltTurnUsd ?? null,
      unit: "sash",
      series: [s.id],
      status: "optional",
      ...(s.tiltTurnUsd == null ? review(ttKey, "unconfirmed") : { source: "agreement" as const }),
      image: "/series/eklien/TT/photo.jpg",
      imageKind: "photo",
    });
    if (s.cmechWindowUpgrade) {
      add({
        id: `mech:cmech-window-${s.id}`,
        category: "mechanism",
        nameHe: "שדרוג פרזול CMECH לחלון",
        model: "CMECH",
        descriptionHe: "פרזול מתקדם לכנף החלון במקום הפרזול הסטנדרטי.",
        benefitHe: "תפעול רך ונעילה חזקה יותר",
        usd: eklienExtraUsd("cmechWindow"),
        unit: "sash",
        series: [s.id],
        status: "optional",
        ...review("extra:cmechWindow", "quotation"),
        image: openingDiagram("tiltTurn"),
        imageKind: "diagram",
      });
    }
  }
  add({
    id: "mech:cmech-sliding",
    category: "mechanism",
    nameHe: "שדרוג פרזול CMECH לדלת הזזה",
    model: "CMECH",
    descriptionHe: "פרזול הזזה מתקדם לדלת במקום הפרזול הסטנדרטי.",
    benefitHe: "הזזה קלה ונעילה חזקה יותר",
    usd: eklienExtraUsd("cmechSlidingDoor"),
    unit: "door",
    series: SLIDING_DOORS,
    status: "optional",
    ...review("extra:cmechSlidingDoor", "quotation"),
    image: openingDiagram("sliding"),
    imageKind: "diagram",
  });

  // Lift & slide, motorized sliding
  for (const set of EKLIEN_LIFT_SLIDE_SETS) {
    const electric = set.id === "yihuijia-electric";
    const key = set.id.split("-")[0];
    const t = LIFT_SLIDE_TEXT[key];
    const twoSided = set.id.endsWith("-2");
    add({
      id: `ls:${set.id}`,
      category: "liftSlide",
      nameHe: electric ? "הזזה חשמלית לכנף אחת" : `הרם הזז ${t?.brand ?? ""}`.trim(),
      model: electric ? "Yihuijia" : `${t?.brand ?? set.name}${t?.country ? ` (${t.country})` : ""}`,
      descriptionHe: electric
        ? "מנוע הזזה חשמלי לכנף אחת: הכנף נפתחת ונסגרת בלחיצת כפתור."
        : `ערכת הרמה והזזה: סיבוב הידית מרים את הכנף מהאטמים, והיא נעה בקלות גם כשהיא כבדה. ${twoSided ? "ידית נעילה משני הצדדים." : "ידית מצד אחד וידית משיכה מהצד השני."}`,
      benefitHe: electric ? "נוחות מלאה לכנפיים גדולות וכבדות" : "כנף גדולה שזזה בקלות ונאטמת היטב כשהיא סגורה",
      usd: set.usd,
      unit: "set",
      series: SLIDING_DOORS,
      status: "optional",
      source: "agreement",
      image: openingDiagram(electric ? "electric" : "liftSlide"),
      imageKind: "diagram",
    });
  }

  // Glass
  const stdCompositions = [...new Set(EKLIEN_SERIES.map((s) => s.standardGlass).filter(Boolean))];
  for (const c of stdCompositions) {
    add({
      id: `glass:std-${c}`,
      category: "glass",
      nameHe: `זכוכית בידודית ${c}`,
      descriptionHe: `שתי שכבות זכוכית ומרווח אוויר אטום ביניהן (${c} מ״מ) — הזכוכית הכלולה בסדרה.`,
      benefitHe: "בידוד חום ורעש כבר במחיר הבסיס",
      usd: 0,
      unit: "m2",
      series: EKLIEN_SERIES.filter((s) => s.standardGlass === c).map((s) => s.id),
      status: "included",
      source: "price_list",
      image: glassSectionDiagram(c),
      imageKind: "diagram",
    });
  }
  const GLASS_TEXT: Record<string, { d: string; b: string }> = {
    "ig-9-18": { d: "זכוכית בידודית כפולה עם מרווח אוויר של 9–18 מ״מ.", b: "בידוד טוב לחלונות רגילים" },
    "ig-20-27": { d: "זכוכית בידודית כפולה עם מרווח אוויר רחב של 20–27 מ״מ.", b: "בידוד חום ורעש משופר" },
    "ig-6-12-6": { d: "זכוכית בידודית מזכוכיות עבות יותר (6 מ״מ).", b: "חוזק רב יותר בפתחים גדולים" },
    "ig-6-24-6": { d: "זכוכית בידודית מזכוכיות 6 מ״מ עם מרווח רחב.", b: "חוזק ובידוד יחד" },
    "ig-6-20-6": { d: "זכוכית בידודית מזכוכיות 6 מ״מ עם מרווח 20 מ״מ.", b: "חוזק ובידוד יחד" },
    triple: { d: "שלוש שכבות זכוכית ושני מרווחי אוויר.", b: "הבידוד התרמי והאקוסטי הגבוה ביותר" },
    composite: { d: "זכוכית בידודית שאחת משכבותיה רבודה (שתי זכוכיות עם שכבת PVB).", b: "בידוד יחד עם בטיחות — הזכוכית לא מתפזרת בשבר" },
    "lam-5": { d: "שתי זכוכיות 5 מ״מ מודבקות בשכבת PVB.", b: "בטיחות: בשבר הזכוכית נשארת במקום" },
    "lam-6": { d: "שתי זכוכיות 6 מ״מ מודבקות בשכבת PVB עבה.", b: "בטיחות והפחתת רעש" },
    "lam-8": { d: "שתי זכוכיות 8 מ״מ מודבקות בשכבת PVB עבה.", b: "בטיחות מרבית לפתחים גדולים ומעקות" },
  };
  for (const g of EKLIEN_GLASS) {
    add({
      id: `glass:${g.id}`,
      category: "glass",
      nameHe: `${g.group} ${g.name}`,
      descriptionHe: GLASS_TEXT[g.id]?.d ?? g.group,
      benefitHe: GLASS_TEXT[g.id]?.b ?? "",
      usd: g.usdPerM2,
      unit: "m2",
      series: ALL,
      status: "optional",
      ...(eklienReviewNote(`glass:${g.id}`) ? review(`glass:${g.id}`, "agreement") : review("glass:upgrade", "price_list")),
      image: glassSectionDiagram(g.name.replace(/[()]/g, "").replace(/(\d+)A–(\d+)A/, "$2A")),
      imageKind: "diagram",
    });
  }
  const OPT_TEXT: Record<string, { d: string; b: string }> = {
    lowE: { d: "ציפוי שקוף על הזכוכית שמחזיר את קרינת החום.", b: "בית קריר בקיץ וחם בחורף, חיסכון בחשמל" },
    argon: { d: "מילוי המרווח שבין הזכוכיות בגז ארגון במקום אוויר.", b: "שיפור נוסף בבידוד החום" },
    frosted: { d: "זכוכית חלבית בצד אחד: מעבירה אור ומסתירה את הנוף.", b: "פרטיות בחדרי רחצה ושירותים" },
  };
  for (const o of EKLIEN_GLASS_OPTIONS) {
    add({
      id: `gopt:${o.id}`,
      category: "glassOption",
      nameHe: o.name,
      descriptionHe: OPT_TEXT[o.id]?.d ?? o.name,
      benefitHe: OPT_TEXT[o.id]?.b ?? "",
      usd: o.usdPerM2,
      unit: "m2",
      series: ALL,
      status: "optional",
      source: "price_list",
      image: glassSectionDiagram("5+16A+5", { lowE: o.id === "lowE", argon: o.id === "argon", frosted: o.id === "frosted" }),
      imageKind: "diagram",
    });
  }

  // Screens
  for (const s of EKLIEN_SERIES) {
    if (!s.screen) continue;
    if (s.screen.included) {
      add({
        id: `screen:${s.id}`,
        category: "screen",
        nameHe: "רשת נגד חרקים",
        descriptionHe: `${s.screen.text} בסדרה ${s.name}.`,
        benefitHe: "אוויר צח בלי יתושים",
        usd: 0,
        unit: "unit",
        series: [s.id],
        status: "included",
        source: "price_list",
        image: ICONS.screen,
        imageKind: "diagram",
      });
      continue;
    }
    if (s.kind !== "casement" && s.screen.window != null) {
      const door = s.kind === "sliding_door";
      add({
        id: `screen:${s.id}`,
        category: "screen",
        nameHe: "רשת נגררת נגד חרקים",
        descriptionHe: door ? "רשת בכנף הזזה הנגררת לצד הדלת על מסילה." : "רשת מבד נירוסטה בכנף הזזה הנגררת לצד.",
        benefitHe: door ? "אוויר צח בלי יתושים, ומעבר נוח בהזזה קלה" : "רשת חזקה ועמידה לאורך שנים",
        usd: s.screen.window,
        unit: "unit",
        series: [s.id],
        status: "optional",
        ...(door ? review("screen:sliding-door", "unconfirmed") : { source: "price_list" as const }),
        image: ICONS.slidingScreen,
        imageKind: "diagram",
      });
    }
  }
  const awrScreen = findEklienSeries("AWR75")?.screen;
  add({
    id: "screen:awr-fixed",
    category: "screen",
    nameHe: "רשת נירוסטה קבועה לחלון ציר",
    descriptionHe: "רשת נירוסטה קבועה בצד הפנימי של החלון.",
    benefitHe: "החלון נפתח לאוורור והרשת נשארת במקום",
    usd: awrScreen?.window ?? null,
    unit: "unit",
    series: CASEMENT,
    status: "optional",
    source: "price_list",
    image: ICONS.screen,
    imageKind: "diagram",
  });
  add({
    id: "screen:awr-door-roller",
    category: "screen",
    nameHe: "רשת גלילה נסתרת לדלת",
    descriptionHe: "רשת הנגללת לתוך קופסה צרה במשקוף הדלת ונעלמת כשאין בה צורך.",
    benefitHe: "מעבר חופשי ורשת זמינה רק כשצריך",
    usd: awrScreen?.door ?? null,
    unit: "unit",
    series: CASEMENT,
    status: "optional",
    source: "price_list",
    image: ICONS.roller,
    imageKind: "diagram",
  });
  add({
    id: "screen:folding",
    category: "screen",
    nameHe: "רשת מתקפלת (פליסה)",
    descriptionHe: "רשת קפלים הנפתחת לצד, מתאימה לפתחים רחבים ולדלתות.",
    benefitHe: "רשת לפתח רחב שנאספת לצד בקלות",
    usd: eklienExtraUsd("foldingMesh"),
    unit: "m2",
    series: ALL,
    status: "optional",
    source: "agreement",
    image: ICONS.folding,
    imageKind: "diagram",
  });
  add({
    id: "screen:retract-m2",
    category: "screen",
    nameHe: "רשת נגללת לצד — מחיר לפי גודל",
    descriptionHe: "רשת נגד יתושים שנמשכת משמאל לימין ונאספת לקופסה בצד. המחיר לפי שטח החלון.",
    benefitHe: "רשת שנעלמת לצד כשאינה בשימוש",
    usd: eklienExtraUsd("retractM2"),
    unit: "m2",
    series: ALL,
    status: "optional",
    ...review("extra:retractM2", "unconfirmed"),
    image: ICONS.sideRollerM2,
    imageKind: "diagram",
  });
  add({
    id: "screen:retract-unit",
    category: "screen",
    nameHe: "רשת נגללת לצד — מחיר קבוע",
    descriptionHe: "רשת נגד יתושים שנמשכת משמאל לימין ונאספת לקופסה בצד. מחיר אחד לחלון, בכל גודל.",
    benefitHe: "רשת שנעלמת לצד כשאינה בשימוש",
    usd: eklienExtraUsd("retractUnit"),
    unit: "unit",
    series: ALL,
    status: "optional",
    ...review("extra:retractUnit", "unconfirmed"),
    image: ICONS.sideRollerUnit,
    imageKind: "diagram",
  });

  // Blinds, shading, motors
  add({
    id: "blinds:integrated",
    category: "blinds",
    nameHe: "צילון משולב בין הזכוכיות",
    descriptionHe: "תריס רפפות דק בתוך הזכוכית הבידודית, מופעל בשליטה מגנטית או בשלט. לא דורש ניקוי. גוונים: לבן, אפור, חום, זהב, כסף ושחור.",
    benefitHe: "הצללה ופרטיות בלי אבק ובלי וילונות",
    usd: EKLIEN_BLINDS.usdPerM2,
    unit: "m2",
    series: ALL,
    status: "optional",
    source: "agreement",
    image: ICONS.blinds,
    imageKind: "diagram",
  });
  add({
    id: "motor:blinds",
    category: "motor",
    nameHe: "מנוע נטען לצילון המשולב",
    descriptionHe: "מנוע 12V נטען ב-USB-C לצילון שבין הזכוכיות, עם שלט; טעינה מחזיקה כחצי שנה.",
    benefitHe: "פתיחה וסגירה של הצילון בלחיצת כפתור",
    usd: eklienExtraUsd("blindsMotor"),
    unit: "unit",
    series: ALL,
    status: "optional",
    ...review("extra:blindsMotor", "quotation"),
    image: ICONS.motor,
    imageKind: "diagram",
  });
  add({
    id: "shade:ext-blind",
    category: "shading",
    nameHe: "מסך הצללה חיצוני מבד",
    descriptionHe: "בד פוליאסטר שיורד מלמעלה בצד החיצוני של הזכוכית, בין שתי מסילות, ועמיד ברוח. מיועד לשמש ולחום, ואינו רשת נגד יתושים או תריס.",
    benefitHe: "חוסם את השמש לפני שהיא מגיעה לזכוכית",
    usd: eklienExtraUsd("extBlind"),
    unit: "m2",
    series: ALL,
    status: "optional",
    source: "agreement",
    image: ICONS.extBlind,
    imageKind: "diagram",
  });
  add({
    id: "motor:ext-blind",
    category: "motor",
    nameHe: "הפעלה חשמלית למסך החיצוני",
    descriptionHe: "מנוע חשמלי למסך ההצללה החיצוני.",
    benefitHe: "המסך נפתח ונסגר בלחיצת כפתור",
    usd: eklienExtraUsd("extBlindMotor"),
    unit: "unit",
    series: ALL,
    status: "optional",
    source: "agreement",
    image: ICONS.motor,
    imageKind: "diagram",
  });

  // Typed in the settings (handles, special accessories…)
  for (const c of EKLIEN_CUSTOM_OPTIONS) {
    add({
      id: c.id,
      category: c.category,
      nameHe: c.nameHe,
      ...(c.model ? { model: c.model } : {}),
      descriptionHe: c.descriptionHe,
      benefitHe: c.benefitHe,
      usd: c.usd,
      unit: c.unit,
      series: c.series.length ? c.series : ALL,
      status: c.status,
      source: "custom",
      ...(c.confirmed || !c.usd ? {} : { review: "מחיר שנוסף בהגדרות ולא אושר כמחירון ספק" }),
      image: c.category === "handle" ? ICONS.handle : ICONS.extra,
      imageKind: "diagram",
      custom: true,
    });
  }

  // Pictures uploaded in the settings replace the diagram or photo.
  const uploaded = defaults?.images ?? {};
  return out.map((o) => (uploaded[o.id] ? { ...o, image: uploaded[o.id], imageKind: "uploaded" as const } : o));
}

export function findEklienOption(id: string, defaults?: Pick<EklienDefaults, "images">): EklienOption | undefined {
  return eklienOptions(defaults).find((o) => o.id === id);
}

/** Options that apply to a series (the picker offers nothing else). */
export function eklienOptionsForSeries(seriesId: string, defaults?: Pick<EklienDefaults, "images">): EklienOption[] {
  return eklienOptions(defaults).filter((o) => o.series.includes(seriesId));
}

// ---------- What a line has chosen ----------

/** The option ids a line's EKLIEN configuration stands for (what the customer gets, in catalog order). */
export function eklienSelectedOptionIds(cfg: EklienLineConfig): string[] {
  const series = findEklienSeries(cfg.seriesId);
  if (!series) return [];
  const ids = [`series:${series.id}`];
  if (series.kind === "casement") {
    if (cfg.operableSashes > 0) {
      if (cfg.product === "door") ids.push(`mech:cmech-door-${series.id}`);
      else {
        ids.push(`mech:hopo-${series.id}`);
        if (cfg.tiltTurn) ids.push(`mech:tilt-turn-${series.id}`);
        if (cfg.cmech && series.cmechWindowUpgrade) ids.push(`mech:cmech-window-${series.id}`);
      }
    }
  } else {
    if (cfg.liftSlide && cfg.liftSlideSet) ids.push(`ls:${cfg.liftSlideSet}`);
    else ids.push("mech:std-sliding");
    if (cfg.cmech && series.kind === "sliding_door") ids.push("mech:cmech-sliding");
  }
  ids.push(cfg.glassId === "standard" ? `glass:std-${series.standardGlass}` : `glass:${cfg.glassId}`);
  for (const o of cfg.glassOptions) ids.push(`gopt:${o}`);
  if (cfg.handleId) ids.push(cfg.handleId);
  if (series.screen?.included) {
    if (hasIncludedScreen(series, cfg)) ids.push(`screen:${series.id}`);
  }
  else if (cfg.screens > 0 && series.screen) ids.push(series.kind === "casement" ? (cfg.product === "door" ? "screen:awr-door-roller" : "screen:awr-fixed") : `screen:${series.id}`);
  if (cfg.foldingMesh) ids.push("screen:folding");
  if (cfg.retractableScreen) ids.push(cfg.retractableScreen === "m2" ? "screen:retract-m2" : "screen:retract-unit");
  if (cfg.blinds) {
    ids.push("blinds:integrated");
    if ((cfg.blindsMotors ?? 0) > 0) ids.push("motor:blinds");
  }
  if (cfg.extBlind) {
    ids.push("shade:ext-blind");
    if (cfg.extBlindMotor) ids.push("motor:ext-blind");
  }
  for (const [id, n] of Object.entries(cfg.custom ?? {})) if (n > 0 && id !== cfg.handleId) ids.push(id);
  return [...new Set(ids)];
}

/** "W-13", or "פריט 3" when the window has no number. */
export function windowLabel(item: Pick<LineItem, "configuration">, index: number): string {
  return item.configuration?.reference?.trim() || `פריט ${index + 1}`;
}

/** "W-04, W-05, W-06, W-09" as "W-04 – W-06, W-09": a long quotation stays readable. */
export function compactLabels(labels: string[]): string {
  const parse = (l: string) => /^(.*?)(\d+)$/.exec(l);
  const out: string[] = [];
  for (let i = 0; i < labels.length; ) {
    let j = i;
    for (; j + 1 < labels.length; j++) {
      const a = parse(labels[j]);
      const b = parse(labels[j + 1]);
      if (!a || !b || a[1] !== b[1] || Number(b[2]) !== Number(a[2]) + 1) break;
    }
    if (j - i >= 2) out.push(`${labels[i]} – ${labels[j]}`);
    else out.push(...labels.slice(i, j + 1));
    i = j + 1;
  }
  return out.join(", ");
}

// ---------- Customer catalog ----------

export type EklienCatalogSettings = {
  /** "קטלוג המוצרים שלך" at the end of the quotation. */
  catalog: boolean;
  /** "אפשרויות שדרוג" after the catalog (never part of the total). */
  upgrades: boolean;
  /** Upgrades the estimator removed from this quotation. */
  hiddenUpgrades: string[];
};

export function normalizeEklienCatalogSettings(raw: unknown): EklienCatalogSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<EklienCatalogSettings>;
  return {
    catalog: r.catalog !== false,
    upgrades: r.upgrades !== false,
    hiddenUpgrades: Array.isArray(r.hiddenUpgrades) ? r.hiddenUpgrades.filter((x): x is string => typeof x === "string") : [],
  };
}

/** One entry of the customer's catalog: no supplier price, no markup. */
export type CustomerCatalogEntry = {
  id: string;
  category: EklienOptionCategory;
  categoryLabel: string;
  name: string;
  model?: string;
  description: string;
  benefit: string;
  image?: string;
  /** Windows the item is in ("W-13", "פריט 3"). */
  windows: string[];
  /** Upgrades only: the selling price per unit ("₪1,240 לכנף"), or "ללא תוספת". */
  price?: string;
};

const ORDER: EklienOptionCategory[] = ["series", "mechanism", "liftSlide", "handle", "glass", "glassOption", "screen", "blinds", "shading", "motor", "extra"];

/**
 * "קטלוג המוצרים שלך": every option chosen in the quotation's EKLIEN windows, once, with the windows it is in; and
 * "אפשרויות שדרוג": compatible options not chosen, with the customer's price (₪ with the markup set on the line). Upgrades leave
 * out prices that are not confirmed supplier rates, and options the estimator hid.
 */
export function eklienCustomerCatalog(
  items: Pick<LineItem, "eklien" | "configuration">[],
  defaults: Pick<EklienDefaults, "usdToIls" | "markupPercent" | "images" | "hiddenUpgrades">,
  settings?: Pick<EklienCatalogSettings, "hiddenUpgrades">
): { entries: CustomerCatalogEntry[]; upgrades: CustomerCatalogEntry[] } {
  const options = eklienOptions(defaults);
  const byId = new Map(options.map((o) => [o.id, o]));
  const chosen = new Map<string, string[]>();
  const candidates = new Map<string, string[]>();
  /** Series of the first window an upgrade is offered for (glass is priced as the difference from its glass). */
  const candidateSeries = new Map<string, string>();
  /** Rate and markup of that window: the upgrade is priced with the percentage set on the quotation line. */
  const candidatePricing = new Map<string, Pick<EklienDefaults, "usdToIls" | "markupPercent">>();
  items.forEach((item, index) => {
    const cfg = item.eklien;
    if (!cfg) return;
    const label = windowLabel(item, index);
    const selected = eklienSelectedOptionIds(cfg);
    for (const id of selected) chosen.set(id, [...(chosen.get(id) ?? []), label]);
    for (const id of upgradeCandidates(cfg)) {
      if (selected.includes(id)) continue;
      candidates.set(id, [...(candidates.get(id) ?? []), label]);
      if (!candidateSeries.has(id)) candidateSeries.set(id, cfg.seriesId);
      if (!candidatePricing.has(id)) {
        candidatePricing.set(id, {
          usdToIls: cfg.usdToIls > 0 ? cfg.usdToIls : defaults.usdToIls,
          markupPercent: Number.isFinite(cfg.markupPercent) ? cfg.markupPercent : defaults.markupPercent,
        });
      }
    }
  });
  const entry = (id: string, windows: string[], price?: string): CustomerCatalogEntry | undefined => {
    const o = byId.get(id);
    if (!o) return undefined;
    return {
      id,
      category: o.category,
      categoryLabel: EKLIEN_CATEGORY_LABELS[o.category],
      name: o.nameHe,
      ...(o.model ? { model: o.model } : {}),
      description: o.descriptionHe,
      benefit: o.benefitHe,
      ...(o.image ? { image: o.image } : {}),
      windows: [...new Set(windows)],
      ...(price ? { price } : {}),
    };
  };
  const sortKey = (e: CustomerCatalogEntry) => ORDER.indexOf(e.category);
  const entries = [...chosen].map(([id, w]) => entry(id, w)).filter((e): e is CustomerCatalogEntry => Boolean(e));
  const hidden = new Set([...(defaults.hiddenUpgrades ?? []), ...(settings?.hiddenUpgrades ?? [])]);
  const upgrades = [...candidates]
    .filter(([id]) => !chosen.has(id) && !hidden.has(id))
    .map(([id, w]) => {
      const o = byId.get(id);
      // A price that is not a confirmed supplier rate is never offered to the customer.
      if (!o || o.review || o.usd == null) return undefined;
      const series = findEklienSeries(candidateSeries.get(id));
      const usd = o.category === "glass" && series ? glassUpgradeUsd(series, id.slice("glass:".length)) : o.usd;
      return entry(id, w, usd === 0 ? "ללא תוספת" : `₪${eklienSellIls(usd, candidatePricing.get(id) ?? defaults).toLocaleString("he-IL")} ${EKLIEN_UNIT_LABELS[o.unit]}`);
    })
    .filter((e): e is CustomerCatalogEntry => Boolean(e));
  return { entries: entries.sort((a, b) => sortKey(a) - sortKey(b)), upgrades: upgrades.sort((a, b) => sortKey(a) - sortKey(b)) };
}

/** One explanation of the customer's guide ("המערכות שבחרתם"): only about what this quotation has, and no prices. */
export type CustomerGuideBlock = { title: string; text: string; image?: string; facts: { label: string; value: string }[] };

/** The customer catalog's explanations of the systems, glass, screens and blinds that are in the quotation. */
export function eklienCustomerGuide(items: Pick<LineItem, "eklien" | "configuration">[]): CustomerGuideBlock[] {
  const cfgs = items.flatMap((item, index) => (item.eklien && findEklienSeries(item.eklien.seriesId) ? [{ cfg: item.eklien, series: findEklienSeries(item.eklien.seriesId)!, label: windowLabel(item, index) }] : []));
  const photo = (name: string) => `/series/eklien/gallery/${name}.jpg`;
  const out: CustomerGuideBlock[] = [];
  const seriesFacts = (kind: EklienSeries["kind"]) =>
    [...new Set(cfgs.filter((c) => c.series.kind === kind).map((c) => c.series))].map((s) => {
      const own = cfgs.filter((c) => c.series === s);
      return {
        label: s.name,
        value: [
          s.tracks ? `${s.tracks} מסילות` : "",
          s.standardGlass ? `זיגוג רגיל ${s.standardGlass}` : "",
          s.id === "AWR75" ? "נתק תרמי 34 מ״מ" : s.id === "AWR88" ? "נתק תרמי 44 מ״מ, כנף ומסגרת באותו מישור" : "",
          s.screen?.included && own.some((c) => hasIncludedScreen(s, c.cfg)) ? "רשת על המסילה השלישית, כלולה במחיר" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
  const has = (kind: EklienSeries["kind"]) => cfgs.some((c) => c.series.kind === kind);
  if (has("sliding_window"))
    out.push({ title: "חלונות הזזה", image: photo("living-sliding"), text: "הכנפיים נעות הצידה לאורך המסילות, והשטח מול החלון נשאר פנוי. רוחב המעבר הפנוי תלוי במספר הכנפיים ובאופן שבו הן נאספות זו לצד זו.", facts: seriesFacts("sliding_window") });
  if (has("sliding_door")) {
    const lift = cfgs.some((c) => c.series.kind === "sliding_door" && c.cfg.liftSlide);
    out.push({
      title: lift ? "דלתות הזזה והרם־הזז" : "דלתות הזזה",
      image: photo(lift ? "panorama-lift" : "patio-sliding"),
      text: `דלת הזזה פותחת יציאה רחבה לגינה או למרפסת בלי כנף שנפתחת אל החדר.${lift ? " בהרם־הזז סיבוב הידית מרים את הכנף מעל האטמים והיא נעה על המסילה. הפתרון מתאים במיוחד לכנפיים כבדות." : ""}`,
      facts: seriesFacts("sliding_door"),
    });
  }
  if (has("casement")) {
    const tilt = cfgs.some((c) => c.series.kind === "casement" && c.cfg.product === "window" && c.cfg.operableSashes > 0 && c.cfg.tiltTurn);
    out.push({
      title: "חלונות ציר, דריי קיפ וקבועים",
      image: photo("bedroom-window"),
      text: `באותה מסגרת אפשר לשלב אזורים קבועים וכנפיים נפתחות.${tilt ? " בדריי קיפ אותה כנף נפתחת לרווחה, או נוטה מעט בחלק העליון לאוורור." : " בפתיחת ציר הכנף נפתחת הצידה אל החדר."}`,
      facts: seriesFacts("casement"),
    });
  }
  if (cfgs.length) {
    const used = (id: EklienGlassOptionId) => cfgs.some((c) => c.cfg.glassOptions.includes(id));
    const laminated = cfgs.some((c) => /PVB/i.test(c.cfg.glassId === "standard" ? c.series.standardGlass : EKLIEN_GLASS.find((g) => g.id === c.cfg.glassId)?.name ?? ""));
    out.push({
      title: "הזכוכית",
      text: "הסימון 5+16A+5 מתאר שני לוחות זכוכית בעובי 5 מ״מ כל אחד, וביניהם מרווח של 16 מ״מ. הרכב הזכוכית משפיע על מעבר החום, על הפרטיות ועל המראה.",
      facts: [
        ...(used("lowE") ? [{ label: "ציפוי Low-E", value: "מצמצם מעבר חום דרך הזכוכית" }] : []),
        ...(used("argon") ? [{ label: "מילוי ארגון", value: "משפר את הבידוד שבין הלוחות" }] : []),
        ...(used("frosted") ? [{ label: "זכוכית חלבית", value: "שומרת על פרטיות ומכניסה אור" }] : []),
        ...(laminated ? [{ label: "זכוכית רבודה", value: "שכבת PVB מחברת בין הלוחות ומסייעת להחזיק את שברי הזכוכית במקרה של שבר" }] : []),
      ],
    });
  }
  const blinds = cfgs.filter((c) => c.cfg.blinds);
  if (blinds.length) {
    const motor = blinds.some((c) => (c.cfg.blindsMotors ?? 0) > 0);
    const colors = [...new Set(blinds.map((c) => c.cfg.blindsColor).filter((x): x is string => Boolean(x)))];
    out.push({
      title: "צילון בין לוחות הזכוכית",
      text: `הרפפות נמצאות בתוך הזכוכית הבידודית ומאפשרות לווסת אור ופרטיות.${motor ? " כל יחידת זכוכית ממונעת מצוידת במנוע משלה ומופעלת בשלט. סוללת 12V נטענת בחיבור USB-C. לפי היצרן, טעינה מספיקה לכחצי שנה, בהתאם לשימוש." : ""}`,
      facts: [{ label: "גוון הרפפות", value: colors.length ? colors.join(", ") : `לבחירה: ${EKLIEN_BLIND_COLORS.join(", ")}` }],
    });
  }
  if (cfgs.some((c) => c.cfg.extBlind)) out.push({ title: "מסך הצללה חיצוני", text: "המסך עשוי בד פוליאסטר עמיד לרוח, יורד מלמעלה מחוץ לזכוכית וחוסם את השמש. אפשר להוסיף לו הפעלה חשמלית.", facts: [] });
  return out;
}

/** Compatible upgrades for a line (things that make sense to offer on top of what it has). */
function upgradeCandidates(cfg: EklienLineConfig): string[] {
  const series = findEklienSeries(cfg.seriesId);
  if (!series || series.priceToConfirm) return [];
  const out: string[] = ["gopt:lowE", "gopt:argon", "glass:triple"];
  if (series.kind === "casement") {
    if (cfg.product === "window" && cfg.operableSashes > 0) {
      out.push(`mech:tilt-turn-${series.id}`);
      if (series.cmechWindowUpgrade) out.push(`mech:cmech-window-${series.id}`);
      if (!cfg.screens) out.push("screen:awr-fixed");
    }
    if (cfg.product === "door" && !cfg.screens) out.push("screen:awr-door-roller");
  } else if (series.kind === "sliding_door") {
    if (!cfg.liftSlide) out.push("ls:gu-1", "ls:roto-1", "ls:yihuijia-electric");
    out.push("mech:cmech-sliding", "screen:folding");
  } else if (!series.screen?.included && !cfg.screens) out.push(`screen:${series.id}`);
  if (!cfg.blinds) out.push("blinds:integrated");
  else if (!(cfg.blindsMotors ?? 0)) out.push("motor:blinds");
  return out;
}

/** Minimum chargeable area text for the picker ("מינ׳ 2.3 מ״ר לכנף"). */
export function eklienMinimumText(series: EklienSeries, product: "window" | "door"): string {
  return series.kind === "casement" ? `מינימום ${CASEMENT_MIN_M2[product]} מ״ר ל${product === "door" ? "דלת" : "חלון"}` : `מינימום ${series.minM2PerPanel} מ״ר לכנף`;
}

/** Customer price per m² of glass above the standard one (the calculator's rule), for the picker. */
export function glassUpgradeUsd(series: EklienSeries, glassId: string): number {
  const g = EKLIEN_GLASS.find((x) => x.id === glassId);
  return g ? Math.max(0, g.usdPerM2 - standardGlassPrice(series)) : 0;
}

// ---------- Supplier specification (approved selections, for the supplier request) ----------

const BLIND_COLOR_EN: Record<string, string> = { לבן: "white", אפור: "grey", חום: "brown", זהב: "gold", כסף: "silver", שחור: "black" };
const GLASS_OPTION_EN: Record<string, string> = { lowE: "Low-E", argon: "Argon 95%", frosted: "Frosted (one side)" };

/**
 * The approved EKLIEN selections of one window in the supplier's words (English model names): series, product,
 * sashes, glass, hardware brand, mechanism, handle, screens, blinds and motors. Exactly what the customer approved;
 * no prices.
 */
export function eklienSupplierSpec(cfg: EklienLineConfig): string {
  const series = findEklienSeries(cfg.seriesId);
  if (!series) return "";
  const parts: string[] = [`EKLIEN ${series.name}`];
  if (series.kind === "casement") {
    parts.push(cfg.product === "door" ? "Casement door" : cfg.operableSashes === 0 ? "Fixed window" : "Casement window");
    if (cfg.operableSashes > 0) {
      parts.push(`${cfg.operableSashes} operable sash${cfg.operableSashes > 1 ? "es" : ""}`);
      parts.push(cfg.product === "door" ? "CMECH door hardware" : `${cfg.tiltTurn ? "Tilt & Turn" : "Side-hung"}, ${cfg.cmech ? "CMECH premium hardware" : "HOPO hardware"}`);
    }
  } else {
    parts.push(`${series.kind === "sliding_door" ? "Sliding door" : "Sliding window"}, ${cfg.panels} panels`);
    const liftCount = Math.max(1, Math.floor(cfg.liftSlideCount ?? 1));
    if (series.tracks) parts.push(`${series.tracks} tracks, glass on ${glassTracksOf(series, cfg)}`);
    if (cfg.liftSlide) {
      const set = EKLIEN_LIFT_SLIDE_SETS.find((x) => x.id === cfg.liftSlideSet);
      if (set?.id === "yihuijia-electric") parts.push(`Electric sliding system Yihuijia (${liftCount} sash${liftCount > 1 ? "es" : ""})`);
      else if (set) parts.push(`Lift & Slide ${set.id.split("-")[0].toUpperCase()} — ${set.id.endsWith("-2") ? "double-sided locking handle" : "one-sided handle + pull handle"}${liftCount > 1 ? ` × ${liftCount} sets` : ""}`);
      else parts.push("Lift & Slide (set to confirm)");
    } else parts.push("Standard sliding hardware");
    if (cfg.cmech && series.kind === "sliding_door") parts.push("CMECH sliding hardware upgrade");
  }
  const glass = cfg.blinds && cfg.blindsGlass ? `${cfg.blindsGlass} (blinds)` : cfg.glassId === "standard" ? series.standardGlass || "to confirm" : EKLIEN_GLASS.find((g) => g.id === cfg.glassId)?.name ?? series.standardGlass;
  parts.push(`Glass ${glass}${cfg.glassOptions.length ? ` + ${cfg.glassOptions.map((o) => GLASS_OPTION_EN[o] ?? o).join(" + ")}` : ""}${cfg.uv ? " + UV protection (confirm price)" : ""}`);
  const handle = cfg.handleId ? EKLIEN_CUSTOM_OPTIONS.find((o) => o.id === cfg.handleId) : undefined;
  parts.push(handle ? `Handle: ${handle.model || handle.nameHe}` : "Standard handle");
  if (series.screen?.included) parts.push(hasIncludedScreen(series, cfg) ? "Insect screen on the free track (included)" : "No sliding insect screen");
  else if (cfg.screens > 0) parts.push(`${cfg.screens} × ${series.kind === "casement" ? (cfg.product === "door" ? "concealed roller door screen" : "fixed stainless screen") : series.kind === "sliding_door" ? "sliding insect screen (confirm price for this door size)" : "sliding stainless screen"}`);
  if (cfg.foldingMesh) parts.push("Folding (pleated) mesh");
  if (cfg.retractableScreen) parts.push(`Retractable screen (${cfg.retractableScreen === "m2" ? "per-m² model" : "per-unit model"} — confirm model)`);
  if (cfg.blinds) parts.push(`Integrated blinds${cfg.blindsColor ? ` (${BLIND_COLOR_EN[cfg.blindsColor] ?? cfg.blindsColor})` : ""}${(cfg.blindsMotors ?? 0) > 0 ? ` with ${cfg.blindsMotors} rechargeable motor${(cfg.blindsMotors ?? 0) > 1 ? "s" : ""}` : " (manual)"}`);
  if (cfg.extBlind) parts.push(`External windproof roller screen (polyester fabric)${cfg.extBlindMotor ? " with motor" : ""}`);
  for (const [id, n] of Object.entries(cfg.custom ?? {})) {
    const o = EKLIEN_CUSTOM_OPTIONS.find((x) => x.id === id);
    if (o && n > 0 && id !== cfg.handleId) parts.push(`${o.model || o.nameHe}${n > 1 ? ` × ${n}` : ""}`);
  }
  return parts.join(" · ");
}
