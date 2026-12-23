import { useMemo } from "react";
import type { LineItem } from "../types";
import { completeSupplierGaps, removeSupplierGaps, supplierGaps } from "./supplierGap";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

/**
 * EKLIEN windows whose price is under the supplier's quote: which ones, what the price list does not cover, and one
 * action that adds the difference. Internal, never on the customer's documents.
 */
export function SupplierGapCard({ items, onApply }: { items: LineItem[]; onApply: (items: LineItem[]) => void }) {
  const gaps = useMemo(() => supplierGaps(items), [items]);
  const missing = gaps.filter((g) => g.status === "missing");
  const done = gaps.filter((g) => g.status === "done");
  const changed = gaps.filter((g) => g.status === "changed");
  if (!missing.length && !done.length) return null;
  const shown = missing.length ? missing : done;
  const total = shown.reduce((s, g) => s + g.sellIls, 0);
  return (
    <section className={`mb-3 rounded-lg border px-3 py-2.5 text-sm ${missing.length ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-slate-50 text-slate-800"}`} data-testid="supplier-gap">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {missing.length ? `חסר במחיר לעומת הצעת הספק: ${ils.format(total)} לפני מע״מ` : `נוספה השלמה להצעת הספק: ${ils.format(total)} לפני מע״מ`}
        </h3>
        {missing.length ? (
          <button type="button" className="btn btn-primary" onClick={() => onApply(completeSupplierGaps(items))}>
            הוספת ההפרש לפריטים
          </button>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={() => onApply(removeSupplierGaps(items))}>
            חזרה למחיר המחירון
          </button>
        )}
      </div>
      <ul className="mt-2 grid gap-1">
        {shown.map((g) => (
          <li key={g.lineId} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>
              <bdi className="font-semibold">{g.reference}</bdi> · {g.missing.length ? `אין במחירון מחיר ל: ${g.missing.join(", ")}` : "הספק לא פירט ממה ההפרש"}
            </span>
            <span className="tabular-nums">+{ils.format(g.sellIls)}</span>
          </li>
        ))}
        {changed.map((g) => (
          <li key={g.lineId}>
            <bdi className="font-semibold">{g.reference}</bdi> · הסדרה הוחלפה אחרי הצעת הספק. המחיר לפי המחירון, ויש לבקש מהספק מחיר חדש.
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs opacity-80">הספק נתן מחיר כולל לכל פתח ולא פירט את ההפרש לפי סעיפים. לשימוש פנימי, לא מופיע ללקוח.</p>
    </section>
  );
}
