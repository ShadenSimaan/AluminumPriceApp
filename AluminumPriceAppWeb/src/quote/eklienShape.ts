// Keeps the EKLIEN calculator in step with the line's window drawing: a hinged door is priced as a door, each
// opening sash adds its price, a fixed window has none, and a sliding window is charged per drawn panel.
import type { RfqItem } from "../rfq/types";
import type { LineItem } from "../types";
import { applyEklienToLine, findEklienSeries, type EklienLineConfig } from "./eklienPricing";
import { isDoorType, shapeInfo } from "./profileWindow";
import { parseLooseNumber } from "./pricing";

/** Calculator settings that match the drawn shape (unchanged when nothing is drawn or the shape is custom). */
export function eklienConfigFromShape(cfg: EklienLineConfig, shape: RfqItem | undefined): EklienLineConfig {
  const series = findEklienSeries(cfg.seriesId);
  if (!series || !shape || shape.openingType === "custom") return cfg;
  const operable = shape.panels.filter((p) => p.operation !== "fixed").length;
  if (series.kind === "casement") {
    return {
      ...cfg,
      product: isDoorType(shape.openingType) ? "door" : "window",
      operableSashes: shape.openingType === "fixed_window" ? 0 : Math.max(1, operable),
    };
  }
  const info = shapeInfo(shape);
  return { ...cfg, panels: Math.max(1, info.structure === "custom" ? shape.panels.length : info.count) };
}

/** The line re-priced when its drawing changed what the EKLIEN calculator charges. */
export function withEklienShape(line: LineItem): LineItem {
  if (!line.eklien || !line.configuration) return line;
  const next = eklienConfigFromShape(line.eklien, line.configuration);
  const same = next.product === line.eklien.product && next.operableSashes === line.eklien.operableSashes && next.panels === line.eklien.panels;
  return same ? line : applyEklienToLine(line, next, parseLooseNumber);
}
