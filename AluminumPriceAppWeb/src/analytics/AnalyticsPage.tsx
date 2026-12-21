// ניתוח נתונים — revenue, costs and profit of approved jobs, by month, year and customer. Quotations marked
// לא אושרה, drafts and sent quotes are left out of every figure. Approved value and payments received stay apart.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft } from "lucide-react";
import type { AppState } from "../types";
import { quoteDisplayNumber } from "../quote/status";
import { byCustomer, monthly, projectFigures, yearly, yearTotals } from "./analytics";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("he-IL", { notation: "compact", maximumFractionDigits: 1 });
const MONTHS = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
/** Categorical slots 1 and 2 (validated pair): approved revenue and received payments. */
const C_REVENUE = "#257de0";
const C_RECEIVED = "#f47230";

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

export default function AnalyticsPage({ state, onOpenProject }: { state: AppState; onOpenProject: (quoteId: string) => void }) {
  const all = useMemo(() => projectFigures(state), [state.quotes, state.production, state.profiles, state.shutterMotors, state.customers]); // eslint-disable-line react-hooks/exhaustive-deps
  const thisYear = new Date().getFullYear();
  const years = useMemo(() => {
    const ys = yearly(all).map((y) => y.year);
    return ys.includes(thisYear) ? ys : [thisYear, ...ys];
  }, [all, thisYear]);
  const [year, setYear] = useState(thisYear);
  const totals = useMemo(() => yearTotals(all, year), [all, year]);
  const months = useMemo(() => monthly(all, year), [all, year]);
  const perYear = useMemo(() => yearly(all), [all]);
  const customers = useMemo(() => byCustomer(all, year), [all, year]);
  const [openCustomer, setOpenCustomer] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...months.map((m) => Math.max(m.revenue, m.received)));

  return (
    <div className="grid gap-4 w-full min-w-0">
      <section className="card p-4 sm:p-5 grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold">ניתוח נתונים</h2>
            <p className="text-sm text-slate-500">עבודות שאושרו בלבד — הצעות שלא אושרו אינן נספרות. הכנסות לפני מע״מ.</p>
          </div>
          <select className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="שנה">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Kpi label={`הכנסות ${year}`} value={money.format(totals.revenue)} hint={`${totals.count === 1 ? "עבודה אחת" : `${totals.count} עבודות`} · ${money.format(totals.value)} כולל מע״מ`} />
          <Kpi label="עלויות" value={money.format(totals.cost)} hint="לפי ייצור ועלויות" />
          <Kpi label="רווח" value={money.format(totals.profit)} hint={`שיעור רווח ${pct(totals.profit, totals.revenue)}`} tone={totals.profit < 0 ? "bad" : undefined} />
          <Kpi label="התקבל בפועל" value={money.format(totals.received)} hint={`מתוך ${money.format(totals.value)} · יתרה ${money.format(Math.max(0, totals.value - totals.received))}`} />
        </div>
      </section>

      <section className="card p-4 sm:p-5 grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">לפי חודש · {year}</h3>
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <Legend color={C_REVENUE} label="הכנסות שאושרו" />
            <Legend color={C_RECEIVED} label="תשלומים שהתקבלו" />
            <button type="button" className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setTable((t) => !t)} aria-pressed={table}>
              {table ? "גרף" : "טבלה"}
            </button>
          </div>
        </div>
        {table ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-500 text-xs">
                  <th className="text-start py-1.5">חודש</th>
                  <th className="text-start py-1.5">עבודות</th>
                  <th className="text-start py-1.5">הכנסות</th>
                  <th className="text-start py-1.5">התקבל</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {months.map((m) => (
                  <tr key={m.month}>
                    <td className="py-1.5">{MONTHS[m.month]}</td>
                    <td className="py-1.5">{m.count || "—"}</td>
                    <td className="py-1.5">{m.revenue ? money.format(m.revenue) : "—"}</td>
                    <td className="py-1.5">{m.received ? money.format(m.received) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-12 gap-1 sm:gap-2 items-end h-44 border-b border-slate-200" role="img" aria-label="הכנסות ותשלומים לפי חודש">
            {months.map((m) => (
              <div key={m.month} className="group relative h-full flex flex-col justify-end items-center">
                <div className="flex items-end gap-[2px] h-full w-full justify-center">
                  <span className="w-[42%] max-w-[14px] rounded-t" style={{ height: `${(m.revenue / max) * 100}%`, minHeight: m.revenue ? 2 : 0, background: C_REVENUE }} />
                  <span className="w-[42%] max-w-[14px] rounded-t" style={{ height: `${(m.received / max) * 100}%`, minHeight: m.received ? 2 : 0, background: C_RECEIVED }} />
                </div>
                {(m.revenue > 0 || m.received > 0) && (
                  <div className="pointer-events-none absolute bottom-full mb-1 hidden group-hover:block z-10 whitespace-nowrap rounded-lg bg-slate-900 text-white text-xs px-2 py-1 shadow">
                    {MONTHS[m.month]} · הכנסות {money.format(m.revenue)} · התקבל {money.format(m.received)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {!table && (
          <div className="grid grid-cols-12 gap-1 sm:gap-2 -mt-1">
            {months.map((m) => (
              <div key={m.month} className="text-center text-[10px] sm:text-xs text-slate-500">
                {MONTHS[m.month]}
                {m.revenue > 0 && <div className="hidden sm:block text-[10px] text-slate-400 tabular-nums">{compact.format(m.revenue)}</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card p-4 sm:p-5 grid gap-3">
        <h3 className="font-semibold">לפי לקוח ועבודה · {year}</h3>
        {customers.length === 0 ? (
          <div className="text-sm text-slate-500 text-center py-6">אין עבודות שאושרו בשנה זו.</div>
        ) : (
          <ul className="grid divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {customers.map((c) => {
              const open = openCustomer === c.customerId;
              return (
                <li key={c.customerId} className="bg-white">
                  <button type="button" className="w-full flex items-center gap-3 px-3 py-2.5 text-start hover:bg-slate-50" onClick={() => setOpenCustomer(open ? null : c.customerId)} aria-expanded={open}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium truncate">{c.customer}</span>
                      <span className="block text-xs text-slate-500 tabular-nums">
                        הכנסות {money.format(c.revenue)} · עלויות {money.format(c.cost)} · רווח <span className={c.profit < 0 ? "text-rose-700" : ""}>{money.format(c.profit)}</span> ({pct(c.profit, c.revenue)}) · התקבל {money.format(c.received)}
                      </span>
                    </span>
                    <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  {open && (
                    <ul className="bg-slate-50 border-t border-slate-100 divide-y divide-slate-100">
                      {c.projects.map((p) => (
                        <li key={p.quote.id}>
                          <button type="button" className="w-full flex items-center gap-3 ps-6 pe-3 py-2 text-start hover:bg-sky-50" onClick={() => onOpenProject(p.quote.id)}>
                            <span className="min-w-0 flex-1 text-sm">
                              <span className="font-medium">הצעה {quoteDisplayNumber(p.quote)}</span>
                              <span className="block text-xs text-slate-500 tabular-nums">
                                {money.format(p.revenue)} · עלות {money.format(p.cost)} · רווח {money.format(p.profit)} · התקבל {money.format(p.received)} מתוך {money.format(p.value)}
                              </span>
                            </span>
                            <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {perYear.length > 0 && (
        <section className="card p-4 sm:p-5 grid gap-3">
          <h3 className="font-semibold">לפי שנה</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[32rem]">
              <thead>
                <tr className="text-slate-500 text-xs">
                  <th className="text-start py-1.5">שנה</th>
                  <th className="text-start py-1.5">עבודות</th>
                  <th className="text-start py-1.5">הכנסות</th>
                  <th className="text-start py-1.5">עלויות</th>
                  <th className="text-start py-1.5">רווח</th>
                  <th className="text-start py-1.5">התקבל</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {perYear.map((y) => (
                  <tr key={y.year} className={y.year === year ? "bg-sky-50/60" : ""}>
                    <td className="py-1.5 font-medium">{y.year}</td>
                    <td className="py-1.5">{y.count}</td>
                    <td className="py-1.5">{money.format(y.revenue)}</td>
                    <td className="py-1.5">{money.format(y.cost)}</td>
                    <td className="py-1.5">
                      {money.format(y.profit)} <span className="text-xs text-slate-400">{pct(y.profit, y.revenue)}</span>
                    </td>
                    <td className="py-1.5">{money.format(y.received)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 min-w-0">
      <span className="block text-xs text-slate-500">{label}</span>
      <span className={`block text-lg font-bold tabular-nums leading-tight mt-0.5 ${tone === "bad" ? "text-rose-700" : ""}`}>{value}</span>
      {hint && <span className="block text-[11px] text-slate-500 truncate">{hint}</span>}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      {label}
    </span>
  );
}
