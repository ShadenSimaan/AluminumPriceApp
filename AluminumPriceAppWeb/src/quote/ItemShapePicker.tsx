import React from "react";
import { ArrowLeftRight, ChevronDown, Minus, PencilRuler, Plus, Sparkles } from "lucide-react";
import type { RfqItem, RfqOpeningType } from "../rfq/types";
import { buildDiagram } from "../rfq/diagram";
import { DiagramSvg } from "../rfq/RfqDiagram";
import { dict } from "../rfq/i18n";
import { createRfqItem } from "../rfq/presets";
import WindowTypeSelector from "./WindowTypeSelector";
import { mirrorOpening, reshape, shapeInfo, type ShapeStructure, type WindowSuggestion } from "./profileWindow";

const thumbs = new Map<RfqOpeningType, ReturnType<typeof buildDiagram>>();
function thumbFor(type: RfqOpeningType) {
  let spec = thumbs.get(type);
  if (!spec) {
    const sample = createRfqItem({ id: `shape-${type}`, openingType: type, unit: "cm", reference: "" });
    spec = buildDiagram(sample, { width: 120, height: 90, customPlaceholder: "?", showDimensions: false, showReference: false });
    thumbs.set(type, spec);
  }
  return spec;
}

/** Small drawing of a shape (shape tiles). */
export function ShapeThumb({ type, className }: { type: RfqOpeningType; className?: string }) {
  return <DiagramSvg spec={thumbFor(type)} className={className ?? "w-full h-auto"} />;
}

const STRUCTURES: { value: ShapeStructure; label: string }[] = [
  { value: "plain", label: "רגיל" },
  { value: "top_light", label: "קבוע עליון" },
  { value: "bottom_fixed", label: "קבוע תחתון" },
];

/**
 * Window shape for the line: drawn from the chosen profile, with the shapes that profile makes one tap away, quick
 * controls (sashes, top / bottom light, mirror) and the full editor for compound windows.
 */
