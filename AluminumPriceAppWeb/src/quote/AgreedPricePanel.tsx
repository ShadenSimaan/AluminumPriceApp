import { useState } from "react";
import type { AppState } from "../types";
import { agreedPriceProblem, agreedPricing } from "./agreedPrice";
import { parseMoneyInput } from "./pricing";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS" });

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className={`tabular-nums whitespace-nowrap ${strong ? "font-semibold" : ""}`} dir="ltr">
        {value}
      </dd>
    </div>
  );
}

/**
 * The agreed price (מחיר מוסכם כולל מע״מ) of this quotation and how far it is from the calculated one. Cost and profit
 * are on ייצור ועלויות only, so the quotation can be shown to the customer on screen.
 */
export function AgreedPricePanel({ state, onChange }: { state: AppState; onChange: (text: string) => void }) {
  const current = state.current;
  const text = current.agreedPriceText ?? "";
  // Typed freely; saved when it is a full amount, so half a number never re-prices the quotation.
  const [draft, setDraft] = useState<string | null>(null);
  const input = { ...current, lines: current.items, freeForm: current.freeFormAdditions };
  const agreed = agreedPricing(input);
  const problem = agreedPriceProblem({ ...input, agreedPriceText: draft ?? text });

  const commit = () => {
    if (draft == null) return;
    if (!problem) onChange(draft.trim() ? String(parseMoneyInput(draft)) : "");
    setDraft(problem ? draft : null);
  };

  return (
    <section className="card p-4 w-full" data-testid="agreed-price">
      <h2 className="text-lg font-semibold">מחיר מוסכם כולל מע״מ</h2>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="text"
          inputMode="decimal"
          aria-label="מחיר מוסכם כולל מע״מ"
          aria-invalid={Boolean(problem)}
          placeholder="ללא"
          className="min-w-0 flex-1 rounded-md bg-white border border-slate-300 px-2 py-1.5 tabular-nums"
          dir="ltr"
          value={draft ?? (text ? Number(text).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "")}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setDraft(null);
          }}
        />
        <span className="text-sm">₪</span>
        {text && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setDraft(null);
              onChange("");
            }}
          >
            הסרה
          </button>
        )}
      </div>
      {problem ? (
        <p className="mt-1.5 text-xs text-rose-700" role="alert">{problem}</p>
      ) : !agreed ? (
        <p className="mt-1.5 text-xs text-slate-500">מחיר סופי שסוכם עם הלקוח, גבוה או נמוך מהמחושב. ההפרש מתחלק בין הפריטים.</p>
      ) : null}
      {agreed && (
        <dl className="mt-3 grid gap-1.5 text-sm">
          <Line label="מחיר מחושב מקורי" value={ils.format(agreed.calculated.grand)} />
          <Line label="מחיר מוסכם" value={ils.format(agreed.money.grand)} strong />
          <Line label="הפרש מחיר" value={`${agreed.differenceGross > 0 ? "+" : ""}${ils.format(agreed.differenceGross)}`} />
          <Line label="ההפרש לפני מע״מ" value={`${agreed.differenceNet > 0 ? "+" : ""}${ils.format(agreed.differenceNet)}`} />
          <Line label="הוצאות נוספות, ללא שינוי" value={ils.format(agreed.unchanged)} />
        </dl>
      )}
    </section>
  );
}
