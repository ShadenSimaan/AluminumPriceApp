// הזמנת פריקסטים — one job's pre-frames (fixed in the opening before the window / door is installed). The user types
// width × height for each one (quick-add form), or copies the sizes from the job's items and adjusts them; PDF / Excel
// for the supplier. Rows are cards, so the page works the same on a phone and on the desktop.
import { useState } from "react";
import { ClipboardCopy, FileDown, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import type { LineItem } from "../types";
import type { ProjectRecord } from "./types";
import { newPreframeRow, preframeTotals, rowMeters, rowsFromItems, SIDES_LABELS, type PreframeOrder, type PreframeRow, type PreframeSides } from "./preframeOrder";
import { ils, num1 } from "./format";
import { Kpi, NumberField, Section, TextField } from "./ui";

type Unit = "cm" | "mm";
const toCm = (v: number, unit: Unit) => (unit === "mm" ? v / 10 : v);
const fromCm = (v: number, unit: Unit) => (unit === "mm" ? Math.round(v * 10) : v);

export function PreframeOrderTab({
  items,
  project,
  unit,
  updateProject,
  onExportPdf,
  onExportCsv,
}: {
  items: LineItem[];
  project: ProjectRecord;
  unit: Unit;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  onExportCsv: (withPrices: boolean) => void;
}) {
  const order = project.preframes;
  const totals = preframeTotals(order);
  const unitLabel = unit === "mm" ? "מ״מ" : "ס״מ";
  const set = (fn: (o: PreframeOrder) => PreframeOrder) => updateProject((p) => ({ ...p, preframes: fn(p.preframes) }));
  const patchRow = (id: string, patch: Partial<PreframeRow>) => set((o) => ({ ...o, rows: o.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const removeRow = (id: string) => set((o) => ({ ...o, rows: o.rows.filter((r) => r.id !== id) }));

  // Quick-add form
  const [draft, setDraft] = useState({ w: "", h: "", qty: "1", location: "", sides: 4 as PreframeSides });
  const dw = Number(draft.w.replace(",", "."));
  const dh = Number(draft.h.replace(",", "."));
  const canAdd = dw > 0 && dh > 0;
  const add = () => {
    if (!canAdd) return;
    const row = newPreframeRow({
      widthCm: toCm(dw, unit),
      heightCm: toCm(dh, unit),
      qty: Math.max(1, Math.round(Number(draft.qty) || 1)),
      location: draft.location.trim(),
      sides: draft.sides,
      reference: `פריקסט ${order.rows.length + 1}`,
    });
    set((o) => ({ ...o, rows: [...o.rows, row] }));
    setDraft((d) => ({ ...d, w: "", h: "", qty: "1", location: "" }));
  };

  const fromItems = rowsFromItems(items);
  // Adds rows (never replaces): the sizes are a starting point to adjust; a row can be deleted.
  const copyFromItems = () => set((o) => ({ ...o, rows: [...o.rows, ...fromItems] }));

  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

  return (
    <Section
      title="הזמנת פריקסטים"
      subtitle="מסגרות שמותקנות בפתח לפני הכנסת החלון או הדלת. מזינים רוחב × גובה לכל פריקסט, או מעתיקים את מידות הפריטים ומתקנים."
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => onExportCsv(true)} disabled={!totals.pieces}>
            <FileSpreadsheet className="w-4 h-4" aria-hidden />
            Excel
          </button>
          {order.pricePerM > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => onExportPdf(true)} disabled={!totals.pieces}>
              <FileDown className="w-4 h-4" aria-hidden />
              PDF עם מחירים
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => onExportPdf(false)} disabled={!totals.pieces}>
            <FileDown className="w-4 h-4" aria-hidden />
            PDF לספק
          </button>
        </>
      }
    >
      {/* Quick add */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 grid gap-3">
        <div className="font-semibold text-sky-900">הוספת פריקסט</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-[1fr_1fr_6rem_1.5fr_12rem_auto] gap-2 items-end">
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">רוחב ({unitLabel})</span>
            <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.w} onChange={(e) => setDraft({ ...draft, w: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">גובה ({unitLabel})</span>
            <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.h} onChange={(e) => setDraft({ ...draft, h: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">כמות</span>
            <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="numeric" value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">מיקום</span>
            <input className={input} value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="סלון, חדר שינה…" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">צדדים</span>
            <select className={input} value={draft.sides} onChange={(e) => setDraft({ ...draft, sides: Number(e.target.value) as PreframeSides })}>
              <option value={4}>{SIDES_LABELS[4]}</option>
              <option value={3}>{SIDES_LABELS[3]}</option>
            </select>
          </label>
          <button type="button" className="btn btn-primary justify-center col-span-2 sm:col-span-1 py-2.5" onClick={add} disabled={!canAdd}>
            <Plus className="w-4 h-4" aria-hidden />
            הוסף
          </button>
        </div>
        {fromItems.length > 0 && (
          <button type="button" className="btn btn-ghost justify-self-start text-sky-800" onClick={copyFromItems}>
            <ClipboardCopy className="w-4 h-4" aria-hidden />
            העתק מידות מ-{fromItems.length} פריטי ההצעה
          </button>
        )}
      </div>

      {order.rows.length > 0 && (
        <div className="grid grid-cols-3 gap-2 text-sm">
          <Kpi label="פריקסטים" value={String(totals.pieces)} />
          <Kpi label="מטר רץ" value={num1.format(totals.meters)} />
          <Kpi label="עלות (לפני מע״מ)" value={order.pricePerM ? ils.format(totals.cost) : "—"} />
        </div>
      )}

      {order.rows.length === 0 ? (
        <div className="text-sm text-slate-500 text-center py-6">עדיין אין פריקסטים. מזינים רוחב וגובה למעלה ולוחצים ״הוסף״.</div>
      ) : (
        <ul className="grid gap-2">
          {order.rows.map((r, i) => (
            <li key={r.id} className={`rounded-xl border bg-white p-3 grid gap-2 ${r.widthCm > 0 && r.heightCm > 0 ? "border-slate-200" : "border-amber-300 bg-amber-50/40"}`}>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-sm font-semibold tabular-nums shrink-0">{i + 1}</span>
                <TextField value={r.reference} onCommit={(v) => patchRow(r.id, { reference: v })} placeholder="שם / מספר פריט" className="flex-1 min-w-0 rounded-md border border-transparent hover:border-slate-200 focus:border-slate-300 px-2 py-1 font-medium" ariaLabel="שם הפריקסט" />
                <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{num1.format(rowMeters(r))} מ׳ רץ</span>
                <button type="button" className="p-2 rounded-lg text-rose-600 hover:bg-rose-50" onClick={() => removeRow(r.id)} aria-label={`מחק פריקסט ${i + 1}`} title="מחק">
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-[1fr_1fr_5rem_1.5fr_11rem_1.5fr] gap-2">
                <label className="grid gap-0.5 text-xs text-slate-500">
                  רוחב ({unitLabel})
                  <NumberField value={fromCm(r.widthCm, unit)} allowEmpty={false} onCommit={(v) => patchRow(r.id, { widthCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="רוחב" />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  גובה ({unitLabel})
                  <NumberField value={fromCm(r.heightCm, unit)} allowEmpty={false} onCommit={(v) => patchRow(r.id, { heightCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="גובה" />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  כמות
                  <NumberField value={r.qty} allowEmpty={false} onCommit={(v) => patchRow(r.id, { qty: Math.max(0, Math.round(v ?? 0)) })} className="text-base sm:text-sm py-1.5" ariaLabel="כמות" />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  מיקום
                  <TextField value={r.location} onCommit={(v) => patchRow(r.id, { location: v })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" ariaLabel="מיקום" />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  צדדים
                  <select className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm text-slate-900" value={r.sides} onChange={(e) => patchRow(r.id, { sides: Number(e.target.value) as PreframeSides })}>
                    <option value={4}>{SIDES_LABELS[4]}</option>
                    <option value={3}>{SIDES_LABELS[3]}</option>
                  </select>
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  הערה
                  <TextField value={r.note} onCommit={(v) => patchRow(r.id, { note: v })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" ariaLabel="הערה" />
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}
      {/* Order details: supplier, material, price — printed on the order */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 border-t border-slate-100 pt-3">
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">ספק</span>
          <TextField value={order.supplier} onCommit={(v) => set((o) => ({ ...o, supplier: v }))} placeholder="שם הספק" className={input} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">חומר / פרופיל</span>
          <TextField value={order.material} onCommit={(v) => set((o) => ({ ...o, material: v }))} placeholder="למשל פח מגולוון 1.5 מ״מ" className={input} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">מחיר למטר רץ (לפני מע״מ, פנימי)</span>
          <NumberField value={order.pricePerM || null} onCommit={(v) => set((o) => ({ ...o, pricePerM: Math.max(0, v ?? 0) }))} placeholder="לא חובה" className={`${input} text-end`} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">הערות להזמנה</span>
          <TextField value={order.notes} onCommit={(v) => set((o) => ({ ...o, notes: v }))} placeholder="מועד אספקה, צבע…" className={input} />
        </label>
      </div>

    </Section>
  );
}
