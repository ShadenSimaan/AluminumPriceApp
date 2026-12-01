// בדיקת התאמה — the consistency scan between production templates and the sales catalog, grouped by area.
import { useMemo, useState } from "react";
import type { Manufacturer, Profile } from "../types";
import type { EffectiveCatalog } from "./catalog";
import { SCAN_AREA_LABELS, scanCatalog, type ScanArea, type ScanIssue } from "./catalogScan";
import type { CostingSettings } from "./types";

const LEVEL_STYLE: Record<ScanIssue["level"], string> = {
  error: "text-rose-700",
  warn: "text-amber-800",
  info: "text-slate-500",
  fixed: "text-emerald-700",
};
const LEVEL_MARK: Record<ScanIssue["level"], string> = { error: "✖", warn: "⚠", info: "ℹ", fixed: "✔" };

export function CatalogScanPanel({ s, catalog, profiles, manufacturers }: { s: CostingSettings; catalog: EffectiveCatalog; profiles: Profile[]; manufacturers: Manufacturer[] }) {
  const issues = useMemo(() => scanCatalog(s, catalog, profiles, manufacturers), [s, catalog, profiles, manufacturers]);
  const [showInfo, setShowInfo] = useState(false);
  const areas = [...new Set(issues.map((i) => i.area))] as ScanArea[];
  const count = (l: ScanIssue["level"]) => issues.filter((i) => i.level === l).length;
  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-emerald-700">✔ {count("fixed")} תוקנו אוטומטית</span>
        <span className="text-rose-700">✖ {count("error")} שגיאות</span>
        <span className="text-amber-800">⚠ {count("warn")} לבדיקה</span>
        <label className="flex items-center gap-1 text-xs text-slate-600">
          <input type="checkbox" checked={showInfo} onChange={(e) => setShowInfo(e.target.checked)} />
          הצגת הערות מידע ({count("info")})
        </label>
      </div>
      <p className="text-xs text-slate-500">
        נבדק: משקלי פרופילים (אותו מק״ט, חריגים מול פרופילים דומים), נוסחאות חיתוך וזכוכית בכל התבניות, ספק הפרופילים בכל סדרה, החברה והסדרה של כל פרופיל במחירון, והקישור שלו לתבניות מאותו סוג (דלת/קבוע/קיפ/הזזה).
        קישורים שלא אושרו ידנית מתעדכנים אוטומטית; משקלים חריגים מתקנים ברשימת הפרופילים אחרי בדיקה מול קטלוג היצרן.
      </p>
      {areas.map((a) => {
        const list = issues.filter((i) => i.area === a && (showInfo || i.level !== "info"));
        if (!list.length) return null;
        return (
          <div key={a} className="rounded-lg border border-slate-200">
            <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 font-medium">
              {SCAN_AREA_LABELS[a]} <span className="text-xs text-slate-500">({list.length})</span>
            </div>
            <ul className="px-3 py-2 grid gap-1">
              {list.map((i, k) => (
                <li key={k} className={LEVEL_STYLE[i.level]}>
                  {LEVEL_MARK[i.level]} {i.text}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
