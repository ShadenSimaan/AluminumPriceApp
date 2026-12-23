// Structured description of a price profile (פרופיל במחירון): company, series, product type, what the
// price includes, and its link to the production catalog (cutting templates). The price profile name
// used to carry all of this as free text ("7500 -7300 זכוכית עם תריס 1200"); this module reads such a
// name into fields once, writes a consistent name back, and keeps the original text for restore.
import type { Profile } from "../types";
import { ALUMIL_ID, EKLEIN_ID, KLIL_ID } from "./manufacturers";
import { eklienSeriesInText } from "./eklienCatalog";

export type ProductCategory =
  | "window"
  | "door"
  | "window_door"
  | "fixed"
  | "entrance_door"
  | "pergola"
  | "railing"
  | "shutter_box"
  | "service"
  | "other";

/** How the system opens. */
export type OpeningSystem = "sliding" | "lift_slide" | "casement" | "tilt_turn" | "top_hung" | "fixed";

/** none = no shutter; roller = roller shutter with light slats (תריס אור); louver_1200 = Kalil 1200 sliding louver. */
export type ShutterKind = "none" | "roller" | "louver_1200" | "louver" | "unspecified";

export type ProfileSpec = {
  category: ProductCategory;
  /** Main series as sold, e.g. "7300", "M9660", "S350". */
  series?: string;
  /** Second series named together with the main one ("7500/7300", "5500/4500"). */
  altSeries?: string;
  opening?: OpeningSystem;
  glass: boolean;
  screen: boolean;
  shutter: ShutterKind;
  /** The price includes an external shutter box (ארגז). */
  shutterBox: boolean;
  /** Glazing build-up when the profile fixes it, e.g. "בטחון 4+4", "בידודית 5+6+5". */
  glazing?: string;
  /** Other configuration words: "קבוע תחתון", "3 נתיבים", "מונובלוק 30", "סמוי", "כנף אחת"… */
  extras: string[];
  /** Link to the production catalog (cutting + glass formulas). */
  production: {
    /** Series in the production catalog whose templates this profile is built from. */
    series?: string;
    /** Templates allowed for this profile; the production page picks among them by sash count. */
    templateIds: string[];
  };
  /** Free notes about the analysis (series correction, duplicate, missing data). */
  notes: string[];
  /** The original name was only a series number; the name does not claim what the price includes. */
  seriesOnly?: boolean;
  /** The user confirmed or edited the fields; automatic re-analysis no longer overwrites them. */
  confirmed?: boolean;
};

export type SeriesInfo = {
  code: string;
  manufacturerId: string;
  opening: OpeningSystem;
  family?: string;
  /** What the series makes. */
  makes: ("window" | "door" | "fixed")[];
  /** Other ways the series is written in price lists. */
  aliases?: string[];
};

/** Window/door series sold in the business, with the company and opening system of each. */
export const SERIES_INFO: SeriesInfo[] = [
  { code: "1600", manufacturerId: KLIL_ID, opening: "sliding", family: "באוהאוס", makes: ["window"] },
  { code: "1700", manufacturerId: KLIL_ID, opening: "sliding", family: "בלגי", makes: ["window"] },
  { code: "2000", manufacturerId: KLIL_ID, opening: "casement", makes: ["door", "fixed"] },
  { code: "2600", manufacturerId: KLIL_ID, opening: "lift_slide", family: "באוהאוס", makes: ["door"] },
  { code: "4300", manufacturerId: KLIL_ID, opening: "casement", family: "בלגי", makes: ["window", "door", "fixed"] },
  { code: "4400", manufacturerId: KLIL_ID, opening: "casement", family: "בייסיק", makes: ["window", "door", "fixed"] },
  { code: "4500", manufacturerId: KLIL_ID, opening: "casement", family: "בייסיק", makes: ["window", "door", "fixed"] },
  { code: "4900", manufacturerId: KLIL_ID, opening: "casement", makes: ["door", "fixed"] },
  { code: "5500", manufacturerId: KLIL_ID, opening: "casement", family: "בייסיק", makes: ["window", "door"], aliases: ["5500D"] },
  { code: "5600", manufacturerId: KLIL_ID, opening: "casement", family: "באוהאוס", makes: ["window", "door", "fixed"] },
  { code: "7000", manufacturerId: KLIL_ID, opening: "sliding", makes: ["window", "door"] },
  { code: "7300", manufacturerId: KLIL_ID, opening: "sliding", family: "בלגי", makes: ["window", "door"] },
  { code: "7500", manufacturerId: KLIL_ID, opening: "sliding", family: "בייסיק", makes: ["window", "door"] },
  { code: "7600", manufacturerId: KLIL_ID, opening: "sliding", family: "באוהאוס", makes: ["window", "door"] },
  { code: "7800", manufacturerId: KLIL_ID, opening: "sliding", makes: ["window", "door"] },
  { code: "9000", manufacturerId: KLIL_ID, opening: "sliding", family: "בייסיק", makes: ["window", "door"] },
  { code: "9200", manufacturerId: KLIL_ID, opening: "sliding", family: "בייסיק", makes: ["window", "door"] },
  { code: "S350", manufacturerId: ALUMIL_ID, opening: "sliding", family: "SMARTIA", makes: ["window", "door"], aliases: ["350"] },
  { code: "S560", manufacturerId: ALUMIL_ID, opening: "lift_slide", family: "SMARTIA", makes: ["door", "window"], aliases: ["560"] },
  // Price lists often write the Alumil hinged system as 9960; the system is SMARTIA M9660.
  { code: "M9660", manufacturerId: ALUMIL_ID, opening: "tilt_turn", family: "SMARTIA", makes: ["window", "door", "fixed"], aliases: ["9660", "9960", "M9960"] },
  { code: "MD9660", manufacturerId: ALUMIL_ID, opening: "casement", family: "SMARTIA", makes: ["door"] },
];

