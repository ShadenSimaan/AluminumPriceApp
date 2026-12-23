import { useDeferredValue, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import type { AppState } from "../types";
import { effectiveCatalog, newProject } from "../production/catalog";
import { computeProject } from "../production/compute";
import { agreedPriceProblem, agreedPricing } from "./agreedPrice";
import { parseMoneyInput } from "./pricing";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS" });
const pct = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });

function Line({ label, value, strong, tone = "" }: { label: string; value: string; strong?: boolean; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className={`tabular-nums whitespace-nowrap ${strong ? "font-semibold" : ""} ${tone}`} dir="ltr">
        {value}
      </dd>
    </div>
  );
}

/**
 * The agreed price (מחיר מוסכם כולל מע״מ) of this quotation, with what it does to the profit. The customer sees only the
 * item prices and the total that come out of it.
 */
export function AgreedPricePanel({ state, onChange }: { state: AppState; onChange: (text: string) => void }) {
  const current = state.current;
  const text = current.agreedPriceText ?? "";
  // Typed freely; saved when it is a full amount, so half a number never re-prices the quotation.
  const [draft, setDraft] = useState<string | null>(null);
  const input = { ...current, lines: current.items, freeForm: current.freeFormAdditions };
  const agreed = agreedPricing(input);
  const problem = agreedPriceProblem({ ...input, agreedPriceText: draft ?? text });

  const lazy = useDeferredValue(state);
  const cost = useMemo(() => {
    if (!agreed) return null;
    const { settings, projects } = lazy.production;
    const project = (lazy.current.quoteId && projects[lazy.current.quoteId]) || newProject(lazy.current.quoteId ?? "", settings);
    const own = computeProject(lazy.current, project, settings, effectiveCatalog(settings), lazy.profiles, lazy.shutterMotors).costs;
    // Delivery and labour the customer pays for are expenses, unless the job already lists its own.
    const expenses = own.extras > 0 ? 0 : agreed.unchanged;
    return { total: own.total + expenses, expenses };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed when the quotation settles
  }, [lazy, agreed?.unchanged, Boolean(agreed)]);
  const profit = agreed && cost ? agreed.money.net - cost.total : null;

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
        <>
          <dl className="mt-3 grid gap-1.5 text-sm">
            <Line label="מחיר מחושב מקורי" value={ils.format(agreed.calculated.grand)} />
            <Line label="מחיר מוסכם" value={ils.format(agreed.money.grand)} strong />
            <Line label="הפרש מחיר" value={`${agreed.differenceGross > 0 ? "+" : ""}${ils.format(agreed.differenceGross)}`} />
            <Line label="ההפרש לפני מע״מ" value={`${agreed.differenceNet > 0 ? "+" : ""}${ils.format(agreed.differenceNet)}`} />
            <Line label="הוצאות נוספות, ללא שינוי" value={ils.format(agreed.unchanged)} />
            {cost && profit != null && (
              <>
                <div className="my-0.5 border-t border-slate-200" />
                <Line label="עלות כוללת" value={ils.format(cost.total)} />
                <Line label="רווח בפועל" value={ils.format(profit)} strong tone={profit < 0 ? "text-rose-700" : ""} />
                <Line label="אחוז רווח בפועל" value={`${pct.format((profit / agreed.money.net) * 100)}%`} tone={profit < 0 ? "text-rose-700" : ""} />
              </>
            )}
          </dl>
          <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              פנימי. הלקוח רואה רק את מחירי הפריטים והסכום הסופי.
              {cost && cost.expenses > 0 ? ` העלות כוללת ${ils.format(cost.expenses)} הוצאות נוספות.` : ""} הרווח לפני מע״מ.
            </span>
          </p>
        </>
      )}
    </section>
  );
}
