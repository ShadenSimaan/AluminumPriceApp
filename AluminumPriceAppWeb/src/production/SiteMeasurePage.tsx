// מדידה בשטח — the windows of the quotation, measured again on site. A size typed here replaces the quotation's size in
// everything the job makes and orders (jobItems.ts); the price the customer approved does not change.
import { useMemo, useState } from "react";
import { AlertTriangle, Check, RotateCcw, Trash2 } from "lucide-react";
import type { AppState, LineItem, Quote } from "../types";
import { customerName, quoteDisplayNumber } from "../quote/status";
import { lineQuantity, parseLooseNumber } from "../quote/pricing";
import { RfqModal } from "../rfq/ui";
import { printProductionPdf, productionFilename, saveProductionPdf } from "./exports";
import { ils, num1 } from "./format";
import { itemShapes } from "./itemShapes";
import { jobItems, windowSections } from "./jobItems";
import { JobBottomBar } from "./JobBottomBar";
import { JobTotals, m2Text } from "./JobTotals";
import { JobWindow, JobWindowsProvider } from "./JobWindow";
import { OrderActionBar } from "./OrderActionBar";
import { addWindow, measurementNotices, measureProgress, projectOf, recalcGlass, removeWindow, setMeasurement, type MeasureContext } from "./siteMeasure";
import type { ProductionState, SiteMeasure } from "./types";
import { NumberField, Section, TextField } from "./ui";

type Props = {
  state: AppState;
  quote: Quote;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
  showToast: (message: string, variant?: "success" | "error" | "info") => void;
};

