// הזמנת פריקסטים ומשקופי עיוור — two kinds on one order (switch at the top; one supplier, one PDF). Pre-frames:
// one job's pre-frames (fixed in the opening before the window / door is installed): width × height and with or
// without a bottom sill (without = a door), drawn with its sizes. (A shutter box belongs to a blind frame: an older
// pre-frame typed with one can be moved to the blind frames in one click.) The user types the sizes (quick-add form), or copies the window sizes from the job's
// items and adjusts them; PDF for the supplier. Rows are cards, so the page works the same on a phone and on
// the desktop.
import { useState } from "react";
import { ClipboardCopy, FileUp, Plus, Trash2 } from "lucide-react";
import { RfqModal } from "../rfq/ui";
import type { LineItem } from "../types";
import type { ProjectRecord } from "./types";
import { hasShutter, newPreframeRow, preframeTotals, rowMeters, rowsFromItems, type PreframeOrder, type PreframeRow, type PreframeSides } from "./preframeOrder";
import { PreframeShape } from "./PreframeShape";
import { PreframeImportDialog } from "./PreframeImportDialog";
import { OrderActionBar } from "./OrderActionBar";
import { JobBottomBar } from "./JobBottomBar";
import { JobTotals, m2Text, metersText, totalM2 } from "./JobTotals";
import { useJobWindows, WindowPicker, WindowSelect, WindowThumb, type JobWindowInfo } from "./JobWindow";
import { linkFrame } from "./siteMeasure";
import { RowPrice } from "./RowPrice";
import { BlindFramesSection } from "./BlindFramesSection";
import { blindTotals, newBlindFrameRow } from "./blindFrame";
import type { OrderSupplier } from "./types";
import { ils, num1 } from "./format";
import { NumberField, Section, TextField } from "./ui";

type Unit = "cm" | "mm";
const toCm = (v: number, unit: Unit) => (unit === "mm" ? v / 10 : v);
const fromCm = (v: number, unit: Unit) => (unit === "mm" ? Math.round(v * 10) : v);