export default function ItemShapePicker({
  configuration,
  suggestion,
  auto,
  hasProfile,
  onChooseType,
  onChange,
  onOpenDetailed,
}: {
  configuration: RfqItem | undefined;
  suggestion: WindowSuggestion | undefined;
  /** The shape was set from the profile (not chosen by hand). */
  auto: boolean;
  hasProfile: boolean;
  onChooseType: (type: RfqOpeningType | null) => void;
  onChange: (cfg: RfqItem) => void;
  onOpenDetailed: () => void;
}) {
  const d = dict("he");
  const suggested = suggestion?.types ?? [];
  const [showAll, setShowAll] = React.useState(false);
  const currentType = configuration?.openingType ?? null;
  const rowRef = React.useRef<HTMLDivElement>(null);
  // Keep the chosen shape in view in the sideways row (phones).
  React.useEffect(() => {
    rowRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [currentType]);
  const offProfile = Boolean(currentType && suggested.length && !suggested.includes(currentType));
  const info = configuration && configuration.openingType !== "custom" ? shapeInfo(configuration) : null;
  const spec = configuration
    ? buildDiagram(configuration, { width: 300, height: 220, customPlaceholder: "שרטוט מצורף", showDivisionDims: configuration.openingType !== "custom" })
    : null;

  return (
    <div className="grid gap-3">
      {/* Where the shape came from */}
      <div className="flex items-start gap-2 text-xs">
        {hasProfile && suggestion && !suggestion.noDrawing ? (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${auto ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-slate-100 text-slate-700"}`}>
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden />
            {auto ? "נבחר אוטומטית לפי הפרופיל" : "לפי הפרופיל"}: {suggestion.reason}
          </span>
        ) : hasProfile && suggestion?.noDrawing ? (
          <span className="rounded-full px-2.5 py-1 bg-slate-100 text-slate-700">{suggestion.reason} — אפשר להוסיף שרטוט אם צריך</span>
        ) : hasProfile ? (
          <span className="rounded-full px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200">לא זוהתה סדרה בפרופיל — בחר/י צורה</span>
        ) : (
          <span className="text-slate-500">בחירת פרופיל תצייר את החלון אוטומטית. אפשר גם לבחור צורה ידנית.</span>
        )}
      </div>

      {/* Shapes this profile makes */}
      {suggested.length > 0 && (
        <div ref={rowRef} className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1" role="radiogroup" aria-label="צורות שמתאימות לפרופיל">
          {suggested.map((type) => {
            const selected = currentType === type;
            return (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`shrink-0 w-[5.5rem] rounded-lg border p-1 text-[11px] leading-tight text-center transition-colors ${
                  selected ? "border-sky-500 bg-sky-50 ring-2 ring-sky-200" : "border-slate-200 bg-white hover:border-sky-400"
                }`}
                onClick={() => onChooseType(type)}
              >
                <DiagramSvg spec={thumbFor(type)} className="w-full h-auto" />
                <span className="block mt-0.5">{d.openingType[type]}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Drawing + quick controls */}
      {configuration && spec ? (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] items-start">
          <div className="rounded-xl border border-slate-200 bg-white p-2">
            <DiagramSvg spec={spec} className="w-full h-auto max-h-[260px]" title={configuration.reference || "שרטוט"} />
            <p className="text-center text-[11px] text-slate-500">
              <bdi className="font-semibold">{configuration.reference}</bdi> · {d.openingType[configuration.openingType]} · מבט מבחוץ
            </p>
          </div>
          <div className="grid gap-3 content-start">
            {offProfile && (
              <p className="text-[11px] rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-2 py-1.5">הצורה שנבחרה לא מופיעה בסדרה של הפרופיל — לוודא.</p>
            )}
            {info && info.structure !== "custom" ? (
              <>
                <div>
                  <div className="text-xs font-medium text-slate-600 mb-1">כנפיים / חלקים</div>
                  <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                    <button
                      type="button"
                      className="p-2.5 disabled:opacity-30 hover:bg-slate-50 rounded-s-lg"
                      disabled={info.count <= info.minCount}
                      onClick={() => onChange(reshape(configuration, info.structure as ShapeStructure, info.count - 1))}
                      aria-label="פחות כנפיים"
                    >
                      <Minus className="w-4 h-4" aria-hidden />
                    </button>
                    <span className="w-10 text-center font-semibold tabular-nums" aria-live="polite">{info.count}</span>
                    <button
                      type="button"
                      className="p-2.5 disabled:opacity-30 hover:bg-slate-50 rounded-e-lg"
                      disabled={info.count >= 8}
                      onClick={() => onChange(reshape(configuration, info.structure as ShapeStructure, info.count + 1))}
                      aria-label="יותר כנפיים"
                    >
                      <Plus className="w-4 h-4" aria-hidden />
                    </button>
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-600 mb-1">מבנה</div>
                  <div className="grid grid-cols-3 rounded-lg border border-slate-300 bg-white overflow-hidden text-xs" role="radiogroup" aria-label="מבנה">
                    {STRUCTURES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        role="radio"
                        aria-checked={info.structure === s.value}
                        className={`px-1.5 py-2 border-s first:border-s-0 border-slate-200 ${info.structure === s.value ? "bg-sky-600 text-white" : "hover:bg-slate-50"}`}
                        onClick={() => onChange(reshape(configuration, s.value, info.count))}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : info ? (
              <p className="text-xs text-slate-600 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1.5">חלון מורכב — שינוי המבנה בעריכה המפורטת.</p>
            ) : null}
            {configuration.openingType !== "fixed_window" && configuration.openingType !== "custom" && (
              <button
                type="button"
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
                onClick={() => onChange(mirrorOpening(configuration))}
              >
                <ArrowLeftRight className="w-4 h-4" aria-hidden />
                היפוך כיוון פתיחה
              </button>
            )}
            <button
              type="button"
              className="px-3 py-2.5 rounded-lg bg-sky-600 text-white text-sm hover:opacity-95 inline-flex items-center justify-center gap-1.5"
              onClick={onOpenDetailed}
            >
              <PencilRuler className="w-4 h-4" aria-hidden />
              עריכה מפורטת
            </button>
            <p className="text-[11px] text-slate-500 leading-snug">חלוקות חופשיות, גדלים לכל חלק, כיוון לכל כנף, זכוכית, תריס ואביזרים.</p>
          </div>
        </div>
      ) : (
        !suggested.length && !showAll && (
          <button
            type="button"
            className="rounded-xl border-2 border-dashed border-slate-300 p-4 text-sm text-slate-600 hover:border-sky-400 hover:text-sky-800"
            onClick={() => setShowAll(true)}
          >
            {hasProfile && suggestion?.noDrawing ? "הוספת שרטוט בכל זאת" : "בחירת צורת חלון / דלת"}
          </button>
        )
      )}

      {/* Every shape */}
      <div>
        <button
          type="button"
          className="text-xs text-sky-700 hover:underline inline-flex items-center gap-1"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAll ? "rotate-180" : ""}`} aria-hidden />
          {showAll ? "הסתרת כל הצורות" : suggested.length ? "צורה אחרת / ללא שרטוט" : "כל הצורות"}
        </button>
        {showAll && (
          <div className="mt-2">
            <WindowTypeSelector
              value={currentType}
              onChange={(t) => {
                onChooseType(t);
                setShowAll(false);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