/** Production catalog series name for a sales series (Alumin-Packer writes S350 as "s350"). */
const PRODUCTION_SERIES_ALIAS: Record<string, string> = { S350: "s350", "9200": "9000" };

export function seriesInfo(code: string | undefined): SeriesInfo | undefined {
  return code ? SERIES_INFO.find((s) => s.code === code) : undefined;
}

/** Shutter model numbers that look like series codes. */
const NOT_SERIES = new Set(["1200", "1300"]);

/** Series codes named in a text, in order, with the alias that was written. */
export function findSeriesCodes(text: string): { code: string; written: string }[] {
  const out: { code: string; written: string }[] = [];
  for (const m of text.matchAll(/(?:^|[^0-9A-Za-z])((?:[A-Za-z]{1,2}\s?)?\d{3,4}[A-Za-z]?)(?![0-9])/g)) {
    const raw = m[1].replace(/\s+/g, "").toUpperCase();
    const digits = raw.replace(/[^0-9]/g, "");
    if (NOT_SERIES.has(digits)) continue;
    const hit =
      SERIES_INFO.find((s) => s.code === raw || s.aliases?.includes(raw)) ??
      SERIES_INFO.find((s) => s.code === digits || s.aliases?.includes(digits));
    if (!hit) continue;
    // "560" alone is only the Alumil lift-and-slide when the text says הרם-הזז.
    if (digits === "560" && hit.code === "S560" && !/S\s?560/i.test(text) && !/הרם/.test(text)) continue;
    if (!out.some((o) => o.code === hit.code)) out.push({ code: hit.code, written: m[1].trim() });
  }
  return out;
}

const has = (re: RegExp, s: string) => re.test(s);

