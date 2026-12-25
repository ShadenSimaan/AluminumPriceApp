// Keeps the EKLIEN calculator and the line's window drawing in step, both ways: a hinged door is priced as a door,
// each opening sash adds its price, a fixed window has none and a sliding window is charged per drawn panel; and a
// choice made in the calculator (panels, sashes, Tilt & Turn, screens) shows in the drawing.
import type { RfqItem, RfqOpeningType } from "../rfq/types";
import type { LineItem } from "../types";
import { layoutGeometry } from "../rfq/layout";
import { changeOpeningType } from "../rfq/presets";
import { applyEklienToLine, findEklienSeries, hasIncludedScreen, type EklienLineConfig } from "./eklienPricing";
import { isDoorType, reshape, shapeInfo } from "./profileWindow";
import { parseLooseNumber } from "./pricing";

/** Panel widths as shares of the row, or undefined when they are equal (within 2%). */
function unequalShares(shape: RfqItem, count: number): number[] | undefined {
  if (count < 2 || shapeInfo(shape).structure === "custom") return undefined;
  const w = shape.widthCm && shape.widthCm > 0 ? shape.widthCm : 100;
  const h = shape.heightCm && shape.heightCm > 0 ? shape.heightCm : 100;
  const all = layoutGeometry(shape.layout, w, h).panels.map((p) => p.rect);
  // A light above or below the row spans the whole width: it is not one of the panels.
  const row = all.length > count ? all.filter((r) => r.w < w * 0.98) : all;
  if (row.length !== count) return undefined;
  const total = row.reduce((s, r) => s + r.w, 0);
  const shares = row.map((r) => Math.round((r.w / total) * 10000) / 10000);
  return shares.some((x) => Math.abs(x - 1 / count) > 0.02 / count) ? shares : undefined;
}

/** Calculator settings that match the drawn shape (unchanged when nothing is drawn or the shape is custom). */
export function eklienConfigFromShape(cfg: EklienLineConfig, shape: RfqItem | undefined): EklienLineConfig {
  const series = findEklienSeries(cfg.seriesId);
  if (!series || !shape || shape.openingType === "custom") return cfg;
  const operable = shape.panels.filter((p) => p.operation !== "fixed").length;
  if (series.kind === "casement") {
    const door = isDoorType(shape.openingType);
    return {
      ...cfg,
      product: door ? "door" : "window",
      operableSashes: shape.openingType === "fixed_window" ? 0 : Math.max(1, operable),
      tiltTurn: shape.openingType === "tilt_turn_window" ? true : door ? false : cfg.tiltTurn,
    };
  }
  const info = shapeInfo(shape);
  const panels = Math.max(1, info.structure === "custom" ? shape.panels.length : info.count);
  const next: EklienLineConfig = { ...cfg, panels };
  if (panels !== cfg.panels) delete next.glassTracks;
  const shares = unequalShares(shape, panels);
  if (shares) next.panelShares = shares;
  else delete next.panelShares;
  return next;
}

/** The line re-priced when its drawing changed what the EKLIEN calculator charges. */
export function withEklienShape(line: LineItem): LineItem {
  if (!line.eklien || !line.configuration) return line;
  const next = eklienConfigFromShape(line.eklien, line.configuration);
  const key = (c: EklienLineConfig) => JSON.stringify([c.product, c.operableSashes, c.panels, Boolean(c.tiltTurn), c.panelShares ?? null]);
  return key(next) === key(line.eklien) ? line : applyEklienToLine(line, next, parseLooseNumber);
}

/** The line's drawing after a choice in the calculator. A compound window drawn by hand is never redrawn. */
export function withEklienDrawing(line: LineItem): LineItem {
  const cfg = line.eklien;
  const shape = line.configuration;
  const series = cfg && findEklienSeries(cfg.seriesId);
  if (!cfg || !series || !shape || shape.openingType === "custom") return line;
  const info = shapeInfo(shape);
  if (info.structure === "custom") return line;
  let next = shape;
  if (series.kind !== "casement") {
    const sliding = shape.openingType === "sliding_window" || shape.openingType === "sliding_door";
    if (!sliding) next = changeOpeningType(next, series.kind === "sliding_door" ? "sliding_door" : "sliding_window");
    if (shapeInfo(next).count !== cfg.panels) next = reshape(next, info.structure, cfg.panels);
  } else {
    const type: RfqOpeningType =
      cfg.product === "door"
        ? cfg.operableSashes >= 2
          ? "hinged_door_double"
          : "hinged_door_single"
        : cfg.operableSashes === 0
          ? "fixed_window"
          : cfg.tiltTurn
            ? "tilt_turn_window"
            : shape.openingType === "top_hung_window"
              ? "top_hung_window"
              : "casement_window";
    const fixedInRow = shape.openingType !== "fixed_window" && shape.panels.some((p) => p.operation === "fixed") && info.structure === "plain";
    if (type !== shape.openingType) next = changeOpeningType(next, type);
    // Fixed panels beside the sashes were drawn on purpose: the row is only redrawn when it is all sashes.
    if (cfg.product === "window" && cfg.operableSashes > 0 && !fixedInRow && shapeInfo(next).count !== cfg.operableSashes) next = reshape(next, info.structure, cfg.operableSashes);
  }
  return next === shape ? line : { ...line, configuration: next };
}

const drawn = new WeakMap<EklienLineConfig, { shape: RfqItem; result: RfqItem }>();

/** The line's window as it is drawn everywhere: with the screen chosen in the EKLIEN calculator shown as a mesh. */
export function drawnConfiguration(line: Pick<LineItem, "configuration" | "eklien">): RfqItem | undefined {
  const { configuration: shape, eklien: cfg } = line;
  const series = cfg && findEklienSeries(cfg.seriesId);
  if (!shape || !cfg || !series) return shape;
  const hit = drawn.get(cfg);
  if (hit?.shape === shape) return hit.result;
  const own = series.screen?.included ? hasIncludedScreen(series, cfg) : cfg.screens > 0;
  const style: RfqItem["screenStyle"] = cfg.foldingMesh
    ? "folding"
    : cfg.retractableScreen
      ? "side_roller"
      : own
        ? series.kind === "casement"
          ? cfg.product === "door"
            ? "roller"
            : "fixed"
          : "sliding"
        : undefined;
  const result: RfqItem = style
    ? { ...shape, insectScreen: "required", screenStyle: style, screenCount: Math.max(1, cfg.screens) }
    : { ...shape, insectScreen: "not_required" };
  drawn.set(cfg, { shape, result });
  return result;
}
