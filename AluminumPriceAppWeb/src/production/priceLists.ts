// Suppliers' accessory price lists (Klil 15/01/2026, Alumil via הפרופיל אלומיניום חיפה), built by
// scripts/price-lists (klil_lookup.py → alumil_pictures.py → build.py). They add the listed accessories the app did
// not have (with the Klil website photo or the Alumil catalogue drawing) and give every listed item its list price.
// The list price is a default: a price the user typed (settings.accessoryPrices) always wins.
import data from "./data/accessoryPriceLists.json";
import type { AccessoryDef, CostingSettings, KlilCatalog } from "./types";

type PriceListData = {
  sources: Record<string, string>;
  items: AccessoryDef[];
  prices: Record<string, number>;
  /** Where the list price of an app item comes from when it was matched by description (Graziani items). */
  priceSources?: Record<string, string>;
};

const DATA = data as unknown as PriceListData;

/** Accessories added from the price lists (ids pl-k-… for Klil, pl-a-… for Alumil). */
export const PRICE_LIST_ACCESSORIES: AccessoryDef[] = DATA.items;

/**
 * Prices of Graziani items that need more than a matching number.
 *  - Wheels: Klil sells 1635 and 1623 as a set of four, the Graziani rules count single wheels.
 *  - The same part under another number: the Klil item of the same size and use sets the price.
 */
function derivedPrices(): Record<string, { price: number; source: string }> {
  const LIST = "מחירון אביזרים קליל 15/01/2026";
  const klil = (makat: string) => {
    const id = DATA.items.find((a) => a.supplier === "קליל" && a.makat.replace(/^0+/, "") === makat && DATA.prices[a.id] != null)?.id;
    return id ? DATA.prices[id] : undefined;
  };
  const out: Record<string, { price: number; source: string }> = {};
  for (const [id, makat] of [["gz-27-1635", "1635"], ["gz-21-1623", "1623"]]) {
    const set = DATA.prices[id];
    if (set) out[id] = { price: Math.round((set / 4) * 100) / 100, source: `מחיר לגלגל אחד: ${LIST}, ${makat} — סט 4 גלגלים ₪${set}` };
  }
  const SAME: [id: string, makat: string, what: string][] = [
    ["gz-28-4880", "2511", "מברשת 4.8×600"],
    ["gz-21-3104", "2502", "מברשת 4.8×550"],
    ["gz-24-3102", "2501", "מברשת 6.9×550"],
    ["gz-27-73", "1081", "ידית דמה ל-7300"],
    ["gz-28-187400", "1838", "אטם צורתי עליון 2 נתיבים"],
    ["gz-28-1808", "1707", "פקק ניקוז לחלון הזזה"],
    ["gz-22-1809", "1707", "פקק ניקוז לחלון הזזה"],
    ["gz-8-104430", "4315", "פינה ובורג בלגי"],
    ...["gz-8-4508", "gz-12-4508", "gz-17-4508", "gz-36-4508", "gz-38-4508"].map((id): [string, string, string] => [id, "1320", "מספריים 8 אינץ׳ לקיפ"]),
  ];
  for (const [id, makat, what] of SAME) {
    const price = klil(makat);
    if (price != null && DATA.prices[id] == null) out[id] = { price, source: `מחיר של פריט מקביל — ${LIST}: ${makat} ${what}` };
  }
  return out;
}
const DERIVED = derivedPrices();

/** List price of an accessory id (new price-list items and the existing catalog items they match). */
export const LIST_PRICES: Readonly<Record<string, number>> = { ...DATA.prices, ...Object.fromEntries(Object.entries(DERIVED).map(([id, d]) => [id, d.price])) };

export const PRICE_LIST_SOURCES = DATA.sources;

/** Source of the list price of an item matched by its description, e.g. "מחיר לפי מחירון … : 220201 …". */
export const LIST_PRICE_SOURCES: Readonly<Record<string, string>> = { ...DATA.priceSources, ...Object.fromEntries(Object.entries(DERIVED).map(([id, d]) => [id, d.source])) };

/** Price of an accessory: the user's own price, else the supplier's list price. */
export function accessoryPrice(settings: Pick<CostingSettings, "accessoryPrices">, id: string | undefined | null): number | undefined {
  if (!id) return undefined;
  return settings.accessoryPrices[id] ?? LIST_PRICES[id];
}

/** True when the item's price comes from the bundled price list (the user has not set one). */
export const usesListPrice = (settings: Pick<CostingSettings, "accessoryPrices">, id: string) => settings.accessoryPrices[id] == null && LIST_PRICES[id] != null;

/** Adds the price-list accessories to the catalog. */
export function withPriceLists(seed: KlilCatalog): KlilCatalog {
  const have = new Set(seed.accessories.map((a) => a.id));
  return { ...seed, accessories: [...seed.accessories, ...PRICE_LIST_ACCESSORIES.filter((a) => !have.has(a.id))] };
}
