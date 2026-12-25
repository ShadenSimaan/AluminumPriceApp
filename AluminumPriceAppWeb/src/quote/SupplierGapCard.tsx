import { useMemo, useState } from "react";
import type { LineItem } from "../types";
import { completeSupplierGaps, markSupplierGapsSeen, newSupplierGaps, removeSupplierGaps, supplierGaps } from "./supplierGap";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

/**
 * EKLIEN windows whose price is under the supplier's quote: which ones, what the price list does not cover, and one
 * action that adds the difference. Shown once: after adding or closing it stays away, unless another difference
 * appears. Internal, never on the customer's documents.
 */
export function SupplierGapCard({ items, onApply }: { items: LineItem[]; onApply: (items: LineItem[]) => void }) {
  const missing = useMemo(() => newSupplierGaps(items), [items]);
  const changed = useMemo(() => supplierGaps(items).filter((g) => g.status === "changed"), [items]);
  /** Just added: a short confirmation with undo, until closed or the quote is left. */
  const [added, setAdded] = useState<number | null>(null);
  if (!missing.length) {
    if (added == null) return null;
    return (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="supplier-gap-added">
        <span>נוספה השלמה להצעת הספק: {ils.format(added)} לפני מע״מ</span>
        <span className="flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => { setAdded(null); onApply(removeSupplierGaps(items)); }}>
            ביטול
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setAdded(null)}>
            סגירה
          </button>
        </span>
      </div>
    );
  }
  const total = missing.reduce((s, g) => s + g.sellIls, 0);
  return (
    <section className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" data-testid="supplier-gap">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">חסר במחיר לעומת הצעת הספק: {ils.format(total)} לפני מע״מ</h3>
        <span className="flex gap-2">
          <button type="button" className="btn btn-primary" onClick={() => { setAdded(total); onApply(completeSupplierGaps(items)); }}>
            הוספת ההפרש לפריטים
          </button>
          <button type="button" className="btn btn-secondary" title="ההודעה לא תוצג שוב, אלא אם יתגלה הפרש אחר" onClick={() => onApply(markSupplierGapsSeen(items))}>
            לא להציג שוב
          </button>
        </span>
      </div>
      <ul className="mt-2 grid gap-1">
        {missing.map((g) => (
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
