import { buildDiagram } from "../rfq/diagram";
import { DiagramSvg } from "../rfq/RfqDiagram";
import { dict } from "../rfq/i18n";
import { createRfqItem, formatReference, nextReference, OPENING_TYPE_DEFS, referenceNumber, referencePrefix } from "../rfq/presets";
import type { RfqOpeningType } from "../rfq/types";

/** Opening types arranged the way an estimator thinks about them: windows, doors, then anything else. */
export const WINDOW_TYPE_GROUPS: { title: string; types: RfqOpeningType[] }[] = [
  { title: "חלונות", types: ["sliding_window", "casement_window", "tilt_turn_window", "top_hung_window", "fixed_window"] },
  { title: "דלתות", types: ["sliding_door", "hinged_door_single", "hinged_door_double"] },
  { title: "אחר", types: ["custom"] },
];

const thumbs = new Map<RfqOpeningType, ReturnType<typeof buildDiagram>>();
function thumbFor(type: RfqOpeningType) {
  let spec = thumbs.get(type);
  if (!spec) {
    const sample = createRfqItem({ id: `thumb-${type}`, openingType: type, unit: "cm", reference: "" });
    spec = buildDiagram(sample, { width: 120, height: 90, customPlaceholder: "?", showDimensions: false, showReference: false });
    thumbs.set(type, spec);
  }
  return spec;
}

/**
 * Next free reference; windows and doors share one running number (W-01, W-02, D-03). An item that changes from
 * window to door keeps its number (`current` W-03 → D-03).
 */
export function nextWindowReference(type: RfqOpeningType, usedReferences: string[], current = ""): string {
  const category = type.includes("door") ? "door" : "window";
  const own = referenceNumber(current);
  if (own != null && !usedReferences.some((r) => referenceNumber(r) === own)) return formatReference(referencePrefix(category), own);
  return nextReference(category, usedReferences);
}

/** Grouped picker of window / door types with a drawing for each, plus a "no drawing" option. */
export default function WindowTypeSelector({
  value,
  onChange,
}: {
  value: RfqOpeningType | null;
  onChange: (type: RfqOpeningType | null) => void;
}) {
  const d = dict("he");
  return (
    <div className="grid gap-3">
      {WINDOW_TYPE_GROUPS.map((group) => (
        <div key={group.title}>
          <div className="text-xs font-semibold text-slate-500 mb-1.5">{group.title}</div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {group.types.map((type) => {
              const selected = value === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={selected}
                  className={`rounded-lg border p-1.5 text-xs text-center transition-colors ${
                    selected ? "border-sky-500 bg-sky-50 ring-2 ring-sky-200" : "border-slate-200 bg-white hover:border-sky-400"
                  }`}
                  onClick={() => onChange(type)}
                >
                  <DiagramSvg spec={thumbFor(type)} className="w-full h-auto" />
                  <span className="block mt-1 leading-tight">{d.openingType[type]}</span>
                  {type !== "custom" && (
                    <span className="block text-[10px] text-slate-400">{OPENING_TYPE_DEFS[type].defaultPanels().length} חלקים</span>
                  )}
                </button>
              );
            })}
            {group.title === "אחר" && (
              <button
                type="button"
                aria-pressed={value === null}
                className={`rounded-lg border p-1.5 text-xs text-center flex flex-col items-center justify-center min-h-[90px] ${
                  value === null ? "border-sky-500 bg-sky-50 ring-2 ring-sky-200" : "border-dashed border-slate-300 bg-white hover:border-sky-400"
                }`}
                onClick={() => onChange(null)}
              >
                <span className="text-lg text-slate-400" aria-hidden>—</span>
                <span className="block mt-1 leading-tight">ללא שרטוט</span>
                <span className="block text-[10px] text-slate-400">שורת פרופיל / מוצר כללי</span>
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
