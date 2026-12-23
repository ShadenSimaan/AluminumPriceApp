// The bar at the bottom of every job section, always on screen (like the totals bar of a quote): the + that adds a
// piece to this list, the list's numbers and its price. Render it as the last child of the section's tall flex column:
// a sticky element only stays within its parent.
import { Plus } from "lucide-react";

export type BarFact = { label: string; value: string; tone?: "good" | "bad" | "warn" };

export type JobBottomBarProps = {
  add?: { label: string; onClick: () => void; title?: string };
  facts?: BarFact[];
  total?: { label: string; value: string; note?: string };
};

const TONE = { good: "text-emerald-700", bad: "text-rose-700", warn: "text-amber-700" };

export function JobBottomBar({ add, facts = [], total }: JobBottomBarProps) {
  return (
    <div className="quote-totals-bar @container sticky z-20 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-sm shadow-[0_-2px_10px_rgba(15,23,42,0.08)] backdrop-blur" data-testid="job-bottom-bar">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {add && (
          <button type="button" className="btn bg-sky-500 border-sky-500 text-white hover:bg-sky-600" onClick={add.onClick} title={add.title} data-testid="job-add">
            <Plus className="w-4 h-4 shrink-0" aria-hidden />
            {add.label}
          </button>
        )}
        {facts.length > 0 && (
          <dl className="order-last flex w-full flex-wrap gap-x-4 gap-y-0.5 @[760px]:order-none @[760px]:w-auto">
            {facts.map((f) => (
              <div key={f.label} className="flex items-baseline gap-1 whitespace-nowrap">
                <dt className="text-xs text-slate-500">{f.label}</dt>
                <dd className={`font-semibold tabular-nums ${f.tone ? TONE[f.tone] : "text-slate-800"}`}>
                  <bdi>{f.value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {total && (
          <div className="ms-auto rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-emerald-900" data-testid="job-total">
            <div className="flex items-center gap-2 text-base font-bold">
              <span className="text-sm">{total.label}</span>
              <span className="whitespace-nowrap tabular-nums" dir="ltr">
                {total.value}
              </span>
            </div>
            {total.note && <div className="text-[11px] leading-tight text-amber-800">{total.note}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