export function PreframeOrderTab({
  items,
  project,
  unit,
  updateProject,
  onExportPdf,
  onPrintPdf,
  onSendWhatsapp,
  suppliers,
  onOpenSettings,
}: {
  items: LineItem[];
  project: ProjectRecord;
  unit: Unit;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (withPrices: boolean) => void;
  /** Opens the supplier PDF to print. */
  onPrintPdf: () => void;
  /** Sends the supplier PDF to the supplier's phone on WhatsApp. */
  onSendWhatsapp: () => void;
  /** Pre-frame suppliers from the settings (ספקים). */
  suppliers: OrderSupplier[];
  /** The page's settings, when the page has no title bar of its own. */
  onOpenSettings?: () => void;
}) {
  const windows = useJobWindows();
  const order = project.preframes;
  const totals = preframeTotals(order);
  const blind = blindTotals(order.blindRows, order.blindPricePerM, order.blindSpec);
  const anything = totals.pieces + blind.pieces > 0;
  const [view, setView] = useState<"preframes" | "blind">(() => (order.rows.length === 0 && order.blindRows.length > 0 ? "blind" : "preframes"));
  const named = suppliers.filter((x) => x.name.trim());
  const contact = order.supplier.trim()
    ? named.find((x) => x.name.trim().toLocaleLowerCase("he") === order.supplier.trim().toLocaleLowerCase("he"))
    : named.length === 1
    ? named[0]
    : undefined;
  // orders made before the supplier list kept the phone on the order
  const phone = contact?.phone || order.supplierPhone;
  const unitLabel = unit === "mm" ? "מ״מ" : "ס״מ";
  const set = (fn: (o: PreframeOrder) => PreframeOrder) => updateProject((p) => ({ ...p, preframes: fn(p.preframes) }));
  const patchRow = (id: string, patch: Partial<PreframeRow>) => set((o) => ({ ...o, rows: o.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const removeRow = (id: string) => set((o) => ({ ...o, rows: o.rows.filter((r) => r.id !== id) }));
  /** A pre-frame typed with a shutter box is really a blind frame with a box: move it there, sizes and all. */
  const moveToBlind = (r: PreframeRow) =>
    set((o) => ({
      ...o,
      rows: o.rows.filter((x) => x.id !== r.id),
      blindRows: [
        ...o.blindRows,
        newBlindFrameRow({ reference: r.reference, location: r.location, widthCm: r.widthCm, heightCm: r.heightCm, qty: r.qty, sill: r.sides === 4, box: true, boxWidthCm: r.shutterWidthCm, boxHeightCm: r.shutterHeightCm, note: r.note }),
      ],
    }));

  const fmt = (cm: number) => `${num1.format(fromCm(cm, unit))}`;

  // Quick-add form
  const [draft, setDraft] = useState({ w: "", h: "", qty: "1", location: "", sides: 4 as PreframeSides });
  const numOf = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
  const dw = numOf(draft.w);
  const dh = numOf(draft.h);
  const canAdd = dw > 0 && dh > 0;
  const draftRow = newPreframeRow({
    widthCm: toCm(dw, unit),
    heightCm: toCm(dh, unit),
    sides: draft.sides,
  });
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  /** A window that has a pre-frame or a blind frame is taken. */
  const frames = [...order.rows, ...order.blindRows];
  /** The window the new pre-frame is for; its size, place and quantity fill what was not typed. */
  const [target, setTarget] = useState<JobWindowInfo | undefined>();
  const pick = (w: (JobWindowInfo & { left: number }) | undefined) => {
    const old = target;
    setTarget(w);
    const text = (cm: number) => String(fromCm(cm, unit));
    const next = (now: string, was: string | undefined, to: string | undefined) => (now === "" || now === was ? to ?? "" : now);
    const item = w && items.find((it) => it.id === w.id);
    setDraft((d) => ({
      ...d,
      w: next(d.w, old && text(old.widthCm), w && text(w.widthCm)),
      h: next(d.h, old && text(old.heightCm), w && text(w.heightCm)),
      location: next(d.location, old?.location, w?.location),
      qty: w ? String(w.left) : "1",
      ...(item ? { sides: (item.configuration?.category === "door" ? 3 : 4) as PreframeSides } : {}),
    }));
  };
  const openAdd = () => {
    setAdded(0);
    setTarget(undefined);
    setAdding(true);
  };
  const add = () => {
    if (!canAdd) return false;
    const row = newPreframeRow({
      widthCm: draftRow.widthCm,
      heightCm: draftRow.heightCm,
      qty: Math.max(1, Math.round(Number(draft.qty) || 1)),
      location: draft.location.trim(),
      sides: draft.sides,
      reference: target ? "" : `פריקסט ${order.rows.length + 1}`,
    });
    const linked = target ? linkFrame(row, items.find((it) => it.id === target.id)) : row;
    set((o) => ({ ...o, rows: [...o.rows, linked] }));
    setTarget(undefined);
    // The sill choice is usually the same along a job: keep it for the next one.
    setDraft((d) => ({ ...d, w: "", h: "", qty: "1", location: "" }));
    setAdded((n) => n + 1);
    return true;
  };

  const [importOpen, setImportOpen] = useState(false);
  const fromItems = rowsFromItems(items, order.rows);
  // Adds rows (never replaces): the sizes are a starting point to adjust; a row can be deleted.
  const copyFromItems = () => set((o) => ({ ...o, rows: [...o.rows, ...fromItems] }));

  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

  return (
    <div className="flex flex-col gap-3 min-w-0">
    <OrderActionBar
      title="פריקסטים ומשקופי עיוור"
      settings={onOpenSettings && { onClick: onOpenSettings, title: "ספקים — שם, טלפון, איש קשר" }}
      pricedPdf={order.pricePerM > 0 || order.blindPricePerM > 0 ? { onClick: () => onExportPdf(true), disabled: !anything } : { disabled: true, title: "מזינים מחיר למטר רץ כדי להפיק עותק עם מחירים" }}
      print={{ onClick: onPrintPdf, disabled: !anything, title: "ה-PDF לספק, להדפסה" }}
      pdf={{ onClick: () => onExportPdf(false), disabled: !anything }}
      whatsapp={{ onClick: onSendWhatsapp, phone, setupHint: "הגדרות ← ספקים", disabled: !anything }}
    />
    <Section
      title={view === "blind" ? "משקופי עיוור" : "פריקסטים"}
      subtitle={
        view === "preframes"
          ? "מסגרות שמותקנות בפתח לפני הכנסת החלון או הדלת. לכל פריקסט: רוחב, גובה, ועם סף תחתון או בלי (בלי סף = דלת)."
          : "משקופי עיוור: מידות החלון, ועם ארגז — גם רוחב וגובה הארגז (למעלה); מחובר או לא, סף תחתון וסוג העוגן. מידות הפרופילים (U, מרחק, שפה וסף) מוזנות פעם אחת לכל ההזמנה."
      }
    >
      {/* Which kind to order: both go on the same order and PDF */}
      <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:max-w-md" role="tablist" aria-label="סוג ההזמנה">
        {(
          [
            ["preframes", "פריקסטים", totals.pieces],
            ["blind", "משקופי עיוור", blind.pieces],
          ] as const
        ).map(([key, label, n]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${view === key ? "bg-white text-sky-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {label}
            <span className={`text-xs ${view === key ? "text-sky-500" : "text-slate-400"}`}>{n}</span>
          </button>
        ))}
      </div>

      {(view === "blind" ? blind.pieces : totals.pieces) > 0 && (
        <JobTotals
          totals={
            view === "blind"
              ? [
                  { label: "משקופי עיוור", value: String(blind.pieces) },
                  { label: "סה״כ מ״ר פתחים", value: m2Text(totalM2(order.blindRows)) },
                  { label: "סה״כ מטר משקוף", value: metersText(blind.meters) },
                  { label: "סה״כ מטר U", value: metersText(blind.uMeters) },
                  { label: "סה״כ לפני מע״מ", value: ils.format(blind.cost), note: order.blindPricePerM ? undefined : "חסר מחיר למטר רץ", tone: "price" },
                ]
              : [
                  { label: "פריקסטים", value: String(totals.pieces) },
                  { label: "סה״כ מ״ר פתחים", value: m2Text(totalM2(order.rows)) },
                  { label: "סה״כ מטר רץ", value: metersText(totals.meters) },
                  { label: "סה״כ לפני מע״מ", value: ils.format(totals.cost), note: order.pricePerM ? undefined : "חסר מחיר למטר רץ", tone: "price" },
                ]
          }
        />
      )}
      {view === "blind" ? (
        <BlindFramesSection order={order} set={set} unit={unit} adding={adding} onAddClose={() => setAdding(false)} items={items} />
      ) : (
      <>
      {/* Adding a pre-frame: a window over the page (the button is in the bar at the bottom) */}
      {adding && (
      <RfqModal
        dir="rtl"
        wide
        title="הוספת פריקסט"
        onClose={() => setAdding(false)}
        footer={
          <>
            <span className="me-auto self-center text-xs text-slate-500">{added ? `נוספו ${added} — אפשר להמשיך` : "Enter מוסיף ומשאיר את החלון פתוח"}</span>
            <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>
              סגירה
            </button>
            <button type="button" className="btn btn-secondary" onClick={add} disabled={!canAdd}>
              <Plus className="w-4 h-4" aria-hidden />
              הוסף ועוד אחד
            </button>
            <button type="button" className="btn btn-primary" onClick={() => { if (add()) setAdding(false); }} disabled={!canAdd}>
              <Plus className="w-4 h-4" aria-hidden />
              הוסף וסגור
            </button>
          </>
        }
      >
      <div className="grid gap-3">
        <div className="flex flex-col xl:flex-row gap-3 items-stretch">
          <div className="flex-1 min-w-0 grid gap-2 content-start">
            <WindowPicker unit={unit} value={target?.id} frames={frames} sizeCm={{ width: draftRow.widthCm, height: draftRow.heightCm }} onChange={pick} />
            <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_6rem] gap-2">
              <label className="grid gap-1 text-sm">
                <span className="text-slate-600">רוחב ({unitLabel})</span>
                <input autoFocus className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.w} onChange={(e) => setDraft({ ...draft, w: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-slate-600">גובה ({unitLabel})</span>
                <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.h} onChange={(e) => setDraft({ ...draft, h: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-slate-600">כמות</span>
                <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="numeric" value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-[1fr_15rem] gap-2 items-end">
              <label className="grid gap-1 text-sm col-span-2 sm:col-span-1">
                <span className="text-slate-600">מיקום</span>
                <input className={input} value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="סלון, חדר שינה…" />
              </label>
              <SillSwitch value={draft.sides} onChange={(v) => setDraft({ ...draft, sides: v })} />
            </div>
          </div>
          <div className="shrink-0 self-center rounded-lg bg-white border border-slate-200">
            <PreframeShape row={draftRow} format={fmt} />
          </div>
        </div>
      </div>
      </RfqModal>
      )}

      {/* More ways to add: from the quote's items, or from a file */}
      <div className="flex flex-wrap gap-1">
          {fromItems.length > 0 && (
            <button type="button" className="btn btn-ghost text-sky-800" onClick={copyFromItems}>
              <ClipboardCopy className="w-4 h-4" aria-hidden />
              העתקה מפריטי העבודה ({fromItems.length})
            </button>
          )}
          <button type="button" className="btn btn-ghost text-sky-800" onClick={() => setImportOpen(true)} title="Excel / CSV, או טבלה שהודבקה — כולל הנחיה ל-AI שמסדר קובץ לא מסודר">
            <FileUp className="w-4 h-4" aria-hidden />
            ייבוא מקובץ Excel
          </button>
        </div>
        {importOpen && (
          <PreframeImportDialog
            existingCount={order.rows.length}
            onClose={() => setImportOpen(false)}
            onImport={(rows) => {
              set((o) => ({ ...o, rows: [...o.rows, ...rows] }));
              setImportOpen(false);
            }}
          />
        )}

      {order.rows.length === 0 ? (
        <div className="text-sm text-slate-500 text-center py-6">עדיין אין פריקסטים. מוסיפים בכפתור ״הוספת פריקסט״ למטה.</div>
      ) : (
        <ul className="grid gap-2">
          {order.rows.map((r, i) => (
            <li key={r.id} className={`rounded-xl border bg-white p-3 grid gap-2 ${r.widthCm > 0 && r.heightCm > 0 ? "border-slate-200" : "border-amber-300 bg-amber-50/40"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-sm font-semibold tabular-nums shrink-0">{i + 1}</span>
                <WindowThumb window={windows.find((w) => w.id === r.lineId)} />
                <TextField value={r.reference} onCommit={(v) => patchRow(r.id, { reference: v })} placeholder="שם / מספר פריט" className="w-24 min-w-0 rounded-md border border-transparent hover:border-slate-200 focus:border-slate-300 px-2 py-1 font-semibold" ariaLabel="שם הפריקסט" />
                <WindowSelect className="min-w-0 flex-1 sm:max-w-xs" value={r.lineId} frameId={r.id} frames={frames} onChange={(id) => set((o) => ({ ...o, rows: o.rows.map((x) => (x.id === r.id ? linkFrame(x, items.find((it) => it.id === id)) : x)) }))} />
                <span className="hidden flex-1 sm:block" />
                <RowPrice meters={rowMeters(r)} pricePerM={order.pricePerM} />
                <button type="button" className="p-2 rounded-lg text-rose-600 hover:bg-rose-50" onClick={() => removeRow(r.id)} aria-label={`מחק פריקסט ${i + 1}`} title="מחק">
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <div className="flex flex-col xl:flex-row gap-3">
              <div className="flex-1 min-w-0 grid gap-2 content-start">
              <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_5rem] gap-2">
                <label className="grid gap-0.5 text-xs text-sky-800">
                  רוחב ({unitLabel})
                  <NumberField value={fromCm(r.widthCm, unit)} allowEmpty={false} onCommit={(v) => patchRow(r.id, { widthCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="רוחב" />
                </label>
                <label className="grid gap-0.5 text-xs text-sky-800">
                  גובה ({unitLabel})
                  <NumberField value={fromCm(r.heightCm, unit)} allowEmpty={false} onCommit={(v) => patchRow(r.id, { heightCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="גובה" />
                </label>
                <label className="grid gap-0.5 text-xs text-slate-500">
                  כמות
                  <NumberField value={r.qty} allowEmpty={false} onCommit={(v) => patchRow(r.id, { qty: Math.max(0, Math.round(v ?? 0)) })} className="text-base sm:text-sm py-1.5" ariaLabel="כמות" />
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-[1fr_15rem_1.5fr] gap-2 items-end">
                <label className="grid gap-0.5 text-xs text-slate-500">
                  מיקום
                  <TextField value={r.location} onCommit={(v) => patchRow(r.id, { location: v })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" ariaLabel="מיקום" />
                </label>
                <SillSwitch value={r.sides} onChange={(v) => patchRow(r.id, { sides: v })} />
                <label className="grid gap-0.5 text-xs text-slate-500 col-span-2 sm:col-span-1">
                  הערה
                  <TextField value={r.note} onCommit={(v) => patchRow(r.id, { note: v })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" ariaLabel="הערה" />
                </label>
              </div>
              {(hasShutter(r) || r.wallThicknessCm > 0) && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
                  <span className="flex-1 min-w-0">
                    {hasShutter(r) ? `הוזן כאן ארגז תריס (${fmt(r.shutterWidthCm)} × ${fmt(r.shutterHeightCm)}) — ארגז שייך למשקוף עיוור.` : ""}
                    {r.wallThicknessCm > 0 ? ` עובי קיר: ${fmt(r.wallThicknessCm)}.` : ""}
                  </span>
                  {hasShutter(r) && (
                    <button type="button" className="btn btn-secondary py-1" onClick={() => moveToBlind(r)}>
                      העבר למשקופי עיוור
                    </button>
                  )}
                </div>
              )}
              </div>
              <div className="shrink-0 self-center">
                <PreframeShape row={r} format={fmt} width={220} height={190} />
              </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      </>
      )}
      {/* Order details: supplier, material, price — printed on the order */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 border-t border-slate-100 pt-3">
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">ספק</span>
          {named.length > 0 ? (
            <select className={input} value={contact?.name ?? order.supplier} onChange={(e) => set((o) => ({ ...o, supplier: e.target.value }))}>
              {!contact && <option value={order.supplier}>{order.supplier || "בחירת ספק…"}</option>}
              {named.map((x) => (
                <option key={x.id} value={x.name}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : (
            <TextField value={order.supplier} onCommit={(v) => set((o) => ({ ...o, supplier: v }))} placeholder="שם הספק" className={input} />
          )}
        </label>
        <div className="grid gap-1 text-sm content-start">
          <span className="text-slate-600">טלפון / וואטסאפ</span>
          <div className="flex items-center gap-2 min-h-[2.5rem]">
            <span className={`flex-1 min-w-0 truncate ${phone?.trim() ? "text-slate-900" : "text-slate-400"}`} dir="ltr">
              {phone?.trim() || "לא הוגדר"}
            </span>
          </div>
        </div>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">חומר / פרופיל</span>
          <TextField value={order.material} onCommit={(v) => set((o) => ({ ...o, material: v }))} placeholder="למשל פח מגולוון 1.5 מ״מ" className={input} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">מחיר למטר רץ פריקסט (לפני מע״מ, פנימי)</span>
          <NumberField value={order.pricePerM || null} onCommit={(v) => set((o) => ({ ...o, pricePerM: Math.max(0, v ?? 0) }))} placeholder="לא חובה" className={`${input} text-end`} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">הערות להזמנה</span>
          <TextField value={order.notes} onCommit={(v) => set((o) => ({ ...o, notes: v }))} placeholder="מועד אספקה, צבע…" className={input} />
        </label>
      </div>
    </Section>
    <JobBottomBar
      add={{ label: view === "blind" ? "הוספת משקוף עיוור" : "הוספת פריקסט", onClick: openAdd }}
      facts={[
        ...(totals.pieces ? [{ label: "פריקסטים", value: `${totals.pieces} · ${num1.format(totals.meters)} מ׳` }] : []),
        ...(blind.pieces ? [{ label: "משקופי עיוור", value: `${blind.pieces} · ${num1.format(blind.meters)} מ׳` }, { label: "U", value: `${num1.format(blind.uMeters)} מ׳` }] : []),
      ]}
      total={{
        label: "סה״כ לפני מע״מ",
        value: ils.format(totals.cost + blind.cost),
        note: (totals.pieces > 0 && !order.pricePerM) || (blind.pieces > 0 && !order.blindPricePerM) ? "חסר מחיר למטר רץ" : undefined,
      }}
    />
    </div>
  );
}

/** With a bottom sill (4 sides) or without one (3 sides — a door). */
function SillSwitch({ value, onChange }: { value: PreframeSides; onChange: (v: PreframeSides) => void }) {
  return (
    <div className="grid gap-1 text-xs text-slate-500" role="group" aria-label="סף תחתון">
      <span>סף תחתון</span>
      <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-100 p-0.5">
        {(
          [
            [4, "עם סף"],
            [3, "בלי סף — דלת"],
          ] as const
        ).map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${value === v ? (v === 3 ? "bg-white text-amber-700 shadow-sm" : "bg-white text-sky-800 shadow-sm") : "text-slate-600 hover:text-slate-900"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
