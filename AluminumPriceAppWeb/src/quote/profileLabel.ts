import type { RfqOpeningType } from "../rfq/types";

/** Short customer-facing product type, by the line's opening type. */
const PRODUCT_TYPE: Partial<Record<RfqOpeningType, string>> = {
  fixed_window: "חלון קבוע",
  sliding_window: "חלון הזזה",
  casement_window: "חלון ציר",
  tilt_turn_window: "חלון דריי־קיפ",
  top_hung_window: "חלון קיפ",
  sliding_door: "דלת הזזה",
  hinged_door_single: "דלת ציר",
  hinged_door_double: "דלת ציר דו־כנפית",
};

/** A profile name that already says what the product is (window, door, …) is printed as it is. */
const NAMES_PRODUCT = /חלון|חלונות|דלת|דלתות|ויטרינ|קיר מסך|תריס|מעקה|פרגוד|WINDOW|DOOR/i;

/**
 * Profile column text for the customer PDF: the product type before a bare system name,
 * e.g. "EKLIEN · AWR75" on a casement line → "חלון ציר · EKLIEN · AWR75".
 */
export function customerProfileLabel(item: { profileName?: string; configuration?: { openingType?: RfqOpeningType } }): string {
  const name = (item.profileName ?? "").trim();
  const type = item.configuration?.openingType ? PRODUCT_TYPE[item.configuration.openingType] : undefined;
  if (!type || NAMES_PRODUCT.test(name)) return name;
  return name ? `${type} · ${name}` : type;
}
