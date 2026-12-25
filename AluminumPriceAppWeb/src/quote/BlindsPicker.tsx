import type { LineItem } from "../types";
import { BLINDS_NAMES, blindsPrice, lineBlinds, withBlinds, type BlindsKind, type BlindsRates } from "./blinds";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });
const OPTIONS: { kind: BlindsKind | undefined; label: string }[] = [
  { kind: undefined, label: "ללא צילון" },
  { kind: "manual", label: BLINDS_NAMES.manual },
  { kind: "electric", label: BLINDS_NAMES.electric },
];

/** Klil / Alumil window: no blind, manual or electric, with the price for this window's size. */
export default function BlindsPicker({ line, rates, onChange, newId }: { line: LineItem; rates: BlindsRates; onChange: (line: LineItem) => void; newId: () => string }) {
  const chosen = lineBlinds(line.addons);
  const sized = blindsPrice(1, line.widthCm, line.heightCm) > 0;
  return (
    <div className="mb-3" data-testid="blinds-picker">
      <div className="text-sm font-medium text-slate-800 mb-1.5">צילון</div>
      <div role="radiogroup" aria-label="צילון" className="grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => {
          const active = chosen?.blinds === o.kind;
          const rate = o.kind && active && chosen?.ratePerM2 != null ? chosen.ratePerM2 : o.kind ? rates[o.kind] : 0;
          return (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => !active && onChange(withBlinds(line, o.kind, rates, newId))}
              className={`rounded-lg border px-2 py-2 text-start ${active ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500" : "border-slate-200 bg-white hover:border-slate-400"}`}
            >
              <span className="block text-sm font-medium">{o.label}</span>
              {o.kind && (
                <span className="block text-xs text-slate-500">
                  {ils.format(rate)} למ״ר
                  {sized && <span className="block text-slate-700">לחלון הזה: {ils.format(blindsPrice(rate, line.widthCm, line.heightCm))}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
