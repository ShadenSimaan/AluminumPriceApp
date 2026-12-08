// Customer choice for the order pages (glass, profiles, hardware, motors, cutting): a bar with the chosen customer
// (or "all approved jobs") and a button that opens the full customer list — the same columns and order as the
// customers page — to pick from.
import { useState } from "react";
import { Check, Search, Users, X } from "lucide-react";
import { quoteDisplayNumber } from "../quote/status";
import { RfqModal } from "../rfq/ui";
import type { CustomerJobs } from "./customerJobs";

const fmtCurrency = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const fmtDate = new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" });

export function CustomerPicker({
  customers,
  selectedId,
  onSelect,
  badge,
}: {
  customers: CustomerJobs[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Extra count per customer (e.g. orders already made) with its column title. */
  badge?: (c: CustomerJobs) => { count: number; title: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const selected = customers.find((c) => c.id === selectedId);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-2 font-semibold">
        <Users className="w-4 h-4 text-sky-700" aria-hidden />
        לקוח
      </div>
      {selected ? (
        <span className="inline-flex items-center gap-2 ps-1.5 pe-1 py-1 rounded-xl border border-sky-600 bg-sky-600 text-white text-sm shadow-sm min-w-0">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/20 text-xs font-bold shrink-0" aria-hidden>
            {selected.name.charAt(0) || "?"}
          </span>
          <span className="font-medium break-words min-w-0">{selected.name}</span>
          {selected.phone && (
            <span className="text-xs text-white/80 tabular-nums" dir="ltr">
              {selected.phone}
            </span>
          )}
          <button type="button" className="rounded-lg p-1 hover:bg-white/20" onClick={() => onSelect(null)} aria-label="ביטול בחירת הלקוח" title="חזרה לכל העבודות שאושרו">
            <X className="w-4 h-4" />
          </button>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
          <Check className="w-4 h-4 text-emerald-600" aria-hidden />
          מוצגות כל העבודות שאושרו
        </span>
      )}
      <span className="flex-1" />
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        <Users className="w-4 h-4" aria-hidden />
        {selected ? "החלפת לקוח" : "בחירה מרשימת הלקוחות"}
      </button>
      {open && (
        <CustomerListDialog
          customers={customers}
          selectedId={selectedId}
          badge={badge}
          onClose={() => setOpen(false)}
          onSelect={(id) => {
            onSelect(id);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function CustomerListDialog({
  customers,
  selectedId,
  badge,
  onSelect,
  onClose,
}: {
  customers: CustomerJobs[];
  selectedId: string | null;
  badge?: (c: CustomerJobs) => { count: number; title: string } | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  return (
    <RfqModal
      title={`רשימת הלקוחות (${customers.length})`}
      onClose={onClose}
      dir="rtl"
      wide
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => onSelect(null)}>
            <Check className="w-4 h-4" aria-hidden />
            כל העבודות שאושרו
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            סגירה
          </button>
        </>
      }
    >
      <CustomerTable customers={customers} selectedId={selectedId} badge={badge} onSelect={onSelect} autoFocus />
    </RfqModal>
  );
}

/**
 * The customer list as on the customers page (name, phone, email, saved / approved quotations, last quotation and
 * its amount), with search; a click on a row chooses the customer.
 */
export function CustomerTable({
  customers,
  selectedId,
  badge,
  onSelect,
  autoFocus,
  actionLabel = "בחירה",
}: {
  customers: CustomerJobs[];
  selectedId?: string | null;
  badge?: (c: CustomerJobs) => { count: number; title: string } | null;
  onSelect: (id: string) => void;
  autoFocus?: boolean;
  actionLabel?: string;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const digits = term.replace(/\D/g, "");
  const shown = term
    ? customers.filter(
        (c) =>
          [c.name, c.email].join(" ").toLowerCase().includes(term) ||
          (!!digits && c.phone.replace(/\D/g, "").includes(digits)) ||
          c.quotes.some((q) => quoteDisplayNumber(q).includes(term))
      )
    : customers;
  const badgeTitle = customers.map((c) => badge?.(c)?.title).find(Boolean);

  return (
    <div className="grid gap-3 min-w-0">
      <label className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden />
        <input
          type="search"
          autoFocus={autoFocus}
          className="w-full rounded-lg border border-slate-300 bg-white ps-8 pe-3 py-2 text-sm"
          placeholder="חיפוש לפי שם, טלפון, אימייל או מס׳ הצעה"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && shown.length === 1) onSelect(shown[0].id);
          }}
        />
      </label>
      <div className="overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full text-sm min-w-[720px]">
          <thead className="bg-slate-50/95 border-b border-slate-200/80 text-slate-700">
            <tr>
              <th className="text-right font-medium px-3 py-2.5">שם</th>
              <th className="text-right font-medium px-3 py-2.5">טלפון</th>
              <th className="text-right font-medium px-3 py-2.5">אימייל</th>
              <th className="text-right font-medium px-3 py-2.5">הצעות שמורות</th>
              <th className="text-right font-medium px-3 py-2.5">אושרו</th>
              {badgeTitle && <th className="text-right font-medium px-3 py-2.5">{badgeTitle}</th>}
              <th className="text-right font-medium px-3 py-2.5">הצעה אחרונה</th>
              <th className="text-right font-medium px-3 py-2.5">סכום אחרון</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-500">
                  {term ? "אין לקוחות שמתאימים לחיפוש" : "אין לקוחות עדיין"}
                </td>
              </tr>
            ) : (
              shown.map((c) => {
                const on = c.id === selectedId;
                const extra = badge?.(c);
                return (
                  <tr key={c.id} className={`cursor-pointer transition-colors ${on ? "bg-sky-50" : "bg-white hover:bg-slate-50/70"}`} onClick={() => onSelect(c.id)}>
                    <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">{c.name}</td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap" dir="ltr" style={{ textAlign: "right" }}>
                      {c.phone}
                    </td>
                    <td className="px-3 py-2 max-w-[14rem] truncate" dir="ltr" style={{ textAlign: "right" }} title={c.email || undefined}>
                      {c.email}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{c.quotes.length || <span className="text-xs text-slate-400">אין</span>}</td>
                    <td className="px-3 py-2">
                      {c.approved > 0 ? (
                        <span className="text-[11px] rounded-full px-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200">✓{c.approved}</span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    {badgeTitle && <td className="px-3 py-2 tabular-nums">{extra?.count || <span className="text-xs text-slate-400">—</span>}</td>}
                    <td className="px-3 py-2 whitespace-nowrap">{c.last ? fmtDate.format(new Date(c.last)) : ""}</td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">{c.lastTotal != null ? fmtCurrency.format(c.lastTotal) : ""}</td>
                    <td className="px-3 py-2 text-end">
                      <button
                        type="button"
                        className={`btn ${on ? "btn-primary" : "btn-secondary"} py-1`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(c.id);
                        }}
                      >
                        {on ? "נבחר" : actionLabel}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
