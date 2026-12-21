// The drawing of every quote line, for the small shapes printed beside order rows (see pdf/shapeCells.ts).
import type { LineItem } from "../types";
import type { RfqItem } from "../rfq/types";

/** Item reference as the production pages name it (the drawing's reference, else "פריט N"). */
const lineRef = (item: LineItem, index: number) => item.configuration?.reference?.trim() || `פריט ${index + 1}`;

/**
 * The drawing of every quote line, by line id and by item reference, with the line's size on the drawing so it
 * keeps its proportions.
 */
export function itemShapes(items: LineItem[]): Map<string, RfqItem> {
  const out = new Map<string, RfqItem>();
  items.forEach((item, i) => {
    const cfg = item.configuration;
    if (!cfg) return;
    const w = Number(String(item.widthCm).replace(",", "."));
    const h = Number(String(item.heightCm).replace(",", "."));
    const sized = { ...cfg, ...(w > 0 && !(cfg.widthCm && cfg.widthCm > 0) ? { widthCm: w } : {}), ...(h > 0 && !(cfg.heightCm && cfg.heightCm > 0) ? { heightCm: h } : {}) };
    out.set(item.id, sized);
    if (!out.has(lineRef(item, i))) out.set(lineRef(item, i), sized);
  });
  return out;
}
