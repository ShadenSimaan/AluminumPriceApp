// Small drawings beside the rows of the supplier orders: the window / door an item belongs to (accessories,
// motors, cutting) and the pane itself on the glass order. Vector only, drawn inside a table cell.
import { rgb, type PDFPage, type RGB } from "pdf-lib";
import type { RfqItem } from "../../rfq/types";
import { buildDiagram, type DiagramSpec } from "../../rfq/diagram";
import type { CellDrawing } from "./docKit";

function hex(c: string | undefined): RGB | undefined {
  const m = c ? /^#?([0-9a-f]{6})$/i.exec(c) : null;
  if (!m) return undefined;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** The lines, rectangles and polygons of a diagram (no text or photos — too small to read in a table cell). */
export function drawDiagramVector(page: PDFPage, spec: DiagramSpec, left: number, top: number): void {
  for (const s of spec.shapes) {
    if (s.kind === "rect")
      page.drawRectangle({
        x: left + s.x,
        y: top - s.y - s.h,
        width: s.w,
        height: s.h,
        color: hex(s.fill),
        borderColor: hex(s.stroke),
        borderWidth: s.stroke ? Math.min(s.strokeWidth ?? 0.5, 1) : 0,
        borderDashArray: s.dash,
      });
    else if (s.kind === "line")
      page.drawLine({
        start: { x: left + s.x1, y: top - s.y1 },
        end: { x: left + s.x2, y: top - s.y2 },
        thickness: Math.min(s.strokeWidth, 1),
        color: hex(s.stroke) ?? rgb(0, 0, 0),
        dashArray: s.dash,
      });
    else if (s.kind === "poly") {
      const d = s.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ") + (s.closed ? " Z" : "");
      page.drawSvgPath(d, {
        x: left,
        y: top,
        color: hex(s.fill),
        borderColor: hex(s.stroke),
        borderWidth: s.stroke ? Math.min(s.strokeWidth ?? 0.5, 1) : 0,
        borderDashArray: s.dash,
      });
    }
  }
}

/** Default height of a shape cell (pt). */
export const SHAPE_H = 40;

/** The window / door drawn small inside a cell; undefined for items without a drawing. */
export function windowShapeCell(cfg: RfqItem | undefined, height = SHAPE_H): CellDrawing | undefined {
  if (!cfg || cfg.openingType === "custom") return undefined;
  return {
    height,
    draw(page, box) {
      const spec = buildDiagram(cfg, { width: box.w, height: box.h, customPlaceholder: "", showDimensions: false, showReference: false });
      drawDiagramVector(page, spec, box.x, box.y + box.h);
    },
  };
}

const GLASS_FILL = rgb(0.86, 0.94, 0.99);
const GLASS_EDGE = rgb(0.2, 0.33, 0.45);
const GLASS_SHINE = rgb(0.55, 0.74, 0.88);

/** A glass pane in its proportions (width × height), with two reflection strokes. */
export function paneShapeCell(widthMm: number, heightMm: number, height = 34): CellDrawing | undefined {
  if (!(widthMm > 0 && heightMm > 0)) return undefined;
  return {
    height,
    draw(page, box) {
      const k = Math.min((box.w - 2) / widthMm, (box.h - 2) / heightMm);
      const w = Math.max(4, widthMm * k);
      const h = Math.max(4, heightMm * k);
      const x = box.x + (box.w - w) / 2;
      const y = box.y + (box.h - h) / 2;
      page.drawRectangle({ x, y, width: w, height: h, color: GLASS_FILL, borderColor: GLASS_EDGE, borderWidth: 0.8 });
      const s = Math.min(w, h);
      page.drawLine({ start: { x: x + w * 0.55, y: y + h * 0.82 }, end: { x: x + w * 0.55 + s * 0.28, y: y + h * 0.82 - s * 0.28 }, thickness: 0.7, color: GLASS_SHINE });
      page.drawLine({ start: { x: x + w * 0.62, y: y + h * 0.86 }, end: { x: x + w * 0.62 + s * 0.18, y: y + h * 0.86 - s * 0.18 }, thickness: 0.7, color: GLASS_SHINE });
    },
  };
}
