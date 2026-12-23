import React from "react";
import { Check } from "lucide-react";
import { buildDiagram } from "../rfq/diagram";
import { DiagramSvg } from "../rfq/RfqDiagram";
import { createRfqItem } from "../rfq/presets";
import type { RfqItem } from "../rfq/types";
import { reshape } from "./profileWindow";
import { defaultPanels, EKLIEN_SERIES, eklienSellIls, eklienSeriesPriced, type EklienDefaults, type EklienSeries } from "./eklienPricing";

/** The seven series, windows before doors, as the supplier's catalog lists them. */
const ORDER = ["SWR90-2", "SWR110-3", "SLM2-118", "SLM3-182", "AWR75", "AWR88", "SERIES86"];

/** What the series is, in one line. */
const SHORT: Record<string, string> = {
  "SWR90-2": "חלון הזזה, 2 מסילות",
  "SWR110-3": "חלון הזזה, 3 מסילות, רשת כלולה",
  "SLM2-118": "דלת הזזה, 2 מסילות",
  "SLM3-182": "דלת הזזה, 3 מסילות",
  AWR75: "ציר, דריי קיפ או קבוע, לחלון ולדלת",
  AWR88: "ציר או קבוע, כנף ומשקוף במישור אחד",
  SERIES86: "דריי קיפ פנימי, משקוף צר",
};

const samples = new Map<string, ReturnType<typeof buildDiagram>>();
/** The series as it is made by default: its panels, and its screen as a mesh when it comes with one. */
function sampleDiagram(s: EklienSeries) {
  let spec = samples.get(s.id);
  if (!spec) {
    const type = s.kind === "sliding_door" ? "sliding_door" : s.kind === "sliding_window" ? "sliding_window" : s.id === "AWR88" ? "casement_window" : "tilt_turn_window";
    let shape: RfqItem = createRfqItem({ id: `eklien-${s.id}`, openingType: type, unit: "cm", reference: "" });
    if (s.kind !== "casement") shape = reshape(shape, "plain", defaultPanels(s));
    shape = { ...shape, widthCm: s.kind === "sliding_door" ? 300 : s.kind === "sliding_window" ? 180 : 100, heightCm: s.kind === "sliding_door" ? 220 : 130 };
    if (s.screen?.included) shape = { ...shape, insectScreen: "required", screenStyle: "sliding" };
    spec = buildDiagram(shape, { width: 168, height: 112, customPlaceholder: "", showDimensions: false, showReference: false, showLabels: false });
    samples.set(s.id, spec);
  }
  return spec;
}

/** EKLIEN's series as cards: drawing, name, what it is, and the customer's starting price. */
export function EklienSeriesCards({ value, defaults, onPick }: { value: string | undefined; defaults: Pick<EklienDefaults, "usdToIls" | "markupPercent">; onPick: (seriesId: string) => void }) {
  const list = React.useMemo(() => [...EKLIEN_SERIES].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)), []);
  return (
    <div role="radiogroup" aria-label="סדרת EKLIEN" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4" data-testid="eklien-series-cards">
      {list.map((s) => {
        const on = s.id === value;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={on}
            data-series={s.id}
            onClick={() => onPick(s.id)}
            className={`relative grid content-start gap-1 rounded-xl border bg-white p-3 text-start transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              on ? "border-sky-600 ring-1 ring-sky-600" : "border-slate-200 hover:border-slate-400"
            }`}
          >
            {on && (
              <span className="absolute end-2 top-2 rounded-full bg-sky-600 p-0.5 text-white">
                <Check className="h-3.5 w-3.5" aria-hidden />
              </span>
            )}
            <span className="flex h-24 items-center justify-center">
              <DiagramSvg spec={sampleDiagram(s)} className="h-full w-auto max-w-full" />
            </span>
            <bdi className="font-semibold text-slate-900" dir="ltr" style={{ textAlign: "right" }}>
              {s.name}
            </bdi>
            <span className="text-[13px] leading-snug text-slate-600">{SHORT[s.id] ?? s.titleHe}</span>
            {eklienSeriesPriced(s) ? (
              <span className="text-[13px] text-slate-900">
                החל מ-<b className="tabular-nums">₪{eklienSellIls(s.usdPerM2, defaults).toLocaleString("he-IL")}</b> למ״ר
              </span>
            ) : (
              <span className="text-[13px] text-amber-700">מחיר לא אושר עדיין</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
