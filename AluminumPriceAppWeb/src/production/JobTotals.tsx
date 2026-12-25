// The numbers of a job list added up (pieces, m², metres, price), in large figures above the list. Every order page has it.
import { num2 } from "./format";

export type JobTotal = { label: string; value: string; note?: string; tone?: "price" };

/** Square metres of all the pieces (sizes in cm). */
export const totalM2 = (rows: { widthCm: number; heightCm: number; qty: number }[]) => rows.reduce((s, r) => s + (r.widthCm * r.heightCm * r.qty) / 1e4, 0);
export const m2Text = (v: number) => `${num2.format(v)} מ״ר`;
export const metersText = (v: number) => `${num2.format(v)} מ׳`;

export function JobTotals({ totals, parts = [], title = "סיכום" }: { totals: JobTotal[]; /** The same numbers split by kind (glass build-up, supplier…). */ parts?: { label: string; value: string }[]; title?: string }) {
  if (!totals.length) return null;
  return (
    <div className="grid gap-2" data-testid="job-totals">
      <dl className="flex flex-wrap gap-2" aria-label={title}>
        {totals.map((t) => (
          <div key={t.label} className={`min-w-[7rem] flex-1 rounded-xl border px-3 py-2 sm:max-w-[13rem] ${t.tone === "price" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-sky-200 bg-sky-50 text-slate-900"}`}>
            <dt className="text-xs text-slate-600">{t.label}</dt>
            <dd className="text-lg font-bold leading-tight tabular-nums">
              <bdi className="whitespace-nowrap">{t.value}</bdi>
            </dd>
            {t.note && <dd className="text-[11px] leading-tight text-slate-500">{t.note}</dd>}
          </div>
        ))}
      </dl>
      {parts.length > 1 && (
        <ul className="flex flex-wrap gap-1.5 text-xs">
          {parts.map((p) => (
            <li key={p.label} className="rounded-full border border-slate-200 bg-white px-2.5 py-1">
              <bdi className="font-semibold">{p.label}</bdi> <bdi className="tabular-nums text-slate-600">{p.value}</bdi>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
