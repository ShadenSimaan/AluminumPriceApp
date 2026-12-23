// דף מדידה — the windows of a job to take to the site: the quoted size, and the measured size or a blank to write it in.
import type { Quote } from "../../types";
import { lineQuantity, parseLooseNumber } from "../../quote/pricing";
import { jobItems } from "../jobItems";
import type { ProjectRecord } from "../types";
import { createDoc, fmtDate, MUTED } from "./docKit";
import { toCsv, type ProjectDocContext } from "./productionPdfs";
import { windowShapeCell } from "./shapeCells";

export type MeasureRow = { id: string; name: string; location: string; description: string; quoted: [number, number] | null; width: number | null; height: number | null; qty: number; note: string; done: boolean };

export function measureRows(quote: Pick<Quote, "items">, project: ProjectRecord): MeasureRow[] {
  return jobItems(quote.items, project).map((it, i) => {
    const m = project.measurements?.[it.id];
    const q = quote.items[i];
    // A size marked as correct on site is a measured size.
    const size = (v: number | undefined, text: string) => v ?? (m?.done ? parseLooseNumber(text) || null : null);
    return {
      id: it.id,
      name: it.jobName ?? "",
      location: it.location?.trim() ?? "",
      description: (it.customerDescription || it.profileName || it.details || "").trim(),
      quoted: q ? [parseLooseNumber(q.widthCm), parseLooseNumber(q.heightCm)] : null,
      width: size(m?.widthCm, it.widthCm),
      height: size(m?.heightCm, it.heightCm),
      qty: lineQuantity(it),
      note: m?.note ?? "",
      done: Boolean(m?.done),
    };
  });
}

const shown = (cm: number, unit: "cm" | "mm") => String(unit === "mm" ? Math.round(cm * 10) : Math.round(cm * 100) / 100);

export function siteMeasureCsv(rows: MeasureRow[], unit: "cm" | "mm"): string {
  const u = unit === "mm" ? "מ״מ" : "ס״מ";
  return toCsv([
    ["חלון", "מיקום", "מוצר", `רוחב בהצעה ${u}`, `גובה בהצעה ${u}`, `רוחב נמדד ${u}`, `גובה נמדד ${u}`, "כמות", "הערה", "נמדד"],
    ...rows.map((r) => [r.name, r.location, r.description, r.quoted ? shown(r.quoted[0], unit) : "", r.quoted ? shown(r.quoted[1], unit) : "", r.width == null ? "" : shown(r.width, unit), r.height == null ? "" : shown(r.height, unit), r.qty, r.note, r.done ? "כן" : ""]),
  ]);
}

export async function buildSiteMeasurePdf(rows: MeasureRow[], ctx: ProjectDocContext, unit: "cm" | "mm"): Promise<Uint8Array> {
  const u = unit === "mm" ? "מ״מ" : "ס״מ";
  const kit = await createDoc({ title: "מדידה בשטח", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}` });
  kit.meta([
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    ["נמדדו", `${rows.filter((r) => r.done).length} מתוך ${rows.length}`],
  ]);
  kit.gap(4);
  kit.table(
    [
      { header: "צורה", width: 1.2, align: "center" },
      { header: "חלון ומיקום", width: 2 },
      { header: "מוצר", width: 2.6 },
      { header: `בהצעה (${u})`, width: 1.6, align: "center", ltr: true },
      { header: `רוחב (${u})`, width: 1.4, align: "center", ltr: true, bold: true },
      { header: `גובה (${u})`, width: 1.4, align: "center", ltr: true, bold: true },
      { header: "כמות", width: 0.8, align: "center", ltr: true },
      { header: "הערות", width: 2.2 },
    ],
    rows.map((r) => ({
      drawings: [windowShapeCell(ctx.shapes?.get(r.id))],
      cells: ["", [r.name, r.location].filter(Boolean).join("\n"), r.description, r.quoted ? `${shown(r.quoted[0], unit)} × ${shown(r.quoted[1], unit)}` : "—", r.width == null ? "" : shown(r.width, unit), r.height == null ? "" : shown(r.height, unit), String(r.qty), r.note],
    })),
    { size: 9 }
  );
  kit.text("שדה ריק = עדיין לא נמדד. המידה שנמדדה היא הקובעת לייצור.", { size: 8.5, color: MUTED });
  return kit.finish(`מדידה בשטח · ${ctx.customerName} · ${ctx.quoteLabel}`);
}