export default function SiteMeasurePage({ state, quote, onUpdateProduction, showToast }: Props) {
  const prod = state.production;
  const project = projectOf(prod, quote.id);
  const unit = state.dimensionUnit ?? "cm";
  const u = unit === "mm" ? "מ״מ" : "ס״מ";
  const show = (cm: number) => (unit === "mm" ? Math.round(cm * 10) : Math.round(cm * 100) / 100);
  const cm = (v: number) => (unit === "mm" ? v / 10 : v);
  const ctx: MeasureContext = useMemo(() => ({ profiles: state.profiles, shutterMotors: state.shutterMotors }), [state.profiles, state.shutterMotors]);
  const items = jobItems(quote.items, project);
  const quoted = useMemo(() => new Map(quote.items.map((it) => [it.id, it])), [quote.items]);
  const notices = useMemo(() => measurementNotices(prod, quote, ctx), [prod, quote, ctx]);
  const progress = measureProgress(quote, project);
  const [adding, setAdding] = useState(false);
  const area = items.reduce((s, it) => s + (parseLooseNumber(it.widthCm) * parseLooseNumber(it.heightCm) * lineQuantity(it)) / 1e4, 0);

  const save = (id: string, patch: Partial<SiteMeasure>) => onUpdateProduction((p) => setMeasurement(p, quote, id, patch, ctx));
  /** A window is checked once both its sizes were typed. */
  const saveSize = (id: string, key: "widthCm" | "heightCm", v: number | null) => {
    const m = project.measurements?.[id];
    const other = key === "widthCm" ? m?.heightCm : m?.widthCm;
    if (v != null && !(v > 0)) return showToast("המידה צריכה להיות גדולה מאפס", "error");
    save(id, { [key]: v == null ? undefined : cm(v), ...(v != null && other != null ? { done: true } : {}) });
  };
  const rename = (it: LineItem, v: string) => {
    const name = v.trim();
    if (name && items.some((x) => x.id !== it.id && x.jobName === name)) return showToast(`השם ${name} כבר שייך לחלון אחר בעבודה`, "error");
    save(it.id, { reference: name || undefined });
  };

  const customer = customerName(state.customers, quote.customerId);
  const file = (ext: "pdf" | "csv") => productionFilename("site_measure", customer, quoteDisplayNumber(quote), ext);
  const build = async () => {
    const m = await import("./pdf/siteMeasurePdf");
    return m.buildSiteMeasurePdf(m.measureRows(quote, project), { customerName: customer, quoteLabel: `הצעה מס׳ ${quoteDisplayNumber(quote)}`, dateMs: Date.now(), shapes: itemShapes(items) }, unit);
  };
  const run = async (what: () => Promise<{ success: boolean; error?: string; savedPath?: string }>, saved: boolean) => {
    try {
      const res = await what();
      if (!res.success) showToast(`שגיאה: ${res.error ?? ""}`, "error");
      else if (saved) showToast(`נשמר: ${res.savedPath ?? ""}`, "success");
    } catch (e) {
      showToast(`שגיאה ביצירת המסמך: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  };

  return (
    <JobWindowsProvider items={quote.items} project={project}>
      <div className="flex w-full min-w-0 flex-col gap-3">
        <OrderActionBar
          title="מדידה בשטח"
          print={{ onClick: () => run(async () => printProductionPdf(await build(), file("pdf")), false) }}
          pdf={{ label: "דף מדידה PDF", shortLabel: "PDF", onClick: () => run(async () => saveProductionPdf(await build(), "site_measure", file("pdf"), state.pdfSaveFolder), true) }}
        />

        {notices.length > 0 && (
          <section className="grid gap-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="measure-notices">
            <h3 className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              לא השתנה אוטומטית — לבדוק
            </h3>
            <ul className="grid gap-1">
              {notices.map((n) => (
                <li key={n.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0">{n.text}</span>
                  {n.fix === "glass" && (
                    <button type="button" className="btn btn-secondary py-0.5 text-xs" onClick={() => onUpdateProduction((p) => recalcGlass(p, quote, n.lineId!, ctx))}>
                      חישוב מחדש לפי המדידה
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <Section title="מידות החלונות" subtitle="המידות מההצעה מופיעות באפור. מקלידים את המידה שנמדדה, או מסמנים ״נכון״ כשהמידה מההצעה מתאימה. הזכוכית, החומר, הפרזול, המנועים והחיתוך מתעדכנים מיד; המחיר ללקוח לא משתנה.">
          <JobTotals
            totals={[
              { label: "חלונות ודלתות", value: String(items.reduce((s, it) => s + lineQuantity(it), 0)), note: `${items.length} שורות` },
              { label: "סה״כ מ״ר", value: m2Text(area) },
            ]}
          />
          <div className="job-list">
            <table className="job-table">
              <thead>
                <tr>
                  <th>חלון</th>
                  <th>שם ומיקום</th>
                  <th className="num">בהצעה ({u})</th>
                  <th className="num">רוחב ({u})</th>
                  <th className="num">גובה ({u})</th>
                  <th className="num">הפרש</th>
                  <th className="num">כמות</th>
                  <th>הערה</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const m = project.measurements?.[it.id];
                  const q = quoted.get(it.id);
                  const qw = q ? parseLooseNumber(q.widthCm) : 0;
                  const qh = q ? parseLooseNumber(q.heightCm) : 0;
                  const dw = q ? parseLooseNumber(it.widthCm) - qw : 0;
                  const dh = q ? parseLooseNumber(it.heightCm) - qh : 0;
                  const diff = (d: number) => `${d > 0 ? "+" : ""}${show(d)}`;
                  const sections = windowSections(it);
                  const sum = sections && m?.sections?.every((s) => s != null) ? m.sections.reduce<number>((s, v) => s + (v ?? 0), 0) : null;
                  const total = sections ? parseLooseNumber(sections.direction === "columns" ? it.widthCm : it.heightCm) : 0;
                  return (
                    <tr key={it.id} data-measure-row className={m?.done ? "bg-emerald-50/50" : ""}>
                      <td className="wide">
                        <JobWindow
                          lineId={it.id}
                          badge={it.jobExtra && <span className="ms-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-1.5 text-[10px] font-normal leading-4 text-amber-900">לא בהצעת המחיר</span>}
                        >
                          <span className="line-clamp-2 block max-w-[14rem] text-xs font-normal text-slate-500">{it.customerDescription || it.profileName || it.details}</span>
                        </JobWindow>
                      </td>
                      <td data-label="שם ומיקום">
                        <span className="grid gap-1">
                          <TextField className="w-24" dir="ltr" value={it.jobName ?? ""} onCommit={(v) => rename(it, v)} ariaLabel="שם החלון" />
                          <TextField className="w-24" value={it.location ?? ""} onCommit={(v) => save(it.id, { location: v.trim() || undefined })} ariaLabel="מיקום" placeholder="מיקום" />
                        </span>
                      </td>
                      <td data-label={`בהצעה (${u})`} className="num text-slate-500">
                        {q ? <bdi dir="ltr" className="whitespace-nowrap">{show(qw) || "—"} × {show(qh) || "—"}</bdi> : "—"}
                      </td>
                      <td data-label={`רוחב (${u})`} className="num">
                        <NumberField className="w-20 text-base sm:text-sm" value={m?.widthCm != null ? show(m.widthCm) : null} placeholder={qw ? String(show(qw)) : "חסר"} onCommit={(v) => saveSize(it.id, "widthCm", v)} ariaLabel={`רוחב ${it.jobName}`} />
                      </td>
                      <td data-label={`גובה (${u})`} className="num">
                        <NumberField className="w-20 text-base sm:text-sm" value={m?.heightCm != null ? show(m.heightCm) : null} placeholder={qh ? String(show(qh)) : "חסר"} onCommit={(v) => saveSize(it.id, "heightCm", v)} ariaLabel={`גובה ${it.jobName}`} />
                      </td>
                      <td data-label="הפרש" className={`num ${dw || dh ? "font-semibold text-amber-800" : "text-slate-400"}`}>
                        {dw || dh ? <bdi dir="ltr" className="whitespace-nowrap">{diff(dw)} / {diff(dh)}</bdi> : "—"}
                      </td>
                      <td data-label="כמות" className="num">
                        <NumberField className="w-14" value={m?.qty ?? null} placeholder={q ? String(lineQuantity(q)) : "1"} onCommit={(v) => save(it.id, { qty: v == null ? undefined : Math.max(0, Math.round(v)) })} ariaLabel="כמות" title="0 = החלון לא מבוצע" />
                      </td>
                      <td data-label="הערה" className={sections ? "wide" : ""}>
                        <span className="grid gap-1">
                          <TextField className="w-full min-w-[7rem]" value={m?.note ?? ""} onCommit={(v) => save(it.id, { note: v.trim() || undefined })} ariaLabel="הערה" />
                          {sections && (
                            <span className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
                              {sections.direction === "columns" ? "חלוקה משמאל לימין" : "חלוקה מלמעלה למטה"}
                              <span className="flex flex-wrap gap-1" dir="ltr">
                                {sections.sizes.map((s, i) => (
                                  <NumberField
                                    key={i}
                                    className="!w-14 !px-1 !py-0.5 text-xs"
                                    value={m?.sections?.[i] != null ? show(m.sections[i]!) : null}
                                    placeholder={String(show(s))}
                                    ariaLabel={`חלק ${i + 1}`}
                                    onCommit={(v) => {
                                      const next = sections.sizes.map((_, k) => (k === i ? (v != null && v > 0 ? cm(v) : null) : m?.sections?.[k] ?? null));
                                      save(it.id, { sections: next.some((x) => x != null) ? next : undefined });
                                    }}
                                  />
                                ))}
                              </span>
                              {((sum != null && Math.abs(sum - total) > 0.05) || (sum == null && (m?.sections ?? []).reduce<number>((s, v) => s + (v ?? 0), 0) >= total && Boolean(m?.sections))) && (
                                <span className="text-rose-700">סכום החלקים לא מתאים ל-{show(total)}</span>
                              )}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap">
                        <button type="button" aria-pressed={Boolean(m?.done)} className={`btn py-1 ${m?.done ? "border-emerald-600 bg-emerald-600 text-white" : "btn-secondary"}`} onClick={() => save(it.id, { done: m?.done ? undefined : true })} title="המידות נבדקו בשטח">
                          <Check className="h-4 w-4" aria-hidden />
                          {m?.done ? "נמדד" : "נכון"}
                        </button>
                        {q && m && (m.widthCm != null || m.heightCm != null || m.qty != null || m.sections) && (
                          <button type="button" className="btn btn-ghost px-1.5" title="חזרה למידות ההצעה" aria-label="חזרה למידות ההצעה" onClick={() => save(it.id, { widthCm: undefined, heightCm: undefined, qty: undefined, sections: undefined, done: undefined })}>
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                        {it.jobExtra && (
                          <button type="button" className="btn btn-ghost px-1.5 text-rose-600" title="מחיקת החלון" aria-label="מחיקת החלון" onClick={() => window.confirm(`למחוק את ${it.jobName} מהעבודה?`) && onUpdateProduction((p) => removeWindow(p, quote, it.id, ctx))}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        <JobBottomBar
          add={{ label: "הוספת חלון", title: "חלון שנמצא בשטח ואינו בהצעה", onClick: () => setAdding(true) }}
          facts={[
            { label: "נמדדו", value: `${progress.done} מתוך ${progress.total}`, tone: progress.done === progress.total ? "good" : "warn" },
            { label: "שונים מההצעה", value: String(progress.changed) },
            { label: "מ״ר", value: num1.format(area) },
          ]}
          total={{ label: "מחיר ההצעה (לא משתנה)", value: ils.format(quote.totals?.grand ?? 0) }}
        />
        {adding && (
          <AddWindowDialog
            items={items}
            unit={u}
            onClose={() => setAdding(false)}
            onAdd={(like, m) => {
              const size = { ...m, widthCm: cm(m.widthCm!), heightCm: cm(m.heightCm!) };
              onUpdateProduction((p) => addWindow(p, quote, like, size, ctx));
              showToast("החלון נוסף לעבודה. הוא לא בהצעת המחיר", "success");
              setAdding(false);
            }}
          />
        )}
      </div>
    </JobWindowsProvider>
  );
}

function AddWindowDialog({ items, unit, onAdd, onClose }: { items: LineItem[]; unit: string; onAdd: (like: string, m: SiteMeasure) => void; onClose: () => void }) {
  const [d, setD] = useState({ like: items[0]?.id ?? "", w: "", h: "", qty: "1", location: "" });
  const n = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
  const ok = Boolean(d.like) && n(d.w) > 0 && n(d.h) > 0;
  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
  const field = (key: "w" | "h" | "qty" | "location", label: string, auto = false) => (
    <label className="grid gap-1 text-sm text-slate-600">
      {label}
      <input autoFocus={auto} className={input} dir={key === "location" ? undefined : "ltr"} inputMode={key === "location" ? undefined : "decimal"} value={d[key]} onChange={(e) => setD({ ...d, [key]: e.target.value })} />
    </label>
  );
  return (
    <RfqModal
      dir="rtl"
      title="הוספת חלון לעבודה"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            סגירה
          </button>
          <button type="button" className="btn btn-primary" disabled={!ok} onClick={() => onAdd(d.like, { widthCm: n(d.w), heightCm: n(d.h), qty: Math.max(1, Math.round(n(d.qty)) || 1), location: d.location.trim() || undefined, done: true })}>
            הוספה
          </button>
        </>
      }
    >
      <div className="grid gap-3">
        <p className="text-sm text-slate-500">החלון ייכנס לייצור, להזמנות ולעלויות. הוא לא נוסף להצעת המחיר — אם הלקוח צריך לשלם עליו, מעדכנים את ההצעה.</p>
        <label className="grid gap-1 text-sm text-slate-600">
          כמו איזה חלון (סוג, סדרה וזכוכית)
          <select className={input} value={d.like} onChange={(e) => setD({ ...d, like: e.target.value })}>
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {[it.jobName, it.location, it.profileName].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
        <JobWindow lineId={d.like} />
        <div className="grid grid-cols-3 gap-2">
          {field("w", `רוחב (${unit})`, true)}
          {field("h", `גובה (${unit})`)}
          {field("qty", "כמות")}
        </div>
        {field("location", "מיקום")}
      </div>
    </RfqModal>
  );
}
