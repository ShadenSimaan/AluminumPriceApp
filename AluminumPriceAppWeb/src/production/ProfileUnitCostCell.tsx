// Price-list column "עלות למ״ר": the expense of a 1 m² sample of the profile, its profit against the price
// per m², and (expanded) what the expense is made of.
import type { Profile } from "../types";
import { COST_CATEGORY_LABELS } from "./estimates";
import { applyMissing } from "./missingData";
import { useMissingData } from "./useMissingData";
import type { CostingSettings, ProductionState } from "./types";
import { SAMPLE_SIDE_CM, SAMPLE_WASTE, type ProfileUnitCost } from "./profileUnitCost";

const ils = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
const pct = (n: number) => `${Math.round(n * 100)}%`;

function marginTone(margin: number | null): string {
  if (margin == null) return "text-slate-500";
  if (margin < 0) return "text-red-600";
  if (margin < 0.2) return "text-amber-700";
  return "text-emerald-700";
}

export function ProfileUnitCostCell({ cost, expanded, onToggle }: { cost: ProfileUnitCost | undefined; expanded: boolean; onToggle: () => void }) {
  if (!cost || !(cost.total > 0)) {
    return <span className="text-slate-400 px-2" title="לא ניתן לחשב עלות לפרופיל זה">—</span>;
  }
  const estimated = cost.estimatedTotal > 0.5;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="w-full text-right rounded px-1.5 py-1 hover:bg-slate-100 grid gap-0.5"
      title="פירוט העלות למ״ר"
    >
      <span className="font-medium text-slate-800">
        {estimated && <span className="text-amber-600" title="חלק מהעלות משוער">~</span>}
        {ils.format(cost.total)}
      </span>
      <span className={`text-[11px] leading-tight ${marginTone(cost.margin)}`}>
        {cost.margin == null ? "אין מחיר מכירה" : `${cost.profit >= 0 ? "רווח" : "הפסד"} ${ils.format(Math.abs(cost.profit))} · ${pct(Math.abs(cost.margin))}`}
        <span className="text-slate-400"> {expanded ? "▲" : "▼"}</span>
      </span>
    </button>
  );
}

export function ProfileUnitCostDetails({
  profile,
  cost,
  settings,
  onUpdateProduction,
}: {
  profile: Profile;
  cost: ProfileUnitCost;
  settings: CostingSettings;
  onUpdateProduction: (fn: (p: ProductionState) => ProductionState) => void;
}) {
  const missing = useMissingData({
    scope: `unitCost:${profile.id}`,
    needs: cost.needs,
    settings,
    onSave: (list, answers) => onUpdateProduction((p) => applyMissing(p, list, answers)),
  });
  const assumptions = [
    `דוגמה: ${SAMPLE_SIDE_CM}×${SAMPLE_SIDE_CM} ס״מ (1 מ״ר), יחידה אחת`,
    cost.templateName ? `תבנית: ${cost.templateName}${cost.templateSuggested ? " (נבחרה אוטומטית)" : ""}` : cost.noCutting ? "ללא מידות חיתוך" : "אין תבנית חיתוך — אלומיניום לפי שטח",
    cost.series ? `סדרה ${cost.series}` : "",
    cost.sashCount ? `${cost.sashCount} כנפיים` : "",
    cost.glassName ? `זכוכית: ${cost.glassName}` : "",
    cost.shutter ? "כולל תריס" : "",
    cost.screen ? "כולל רשת" : "",
    cost.motor ? `מנוע: ${cost.motor}` : "",
    `פחת חיתוך ${pct(SAMPLE_WASTE)}`,
  ].filter(Boolean);
  const notes = cost.issues.filter((i) => i.level !== "info" && !/נבחרה אוטומטית/.test(i.text));
  return (
    <div className="bg-slate-50 px-4 py-3 text-xs sm:text-sm grid gap-2">
      <div className="font-semibold text-slate-800">עלות ייצור והתקנה ל-1 מ״ר — {profile.name}</div>
      {missing.bar}
      {missing.dialog}
      <div className="text-slate-600">{assumptions.join(" · ")}</div>
      <table className="w-full max-w-md text-sm">
        <tbody>
          {cost.parts.map((p) => (
            <tr key={p.category} className="border-b border-slate-200">
              <td className="py-1 text-slate-700">{COST_CATEGORY_LABELS[p.category]}</td>
              <td className="py-1 text-left tabular-nums">
                {p.estimated > 0.5 && (
                  <span className="text-amber-700 text-[11px] ml-2" title="מחיר או כמות חסרים — לפי הערכה">
                    משוער
                  </span>
                )}
                {ils.format(p.amount)}
              </td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className="py-1">סה״כ עלות</td>
            <td className="py-1 text-left tabular-nums">{ils.format(cost.total)}</td>
          </tr>
          <tr>
            <td className="py-1 text-slate-700">מחיר למ״ר במחירון</td>
            <td className="py-1 text-left tabular-nums">{ils.format(profile.unitPrice || 0)}</td>
          </tr>
          <tr className={`font-semibold ${marginTone(cost.margin)}`}>
            <td className="py-1">{cost.profit >= 0 ? "רווח" : "הפסד"}</td>
            <td className="py-1 text-left tabular-nums">
              {ils.format(Math.abs(cost.profit))}
              {cost.margin != null && ` (${pct(Math.abs(cost.margin))})`}
            </td>
          </tr>
        </tbody>
      </table>
      {cost.estimatedTotal > 0.5 && (
        <div className="text-amber-700">
          {ils.format(cost.estimatedTotal)} מהעלות משוערים (מחיר לק״ג, מחיר זכוכית/פרזול או עלות עבודה חסרים). השלמת הנתונים תדייק את החישוב.
        </div>
      )}
      {notes.length > 0 && (
        <ul className="list-disc pr-5 text-slate-600">
          {notes.slice(0, 5).map((n, i) => (
            <li key={i}>{n.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
