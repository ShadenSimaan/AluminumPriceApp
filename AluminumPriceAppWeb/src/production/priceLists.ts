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

/** List price of an accessory id (new price-list items and the existing catalog items they match). */
export const LIST_PRICES: Readonly<Record<string, number>> = DATA.prices;

export const PRICE_LIST_SOURCES = DATA.sources;

/** Source of the list price of an item matched by its description, e.g. "מחיר לפי מחירון … : 220201 …". */
export const LIST_PRICE_SOURCES: Readonly<Record<string, string>> = DATA.priceSources ?? {};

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