/** Read a free-text price profile into fields. Never throws; unknown names become category "other". */
export function analyzeProfileName(name: string, manufacturerId?: string): Omit<ProfileSpec, "production"> & { manufacturerId?: string } {
  const text = name.replace(/\s+/g, " ").trim();
  const notes: string[] = [];
  const codes = findSeriesCodes(text);
  const main = seriesInfo(codes[0]?.code);
  const alt = seriesInfo(codes[1]?.code);
  if (codes[0] && codes[0].written.replace(/\s+/g, "").toUpperCase() !== codes[0].code && main) {
    const w = codes[0].written;
    if (/9960/.test(w)) notes.push(`במחירון נכתב ״${w}״ — שם המערכת של אלומיל הוא SMARTIA ${main.code}`);
  }
  const eklein = /EKL(IE|EI)N|אקליין/i.test(text);
  // A series from the EKLIEN price list (SLM2-118, AWR75, ...) names a window or door, not an entrance door.
  const ekSeries = !main ? eklienSeriesInText(text) : undefined;

  let category: ProductCategory;
  if (has(/פרגולה/, text)) category = "pergola";
  else if (has(/מעקה/, text)) category = "railing";
  else if (has(/^החלפת|^תוספת|תיקון/, text)) category = "service";
  else if (ekSeries) category = ekSeries.kind === "sliding_door" || (ekSeries.kind === "casement" && has(/דלת/, text) && !has(/חלון/, text)) ? "door" : "window";
  else if (eklein) category = "entrance_door";
  else if (has(/ארגז/, text) && !has(/חלון|דלת/, text)) category = "shutter_box";
  else if (has(/LED|פסי/, text)) category = "other";
  else if (has(/חלון/, text) && has(/דלת/, text)) category = "window_door";
  else if (has(/דלת/, text)) category = "door";
  else if (has(/קבוע/, text) && !has(/עם\s*קבוע|וקבוע|קבועים|קבוע\s*(תחתון|עליון|צד)/, text)) category = "fixed";
  else if (main || has(/חלון|ממ"?ד|ממ״ד/, text)) category = "window";
  else category = "other";

  const isProduct = ["window", "door", "window_door", "fixed"].includes(category);
  // A series that only makes doors (2600, 4900…) turns a bare name into a door.
  if (category === "window" && main && !main.makes.includes("window") && main.makes.includes("door")) category = "door";

  let opening: OpeningSystem | undefined;
  if (category === "fixed") opening = "fixed";
  else if (isProduct) {
    if (has(/הרם\s*-?\s*הזז/, text)) opening = "lift_slide";
    else if (has(/הזזה|נתיב/, text)) opening = "sliding";
    else if (has(/לשחרור\s*עשן|קיפ/, text) && !has(/דריי/, text)) opening = "top_hung";
    else if (has(/דריי|ציר\s*-?\s*נטוי/, text)) opening = "tilt_turn";
    else if (has(/ציר/, text)) opening = "casement";
    else if (ekSeries) opening = ekSeries.kind === "casement" ? "casement" : "sliding";
    else opening = main?.opening ?? (has(/ממ"?ד|ממ״ד/, text) ? "sliding" : undefined);
    // An Alumil M9660 door is a hinged door, not a tilt-and-turn.
    if (opening === "tilt_turn" && category === "door") opening = "casement";
  }

  let shutter: ShutterKind = "none";
  if (has(/תריס\s*אור/, text)) shutter = "roller";
  else if (has(/1200/, text)) shutter = "louver_1200";
  else if (has(/רפפ/, text) && category !== "service") shutter = "louver";
  else if (has(/[תט]ריס/, text) && isProduct) shutter = "unspecified";
  const shutterBox = has(/ארגז/, text);

  const extras: string[] = [];
  const push = (cond: boolean, label: string) => cond && !extras.includes(label) && extras.push(label);
  push(has(/קבוע\s*תחתון/, text), "קבוע תחתון");
  push(has(/קבוע\s*עליון/, text), "קבוע עליון");
  push(has(/עם\s*קבועים|עם\s*קבוע(?!\s*(תחתון|עליון))/, text) && category !== "fixed", "עם קבועים");
  const lanes = text.match(/(\d)\s*נתיבים/);
  push(Boolean(lanes), `${lanes?.[1]} נתיבים`);
  const mono = text.match(/(?:מונובלוק|מ\.?)\s*(10|20|30|40)\b/);
  push(Boolean(mono), `מונובלוק ${mono?.[1]}`);
  push(has(/סמוי/, text), "סמוי");
  push(has(/כנף\s*אח(ת|ד)|חד\s*-?\s*כנפי/, text), "כנף אחת");
  push(has(/שת(י|יי)\s*כנפ|2\s*כנפ/, text), "שתי כנפיים");
  push(has(/תרמי/, text), "תרמי");
  push(has(/לשחרור\s*עשן/, text), "לשחרור עשן");
  push(has(/ממ"?ד|ממ״ד/, text), "ממ״ד תקני");

  let glazing: string | undefined;
  const build = text.match(/\d+\s*\+\s*\d+(?:\s*\+\s*\d+)?/);
  if (build) {
    const b = build[0].replace(/\s+/g, "");
    if (has(/בטחון|ביטחון/, text)) glazing = `בטחון ${b}`;
    else if (has(/בדודית|בידודית/, text) || b.split("+").length === 3) glazing = `בידודית ${b}`;
    else glazing = b;
  } else if (has(/בדודית|בידודית/, text) && isProduct) glazing = "בידודית";

  const company =
    manufacturerId ?? (eklein || ekSeries ? EKLEIN_ID : main?.manufacturerId) ?? (has(/ALUMIL|אלומיל/i, text) ? ALUMIL_ID : has(/קליל/, text) ? KLIL_ID : undefined);
  if (manufacturerId && main && main.manufacturerId !== manufacturerId) {
    notes.push(`הסדרה ${main.code} שייכת בדרך כלל לחברה אחרת — לבדוק את החברה`);
  }
  if (!manufacturerId && company) notes.push(main ? `החברה הושלמה לפי הסדרה ${main.code}` : "החברה הושלמה לפי השם");
  if (isProduct && !main && !ekSeries && !has(/ממ"?ד|ממ״ד/, text)) notes.push("לא זוהתה סדרה — יש להשלים");
  const seriesOnly = Boolean(isProduct && main && codes.length === 1 && text.replace(/\s+/g, "") === codes[0].written.replace(/\s+/g, ""));
  if (seriesOnly) notes.push("בשם מופיע מספר סדרה בלבד — יש לפרט מה כלול במחיר");

  return {
    category,
    series: main?.code ?? ekSeries?.name,
    altSeries: alt?.code,
    opening,
    glass: isProduct && !has(/רק\s*רשת|ללא\s*זכוכית/, text),
    screen: has(/רשת/, text),
    shutter,
    shutterBox,
    glazing,
    extras,
    notes,
    ...(seriesOnly ? { seriesOnly } : {}),
    manufacturerId: company,
  };
}

// ---------- Consistent names ----------

const CATEGORY_WORDS: Record<ProductCategory, string> = {
  window: "חלון",
  door: "דלת",
  window_door: "חלון/דלת",
  fixed: "קבוע",
  entrance_door: "דלת כניסה",
  pergola: "פרגולה",
  railing: "מעקה",
  shutter_box: "ארגז תריס",
  service: "שירות / החלפה",
  other: "אחר",
};

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  window: "חלון",
  door: "דלת",
  window_door: "חלון / דלת",
  fixed: "קבוע (ויטרינה)",
  entrance_door: "דלת כניסה",
  pergola: "פרגולה",
  railing: "מעקה",
  shutter_box: "ארגז / תריס",
  service: "שירות / החלפה / תוספת",
  other: "אחר",
};

export const OPENING_LABELS: Record<OpeningSystem, string> = {
  sliding: "הזזה",
  lift_slide: "הרם-הזז",
  casement: "ציר (פתיחה)",
  tilt_turn: "ציר-נטוי (דריי-קיפ)",
  top_hung: "קיפ",
  fixed: "קבוע",
};

export const SHUTTER_LABELS: Record<ShutterKind, string> = {
  none: "ללא תריס",
  roller: "תריס אור (גלילה)",
  louver_1200: "תריס רפפה 1200",
  louver: "תריס רפפה",
  unspecified: "תריס (לא פורט סוג)",
};

const SHUTTER_PHRASE: Record<ShutterKind, string> = {
  none: "",
  roller: "תריס אור",
  louver_1200: "תריס רפפה 1200",
  louver: "תריס רפפה",
  unspecified: "תריס",
};

export const PRODUCT_CATEGORIES = Object.keys(CATEGORY_LABELS) as ProductCategory[];
export const OPENING_SYSTEMS = Object.keys(OPENING_LABELS) as OpeningSystem[];
export const SHUTTER_KINDS = Object.keys(SHUTTER_LABELS) as ShutterKind[];

export function isWindowProduct(category: ProductCategory): boolean {
  return category === "window" || category === "door" || category === "window_door" || category === "fixed";
}

function productWords(spec: ProfileSpec): string {
  const { category, opening } = spec;
  if (category === "fixed") return "קבוע";
  if (!isWindowProduct(category)) return CATEGORY_WORDS[category];
  const base = CATEGORY_WORDS[category];
  switch (opening) {
    case "sliding":
      return `${base} הזזה`;
    case "lift_slide":
      return category === "window" ? "חלון הרם-הזז" : category === "window_door" ? "חלון/דלת הרם-הזז" : "דלת הרם-הזז";
    case "casement":
      return `${base} ציר`;
    case "tilt_turn":
      return category === "door" ? "דלת ציר" : `${base} ציר-נטוי`;
    case "top_hung":
      return `${base} קיפ`;
    default:
      return base;
  }
}

/** Extras written after "עם" in the name ("עם קבוע תחתון ומונובלוק 30"). */
const WITH_EXTRAS = /^(קבוע (תחתון|עליון)|מונובלוק \d+|עם קבועים)$/;

/** "זכוכית", "רשת", "תריס אור" → "זכוכית, רשת ותריס אור". */
function hebrewList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ו${items[items.length - 1]}`;
}

/**
 * Consistent profile name: series, product, configuration — what the price includes.
 * e.g. "7300 חלון הזזה — זכוכית, רשת ותריס אור", "M9660 חלון ציר-נטוי — זכוכית ותריס".
 * Non-window items keep their own (tidied) wording.
 */
export function buildProfileName(spec: ProfileSpec, originalName: string): string {
  const tidy = tidyText(originalName);
  if (!isWindowProduct(spec.category) && spec.category !== "entrance_door") return tidy;
  if (spec.category === "entrance_door") {
    const brand = /EKL(IE|EI)N/i.test(originalName) ? "EKLEIN " : "";
    return `${brand}דלת כניסה`.trim();
  }
  const series = [spec.series, spec.altSeries].filter(Boolean).join("/");
  const withWords = spec.extras.filter((e) => WITH_EXTRAS.test(e));
  const plain = spec.extras.filter((e) => !WITH_EXTRAS.test(e));
  const head = [series, productWords(spec), ...plain, withWords.length ? `עם ${hebrewList(withWords)}` : ""]
    .filter(Boolean)
    .join(" ")
    .replace(/עם עם /g, "עם ")
    .replace(/ועם /g, "ו");
  if (spec.seriesOnly) return head;
  const parts: string[] = [];
  if (spec.glass) parts.push(spec.glazing ? `זכוכית ${spec.glazing}` : spec.category === "fixed" ? "זכוכית בלבד" : "זכוכית");
  if (spec.screen) parts.push("רשת");
  if (spec.shutterBox) parts.push("ארגז");
  if (spec.shutter !== "none") parts.push(SHUTTER_PHRASE[spec.shutter]);
  const tail = hebrewList(parts);
  return `${head}${tail ? ` — ${tail}` : ""}`.replace(/\s+/g, " ").trim();
}

/** Collapse spaces and fix spelling seen in the price list. */
export function tidyText(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/בדודית/g, "בידודית")
    .replace(/טריס/g, "תריס")
    .replace(/(\S)עם /g, "$1 עם ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- Production link ----------

/** Minimal shape of a production template needed to link it. */
export type LinkableTemplate = { id: string; series: string; name: string };

export type LinkCatalog = {
  /** Series that have at least one production template. */
  templateSeries: Set<string>;
  templates: LinkableTemplate[];
  kindOf: (t: LinkableTemplate) => "sliding" | "casement" | "tilt_turn" | "top_hung" | "door" | "fixed";
};

/** Production series for a sales series: itself, its Alumin-Packer spelling, or the second series named. */
export function productionSeriesFor(spec: Pick<ProfileSpec, "series" | "altSeries">, catalog: LinkCatalog): string | undefined {
  for (const code of [spec.series, spec.altSeries]) {
    if (!code) continue;
    // The series' own catalogue first (e.g. Alumil S350 from the technical catalogue), then its older spelling.
    for (const name of [code, PRODUCTION_SERIES_ALIAS[code]]) if (name && catalog.templateSeries.has(name)) return name;
  }
  return undefined;
}

/**
 * Templates that fit the profile: same production series, same product (door / window / fixed), and
 * — when the profile names them — the same extras (bottom fixed, monoblock, lanes).
 */
export function defaultTemplatesFor(spec: ProfileSpec, catalog: LinkCatalog, productionSeries = spec.production.series): string[] {
  if (!productionSeries || !isWindowProduct(spec.category)) return [];
  const inSeries = catalog.templates.filter((t) => t.series === productionSeries);
  const fits = inSeries.filter((t) => {
    const k = catalog.kindOf(t);
    const n = t.name;
    if (/^רשת/.test(n)) return false;
    if (spec.category === "fixed") return k === "fixed";
    if (spec.category === "door") return k === "door";
    if (spec.category === "window") return k !== "door" && k !== "fixed";
    return k !== "fixed"; // window_door
  });
  const wants = (label: string) => spec.extras.includes(label);
  const score = (n: string) => {
    let s = 0;
    const mono = spec.extras.find((e) => e.startsWith("מונובלוק"))?.split(" ")[1];
    const tMono = n.match(/(?:מונובלוק|מ\.?)\s*(10|20|30|40)\b/)?.[1];
    if (mono) s += tMono === mono ? 3 : -3;
    else if (tMono) s -= 2;
    if (wants("קבוע תחתון")) s += /קבוע\s*תחתון|ע\.?ת/.test(n) ? 2 : -1;
    else if (/קבוע\s*תחתון/.test(n)) s -= 1;
    if (wants("קבוע עליון")) s += /קבוע\s*עליון/.test(n) ? 2 : -1;
    else if (/קבוע\s*עליון/.test(n)) s -= 1;
    if (wants("עם קבועים")) s += /קבוע/.test(n) ? 2 : -1;
    const lanes = spec.extras.find((e) => e.endsWith("נתיבים"))?.split(" ")[0];
    if (lanes) s += new RegExp(`${lanes}\\s*נתיב|נתיבים\\s*${lanes}`).test(n) ? 3 : -1;
    if (spec.opening === "tilt_turn") s += /דריי|קיפ/.test(n) ? 1 : 0;
    if (spec.opening === "top_hung") s += /קיפ/.test(n) && !/דריי/.test(n) ? 2 : -1;
    return s;
  };
  // A one- or two-leaf door/window only links to templates with that many leaves.
  const leaves = wants("כנף אחת") ? /כנף\s*(אחת|אחד|1)|חד|^כנף/ : wants("שתי כנפיים") ? /(שת(י|יי)|2)\s*-?\s*כנפ/ : null;
  const sized = leaves ? fits.filter((t) => leaves.test(t.name)) : fits;
  if (!sized.length) return [];
  const scored = sized.map((t) => ({ t, s: score(t.name) }));
  const best = Math.max(...scored.map((x) => x.s));
  return scored.filter((x) => x.s === best).map((x) => x.t.id);
}

/** The template kind a profile needs (door, fixed, top-hung…), or null when any window kind fits. */
function wantedKind(spec: Pick<ProfileSpec, "category" | "opening">): string | null {
  if (spec.category === "door") return "door";
  if (spec.category === "fixed" || spec.opening === "fixed") return "fixed";
  if (spec.opening === "top_hung") return "top_hung";
  if (spec.opening === "tilt_turn") return "tilt_turn";
  if (spec.opening === "sliding" || spec.opening === "lift_slide") return "sliding";
  return null;
}

/**
 * Production series and templates of a profile. When two series are named ("4400/4500"), the one that has
 * templates of the profile's kind wins (a smoke-release top-hung window links to 4500's top-hung templates,
 * not to 4400 casements).
 */
export function linkProduction(spec: Omit<ProfileSpec, "production">, catalog: LinkCatalog): ProfileSpec["production"] {
  const candidates = [spec.series, spec.altSeries]
    .filter((c): c is string => Boolean(c))
    .flatMap((c) => [c, PRODUCTION_SERIES_ALIAS[c] ?? c])
    .filter((c, i, a) => catalog.templateSeries.has(c) && a.indexOf(c) === i);
  if (!candidates.length) return { series: undefined, templateIds: [] };
  const want = wantedKind(spec);
  let best: ProfileSpec["production"] | null = null;
  for (const series of candidates) {
    const full: ProfileSpec = { ...spec, production: { series, templateIds: [] } };
    const templateIds = defaultTemplatesFor(full, catalog, series);
    const link = { series, templateIds };
    const kinds = templateIds.map((id) => catalog.templates.find((t) => t.id === id)).filter(Boolean).map((t) => catalog.kindOf(t!));
    if (!want || kinds.includes(want as never)) return link;
    best ??= templateIds.length ? link : null;
  }
  return best ?? { series: candidates[0], templateIds: [] };
}

/** Bump when the linking rules change: profiles not confirmed by hand are re-linked once on load. */
export const PROFILE_LINK_VERSION = 4;

/** Re-link the production templates of every profile the user has not confirmed (names and prices stay). */
export function relinkProfiles(profiles: Profile[], catalog: LinkCatalog): Profile[] {
  return profiles.map((p) => {
    if (!isValidSpec(p.spec) || p.spec.confirmed || !isWindowProduct(p.spec.category)) return p;
    const { production: _old, ...rest } = p.spec;
    void _old;
    const production = linkProduction(rest, catalog);
    return { ...p, spec: { ...p.spec, production } };
  });
}

// ---------- Organizing the whole price list ----------

/** Profiles of the price list in a fixed order: company, category, series, then name. */
export function profileSortKey(p: Profile): string {
  const cat = p.spec ? PRODUCT_CATEGORIES.indexOf(p.spec.category) : 99;
  const series = (p.spec?.series ?? "zzzz").padStart(6, "0");
  return `${String(cat).padStart(2, "0")}|${series}|${p.name}`;
}

/** Fill in a spec (and a consistent name) for every profile that has none. Profiles keep their id and price. */
export function organizeProfiles(profiles: Profile[], catalog: LinkCatalog, opts: { rename: boolean; force?: boolean } = { rename: true }): Profile[] {
  const out = profiles.map((p) => {
    const valid = isValidSpec(p.spec);
    if (valid && (!opts.force || p.spec!.confirmed)) return p;
    const source = p.originalName ?? p.name;
    const { manufacturerId, ...analyzed } = analyzeProfileName(source, p.manufacturerId);
    const spec: ProfileSpec = { ...analyzed, production: linkProduction(analyzed, catalog) };
    if (isWindowProduct(spec.category) && !spec.production.series && spec.series) {
      spec.notes.push(`אין תבניות חיתוך לסדרה ${spec.series} בקטלוג הייצור — יש להוסיף תבנית או לבחור סדרה חלופית`);
    }
    if (p.unitPrice <= 0) spec.notes.push("מחיר למ״ר 0 — יש להשלים מחיר");
    return {
      ...p,
      manufacturerId,
      originalName: source,
      name: opts.rename ? buildProfileName(spec, source) : p.name,
      spec,
    };
  });
  // Same name twice → mark both so one can be merged or removed.
  const byName = new Map<string, Profile[]>();
  for (const p of out) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    for (const p of group) {
      if (p.spec && !p.spec.notes.some((n) => n.startsWith("כפול"))) {
        p.spec.notes.push(`כפול: יש ${group.length} פרופילים באותו שם — אפשר למחוק אחד אם המחיר זהה`);
      }
    }
  }
  return out;
}

/** Saved spec has the fields the app reads (older or hand-edited data may not). */
export function isValidSpec(spec: unknown): spec is ProfileSpec {
  const s = spec as ProfileSpec | undefined;
  return Boolean(
    s &&
      typeof s === "object" &&
      typeof s.category === "string" &&
      PRODUCT_CATEGORIES.includes(s.category) &&
      Array.isArray(s.extras) &&
      Array.isArray(s.notes) &&
      s.production &&
      Array.isArray(s.production.templateIds)
  );
}

export type ProfileIssue = { profileId: string; level: "error" | "warn" | "info"; text: string };

/** Problems of the organized price list, for the analysis panel. */
export function profileIssues(profiles: Profile[], kgPriceSeries: Set<string>): ProfileIssue[] {
  const issues: ProfileIssue[] = [];
  for (const p of profiles) {
    const s = p.spec;
    if (!s) continue;
    const product = isWindowProduct(s.category);
    if (product && !p.manufacturerId && !s.extras.includes("ממ״ד תקני")) issues.push({ profileId: p.id, level: "error", text: "חסרה חברה" });
    if (p.unitPrice <= 0) issues.push({ profileId: p.id, level: "error", text: "מחיר 0" });
    if (product && !s.series && !s.extras.includes("ממ״ד תקני")) issues.push({ profileId: p.id, level: "warn", text: "לא נבחרה סדרה" });
    if (product && s.series && !s.production.series) issues.push({ profileId: p.id, level: "warn", text: `אין תבניות חיתוך לסדרה ${s.series}` });
    else if (product && s.production.series && !s.production.templateIds.length) issues.push({ profileId: p.id, level: "warn", text: "לא נמצאה תבנית מתאימה" });
    if (product && s.production.series && !kgPriceSeries.has(s.production.series)) {
      issues.push({ profileId: p.id, level: "info", text: `אין מחיר לק״ג לסדרה ${s.production.series} (הגדרות פרופילים)` });
    }
    for (const n of s.notes) if (n.startsWith("כפול") || n.includes("רק מספר סדרה") || n.includes("לבדוק")) issues.push({ profileId: p.id, level: "warn", text: n });
  }
  return issues;
}
