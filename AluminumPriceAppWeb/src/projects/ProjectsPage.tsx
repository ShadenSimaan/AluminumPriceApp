// עבודות ביצוע — every approved quotation, grouped by customer in one vertical list. A quotation joins this list the
// moment it is marked אושרה (nothing is copied), and leaves it when its status changes back.
import { useMemo, useState } from "react";
import { ChevronLeft, Factory, Search, Truck } from "lucide-react";
import type { AppState } from "../types";
import { QuoteLogo } from "../pages/QuoteIdentity";
import { quoteDisplayNumber } from "../quote/status";
import { customerInitials } from "../pages/customerUi";
import { approvedAt, paidTotal, projectPayments, projectsByCustomer } from "./projects";

const money = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "short", year: "numeric" });

export default function ProjectsPage({
  state,
  onOpenProject,
  onOpenCustomers,
  onOpenAllRequests,
}: {
  state: AppState;
  onOpenProject: (quoteId: string) => void;
  onOpenCustomers: () => void;
  /** Supplier requests that belong to no job (made before עבודות ביצוע existed). */
  onOpenAllRequests?: () => void;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => projectsByCustomer(state), [state]);
  const shown = useMemo(() => {
    const t = query.trim().toLowerCase();
    if (!t) return groups;
    return groups.filter(
      (g) =>
        [g.customer.name, g.customer.phone].filter(Boolean).join(" ").toLowerCase().includes(t) ||
        g.projects.some((q) => quoteDisplayNumber(q).includes(t) || `${q.title ?? ""} ${q.name ?? ""}`.toLowerCase().includes(t) || q.items.some((it) => (it.location ?? "").toLowerCase().includes(t)))
    );
  }, [groups, query]);
  const looseRequests = state.supplierRequests.filter((r) => !r.projectQuoteId && !state.quotes.some((q) => q.items.some((it) => it.supplierCost?.requestId === r.id))).length;

  return (
    <section className="card p-4 sm:p-5 w-full min-w-0 grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">עבודות ביצוע</h2>
          <p className="text-sm text-slate-500">הצעות שאושרו. בכל עבודה: ייצור ועלויות, הזמנת חומר, זכוכית, פרזול, מנועים, ארגזים ותריסים, פריקסטים ומידות חיתוך (ובעבודת EKLIEN — בקשה לספק).</p>
        </div>
        {looseRequests > 0 && onOpenAllRequests && (
          <button type="button" className="btn btn-ghost px-2 shrink-0" onClick={onOpenAllRequests} title="בקשות לספק שלא שויכו לעבודה">
            <Truck className="w-4 h-4" aria-hidden />
            <span className="hidden sm:inline">בקשות ללא עבודה</span>
            <span className="text-xs rounded-full bg-slate-200 px-1.5">{looseRequests}</span>
          </button>
        )}
      </div>

      {groups.length > 0 && (
        <label className="relative">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש לפי לקוח, מספר הצעה או מיקום"
            aria-label="חיפוש עבודה"
            className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm"
          />
        </label>
      )}

      {groups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center grid gap-3 justify-items-center">
          <Factory className="w-8 h-8 text-slate-300" aria-hidden />
          <div className="text-slate-600">עדיין אין עבודות. הצעת מחיר שמסומנת ״אושרה״ מופיעה כאן אוטומטית.</div>
          <button type="button" className="btn btn-secondary" onClick={onOpenCustomers}>
            להצעות המחיר
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="text-center text-slate-500 py-8 text-sm">אין עבודות שמתאימות לחיפוש.</div>
      ) : (
        <ul className="grid gap-3">
          {shown.map((g) => (
            <li key={g.customer.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center gap-3 px-3 py-2.5 bg-slate-50 border-b border-slate-200">
                <span className="shrink-0 w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-bold grid place-items-center text-xs" aria-hidden>
                  {customerInitials(g.customer.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold truncate">{g.customer.name}</div>
                  <div className="text-xs text-slate-500">
                    {g.projects.length === 1 ? "עבודה אחת" : `${g.projects.length} עבודות`} · <span className="tabular-nums">{money.format(g.value)}</span>
                  </div>
                </div>
              </div>
              <ul className="divide-y divide-slate-100">
                {g.projects.map((q) => {
                  const paid = paidTotal(projectPayments(state, q.id));
                  const value = q.totals?.grand ?? 0;
                  return (
                    <li key={q.id}>
                      <button type="button" className="w-full flex items-center gap-3 px-3 py-3 text-start hover:bg-sky-50/50" onClick={() => onOpenProject(q.id)}>
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">
                            הצעה <span className="tabular-nums">{quoteDisplayNumber(q)}</span>
                            {q.title?.trim() && q.title.trim() !== "הצעת מחיר" && <span className="text-slate-500 font-normal"> · {q.title.trim()}</span>}
                            {q.name && <span> · {q.name}</span>}
                          </span>
                          <span className="block text-xs text-slate-500">
                            אושרה {dateFmt.format(approvedAt(q))} · {q.items.length} פריטים · <span className="tabular-nums">{money.format(value)}</span>
                          </span>
                          <QuoteLogo quote={q} state={state} />
                          {value > 0 && (
                            <span className="mt-1.5 flex items-center gap-2">
                              <span className="h-1.5 flex-1 max-w-[10rem] rounded-full bg-slate-100 overflow-hidden">
                                <span className="block h-full bg-emerald-500" style={{ width: `${Math.min(100, Math.round((paid / value) * 100))}%` }} />
                              </span>
                              <span className="text-[11px] text-slate-500 tabular-nums">{paid ? `התקבל ${money.format(paid)}` : "טרם התקבל תשלום"}</span>
                            </span>
                          )}
                        </span>
                        <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
