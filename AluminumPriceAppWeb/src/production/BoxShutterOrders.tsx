// הזמנת ארגזים (Open Art) and הזמנת תריסים (אור תריס) — two order sections of the job, sized from its blind frames
// (משקופי עיוור), so nothing is typed twice. Every row shows the window number of its blind frame.
import { FileDown } from "lucide-react";
import type { RollerShutterSettings, ShutterBoxSettings } from "../quote/shutterMotors";
import type { BlindFrameRow } from "./blindFrame";
import { boxOrderRows, orderTotal, shutterOrderRows } from "./boxShutterOrder";
import { ils, num1 } from "./format";
import { Kpi, Section } from "./ui";

const fmt2 = (n: number) => (Math.round(n * 100) / 100).toLocaleString("he-IL");

export function boxRuleText(s: ShutterBoxSettings): string {
  return `רוחב הארגז = רוחב משקוף העיוור − ${num1.format(s.widthDeductCm)} ס״מ · גובה = גובה משקוף העיוור − ${num1.format(s.heightDeductCm)} ס״מ · ₪${s.pricePerM} למטר רץ של הרוחב, מינימום ${num1.format(s.minM)} מ׳ לארגז.`;
}

export function shutterRuleText(s: RollerShutterSettings): string {
  return `רוחב התריס = רוחב משקוף העיוור − ${num1.format(s.widthDeductMm)} מ״מ · גובה = גובה הצד של משקוף העיוור + ${num1.format(s.heightAddCm)} ס״מ · ₪${s.pricePerM2} למ״ר.`;
}

export function BoxShutterOrders({
  only,
  blindRows,
  boxes,
  shutters,
  onExportPdf,
  onOpenBlindFrames,
}: {
  /** Each order has its own page: הזמנת ארגזים or הזמנת תריסים. */
  only: "boxes" | "shutters";
  blindRows: BlindFrameRow[];
  boxes: ShutterBoxSettings;
  shutters: RollerShutterSettings;
  onExportPdf: (kind: "boxes" | "shutters", withPrices: boolean) => void;
  /** Opens the blind frames (where the sizes are typed). */
  onOpenBlindFrames?: () => void;
}) {
  const boxRows = boxOrderRows(blindRows, boxes);
  const shutterRows = shutterOrderRows(blindRows, shutters);
  const withoutBox = blindRows.filter((r) => !r.box).length;
  const empty = (
    <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-600">
      {blindRows.length
        ? "אין משקופי עיוור עם ארגז. מסמנים ״ארגז״ במשקוף העיוור של חלון עם תריס."
        : "עדיין אין משקופי עיוור. המידות נלקחות ממשקופי העיוור — אפשר להעתיק אותם מפריטי העבודה."}
      {onOpenBlindFrames && (
        <button type="button" className="ms-2 text-sky-700 underline" onClick={onOpenBlindFrames}>
          למשקופי העיוור
        </button>
      )}
    </div>
  );

  return only === "boxes" ? (
      <Section
        title={`הזמנת ארגזים — ${boxes.supplier}`}
        subtitle={boxRuleText(boxes)}
        actions={
          boxRows.length > 0 && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => onExportPdf("boxes", true)}>
                <FileDown className="w-4 h-4" aria-hidden />
                PDF עם מחירים
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => onExportPdf("boxes", false)}>
                <FileDown className="w-4 h-4" aria-hidden />
                PDF לספק
              </button>
            </>
          )
        }
      >
        {boxRows.length ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <Kpi label="ארגזים" value={String(boxRows.reduce((s, r) => s + r.qty, 0))} />
              <Kpi label="מטר לחיוב" value={fmt2(boxRows.reduce((s, r) => s + r.meters * r.qty, 0))} />
              <Kpi label="סה״כ (לפני מע״מ)" value={ils.format(orderTotal(boxRows))} />
            </div>
            <RowsTable
              rows={boxRows.map((r) => ({ ...r, measure: `${fmt2(r.meters)} מ׳` }))}
              measureLabel="מ׳ לחיוב"
            />
          </>
        ) : (
          empty
        )}
        {withoutBox > 0 && boxRows.length > 0 && <p className="text-xs text-slate-500">{withoutBox} משקופי עיוור בלי ארגז אינם בהזמנה.</p>}
      </Section>
  ) : (
      <Section
        title={`הזמנת תריסים — ${shutters.supplier}`}
        subtitle={shutterRuleText(shutters)}
        actions={
          shutterRows.length > 0 && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => onExportPdf("shutters", true)}>
                <FileDown className="w-4 h-4" aria-hidden />
                PDF עם מחירים
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => onExportPdf("shutters", false)}>
                <FileDown className="w-4 h-4" aria-hidden />
                PDF לספק
              </button>
            </>
          )
        }
      >
        {shutterRows.length ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <Kpi label="תריסים" value={String(shutterRows.reduce((s, r) => s + r.qty, 0))} />
              <Kpi label="מ״ר" value={fmt2(shutterRows.reduce((s, r) => s + r.areaM2 * r.qty, 0))} />
              <Kpi label="סה״כ (לפני מע״מ)" value={ils.format(orderTotal(shutterRows))} />
            </div>
            <RowsTable rows={shutterRows.map((r) => ({ ...r, measure: `${fmt2(r.areaM2)} מ״ר` }))} measureLabel="שטח" />
          </>
        ) : (
          empty
        )}
        {withoutBox > 0 && shutterRows.length > 0 && <p className="text-xs text-slate-500">{withoutBox} משקופי עיוור בלי ארגז אינם בהזמנה.</p>}
      </Section>
  );
}

function RowsTable({
  rows,
  measureLabel,
}: {
  rows: { id: string; no: number; reference: string; location: string; frameWidthCm: number; frameHeightCm: number; widthCm: number; heightCm: number; qty: number; measure: string; total: number }[];
  measureLabel: string;
}) {
  const th = "px-2 py-1.5 text-right font-medium text-slate-600 whitespace-nowrap";
  const td = "px-2 py-1.5 tabular-nums";
  return (
    <div className="overflow-x-auto border rounded-lg">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-slate-50">
          <tr>
            <th className={th}>#</th>
            <th className={th}>חלון</th>
            <th className={th}>משקוף עיוור</th>
            <th className={th}>רוחב × גובה (ס״מ)</th>
            <th className={th}>{measureLabel}</th>
            <th className={th}>כמות</th>
            <th className={th}>סה״כ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t" data-ref={r.reference}>
              <td className={td}>{r.no}</td>
              <td className="px-2 py-1.5">
                <div className="font-semibold">{r.reference || "—"}</div>
                {r.location && <div className="text-xs text-slate-500">{r.location}</div>}
              </td>
              <td className={`${td} text-slate-500`} dir="ltr">
                {num1.format(r.frameWidthCm)} × {num1.format(r.frameHeightCm)}
              </td>
              <td className={`${td} font-semibold`} dir="ltr">
                {num1.format(r.widthCm)} × {num1.format(r.heightCm)}
              </td>
              <td className={td}>{r.measure}</td>
              <td className={td}>{r.qty}</td>
              <td className={td}>{ils.format(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
