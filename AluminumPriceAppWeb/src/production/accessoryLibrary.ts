// Helpers of the accessory library (הגדרות פרזול ← מחירון אביזרים): groups inside a series, the hardware
// rules that put each item into windows and doors, and saving an edit as a custom item or as an override
// of a catalog item (Klil / Graziani).
import { templateKind } from "./matching";
import type { AccessoryDef, AccessoryOverride, CostingSettings, HardwareBasis, HardwareRule, OpeningKind, TemplateDef } from "./types";

export const BASIS_LABELS: Record<HardwareBasis, string> = {
  item: "לפריט",
  sash: "לכנף",
  sash_perimeter_m: "מ״א להיקף כנף",
  frame_perimeter_m: "מ״א להיקף משקוף",
  glass_perimeter_m: "מ״א להיקף הזכוכית",
  extra_leaf: "לכנף נוספת (מעבר לראשונה)",
  frame_width_m: "למטר רוחב",
  sash_height_m: "למטר גובה כנף",
};

/** Size limits of a rule in words, e.g. "רוחב כנף 375–554 מ״מ". */
export function ruleLimits(r: Pick<HardwareRule, "when" | "glassMm">): string {
  const range = (label: string, v: [number, number] | undefined, unit: string) =>
    !v ? "" : v[1] >= 9999 ? `${label} מ-${v[0]}${unit}` : v[0] <= 0 ? `${label} עד ${v[1]}${unit}` : v[0] === v[1] ? `${label} ${v[0]}${unit}` : `${label} ${v[0]}–${v[1]}${unit}`;
  return [
    range("לזכוכית", r.glassMm, " מ״מ"),
    range("רוחב כנף", r.when?.sashW, " מ״מ"),
    range("גובה כנף", r.when?.sashH, " מ״מ"),
    range("רוחב פתח", r.when?.frameW, " מ״מ"),
    range("כנפיים:", r.when?.leaves, ""),
    r.when?.screen == null ? "" : r.when.screen ? "רק עם רשת" : "רק בלי רשת",
    r.when?.divided == null ? "" : r.when.divided ? "רק עם חלוקה" : "רק בלי חלוקה",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Series value of items that fit every series. */
export const GENERAL_SERIES = "*";
export const seriesLabel = (s: string) => (s === GENERAL_SERIES ? "כללי" : s);

export const ACCESSORY_CATEGORIES: { name: string; words: string[] }[] = [
  { name: "גלגלים ומובילים", words: ["גלגל", "מוביל", "עגלה"] },
  { name: "סגרים, מנעולים וצילינדרים", words: ["סגר", "מנעול", "צילינדר", "נגדי", "בריח", "נעילה", "תפס", "לשונית"] },
  { name: "ידיות", words: ["ידית", "ידיות"] },
  { name: "צירים", words: ["ציר", "צירים"] },
  { name: "מנגנונים ומחזירים", words: ["מנגנון", "מספר", "דריי", "קיפ", "מחזיר", "בהלה", "זרוע", "מגביל"] },
  { name: "אטמים, גומיות ומברשות", words: ["אטם", "אטמי", "גומי", "מברשת"] },
  { name: "פינות וחיבורים", words: ["פינה", "פינת", "מחבר", "זווית", "זוית", "קוביה", "ברג", "חיזוק"] },
  { name: "ניקוז ופקקים", words: ["ניקוז", "פקק", "דלתית", "פחית", "מכסה"] },
  { name: "מנועים", words: ["מנוע"] },
  { name: "רשתות", words: ["רשת"] },
  { name: "כלים ומכשירים", words: ["מכשיר", "סמרור", "תבנית"] },
];
export const OTHER_ACCESSORY_CATEGORY = "אחר";

/** The group of an item: the one chosen by the user, else the keyword found earliest in its name. */
export function accessoryCategory(a: Pick<AccessoryDef, "name" | "category">): string {
  if (a.category?.trim()) return a.category.trim();
  const name = ` ${a.name} `;
  let best: { at: number; cat: string } | null = null;
  for (const c of ACCESSORY_CATEGORIES) {
    for (const w of c.words) {
      const at = name.indexOf(w);
      if (at >= 0 && (!best || at < best.at)) best = { at, cat: c.name };
    }
  }
  return best?.cat ?? OTHER_ACCESSORY_CATEGORY;
}

export function orderAccessoryCategories(names: Iterable<string>): string[] {
  const set = new Set(names);
  const known = ACCESSORY_CATEGORIES.map((c) => c.name).filter((n) => set.has(n));
  const custom = [...set].filter((n) => n !== OTHER_ACCESSORY_CATEGORY && !ACCESSORY_CATEGORIES.some((c) => c.name === n)).sort((a, b) => a.localeCompare(b, "he"));
  return [...known, ...custom, ...(set.has(OTHER_ACCESSORY_CATEGORY) ? [OTHER_ACCESSORY_CATEGORY] : [])];
}

/** Hardware rules by the accessory they price. */
export function accessoryRules(rules: HardwareRule[]): Map<string, HardwareRule[]> {
  const out = new Map<string, HardwareRule[]>();
  for (const r of rules) if (r.accessoryId) out.set(r.accessoryId, [...(out.get(r.accessoryId) ?? []), r]);
  return out;
}

/** Window / door templates a rule adds the item to (its series, or every series, and its opening kind). */
export function ruleTemplates(rule: Pick<HardwareRule, "series" | "opening">, templates: TemplateDef[]): TemplateDef[] {
  return templates.filter((t) => (rule.series === GENERAL_SERIES || t.series === rule.series) && (rule.opening === "any" || templateKind(t) === rule.opening));
}

export const OPENING_OR_ANY: (OpeningKind | "any")[] = ["any", "sliding", "casement", "tilt_turn", "top_hung", "door", "fixed"];

const blank = (v: unknown) => v === undefined || v === null || v === "" || v === false;
export const ACCESSORY_OVERRIDABLE = ["name", "supplier", "unit", "image", "category", "notes", "hidden"] as const;

/**
 * Saves an item, its price and its rules. A custom item is replaced or added; a catalog item (`base` = the
 * catalog's own data) keeps only the changed fields as its override. `rules` replaces every rule linked to the
 * item; their makat, name and supplier follow the item.
 */
export function saveAccessoryEdit(
  x: CostingSettings,
  next: AccessoryDef,
  base: AccessoryDef | undefined,
  price: number | null,
  rules: HardwareRule[]
): CostingSettings {
  let out: CostingSettings;
  if (!base) {
    const clean: AccessoryDef = { ...next, makat: next.makat.trim(), series: next.series.trim(), name: next.name.trim() };
    for (const k of ["image", "category", "notes", "unit", "section"] as const) if (blank(clean[k])) delete clean[k];
    if (!clean.hidden) delete clean.hidden;
    const exists = x.customAccessories.some((a) => a.id === next.id);
    out = { ...x, customAccessories: exists ? x.customAccessories.map((a) => (a.id === next.id ? clean : a)) : [...x.customAccessories, clean] };
  } else {
    const o: AccessoryOverride = {};
    for (const k of ACCESSORY_OVERRIDABLE) {
      const v = next[k];
      if (blank(v) || v === base[k]) continue;
      (o as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() : v;
    }
    const overrides = { ...x.accessoryOverrides };
    if (Object.keys(o).length) overrides[next.id] = o;
    else delete overrides[next.id];
    out = { ...x, accessoryOverrides: overrides };
  }
  const prices = { ...out.accessoryPrices };
  if (price == null) delete prices[next.id];
  else prices[next.id] = price;
  const linked = rules.map((r) => ({ ...r, accessoryId: next.id, makat: next.makat.trim(), name: next.name.trim(), supplier: next.supplier }));
  // Keep the rule order: edited rules stay where they were, new ones go after the item's last rule (or at the end).
  const hardwareRules: HardwareRule[] = [];
  let placed = false;
  for (const r of out.hardwareRules) {
    if (r.accessoryId !== next.id) {
      hardwareRules.push(r);
      continue;
    }
    if (!placed) {
      hardwareRules.push(...linked);
      placed = true;
    }
  }
  if (!placed) hardwareRules.push(...linked);
  return { ...out, accessoryPrices: prices, hardwareRules };
}

/** Removes a custom item, its price and the hardware rules that add it. */
export function deleteCustomAccessory(x: CostingSettings, id: string): CostingSettings {
  const prices = { ...x.accessoryPrices };
  delete prices[id];
  return {
    ...x,
    customAccessories: x.customAccessories.filter((a) => a.id !== id),
    accessoryPrices: prices,
    hardwareRules: x.hardwareRules.filter((r) => r.accessoryId !== id),
  };
}
