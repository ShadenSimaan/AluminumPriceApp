import { ils, num1 } from "./format";

/** Running metres of a row and what they cost (once a price per metre is set). */
export function RowPrice({ meters, pricePerM }: { meters: number; pricePerM: number }) {
  return (
    <span className="grid shrink-0 justify-items-end whitespace-nowrap tabular-nums">
      {pricePerM > 0 && <span className="text-sm font-semibold text-emerald-800" dir="ltr">{ils.format(meters * pricePerM)}</span>}
      <span className="text-xs text-slate-500">{num1.format(meters)} מ׳ רץ</span>
    </span>
  );
}
