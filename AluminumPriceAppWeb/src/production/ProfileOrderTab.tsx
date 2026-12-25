// הזמנת פרופילים (order page) — whole bars per makat for the job, split by supplier (קליל / אלומיל),
// editable before export; PDF per supplier (with or without prices).
import { OrderActionBar } from "./OrderActionBar";
import { JobWindowList } from "./JobWindow";
import { JobBottomBar } from "./JobBottomBar";
import { JobTotals, metersText } from "./JobTotals";
import { useMemo, useState } from "react";
import { Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { ProjectCosting, ProfilePiece } from "./compute";
import { bySupplier, profileOrderRows, rowCost, rowKg } from "./profileOrder";
import type { CostingSettings, ExtraProfileRow, ProjectRecord } from "./types";
import { AddBarsDialog } from "./AddBarsDialog";
import { NumberField, Section, TextField, VerifyBadge } from "./ui";
import { ils, num1, num2 } from "./format";
import { makatImageUrl } from "./profileImages";

/** The windows a profile goes to, once each. */
const windowsOf = (pieces: ProfilePiece[] = []) => [...new Map(pieces.filter((p) => p.lineId && p.ref).map((p) => [p.lineId, { lineId: p.lineId, reference: p.ref! }])).values()];

export function ProfileOrderTab({
  costing,
  project,
  settings,
  updateProject,
  onExportPdf,
  onPrintPdf,
  onSendWhatsapp,
  phoneFor,
  onOpenSettings,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  settings: CostingSettings;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExportPdf: (supplier: string, withPrices: boolean) => void;
  onPrintPdf: (supplier: string) => void;
  /** Sends one supplier's PDF to them on WhatsApp. */
  onSendWhatsapp: (supplier: string) => void;
  /** The supplier's phone from הגדרות פרופילים (empty = not set). */
  phoneFor: (supplier: string) => string | undefined;
  /** The page's settings (prices, suppliers), when the page has no title bar of its own. */
  onOpenSettings?: () => void;
}) {
  const rows = useMemo(() => profileOrderRows(costing, project, settings.kgPriceBySeries), [costing, project, settings.kgPriceBySeries]);
  const [dialog, setDialog] = useState<{ edit?: ExtraProfileRow } | null>(null);
  const groups = useMemo(() => bySupplier(rows), [rows]);
  const [only, setOnly] = useState<string>("");
  const shown = only ? [...groups.entries()].filter(([k]) => k === only) : [...groups.entries()];
  const totalBars = rows.reduce((s, r) => s + r.bars, 0);
  const totalKg = rows.reduce((s, r) => s + rowKg(r), 0);
  const totalCost = rows.reduce((s, r) => s + (rowCost(r) ?? 0), 0);
  const unpriced = rows.filter((r) => rowCost(r) == null || !r.barKg).length;
  const removed = Object.values(project.profileEdits).filter((e) => e.removed).length;

  const setEdit = (key: string, patch: { bars?: number | undefined; removed?: boolean }) =>
    updateProject((p) => {
      if (key.startsWith("extra:")) {
        const id = key.slice(6);
        return patch.removed
          ? { ...p, extraProfiles: p.extraProfiles.filter((x) => x.id !== id) }
          : { ...p, extraProfiles: p.extraProfiles.map((x) => (x.id === id ? { ...x, bars: patch.bars ?? x.bars } : x)) };
      }
      return { ...p, profileEdits: { ...p.profileEdits, [key]: { ...p.profileEdits[key], ...patch } } };
    });

  // One order per supplier: with several (and none chosen in the filter) the bar asks which one.
  const targets = shown.map(([k]) => k);
  const perSupplier = (run: (supplier: string) => void) =>
    targets.length > 1 ? { choices: targets.map((k) => ({ label: k, onClick: () => run(k) })) } : { onClick: () => targets[0] != null && run(targets[0]) };

  return (
    <div className="flex flex-col gap-3 min-w-0">
    <OrderActionBar
      title="הזמנת חומר"
      settings={onOpenSettings && { onClick: onOpenSettings, title: "הגדרות פרופילים" }}
      pricedPdf={{ ...perSupplier((k) => onExportPdf(k, true)), disabled: !rows.length }}
      print={{ ...perSupplier(onPrintPdf), disabled: !rows.length }}
      pdf={{ ...perSupplier((k) => onExportPdf(k, false)), disabled: !rows.length }}
      whatsapp={{ ...perSupplier(onSendWhatsapp), phone: targets.length === 1 ? phoneFor(targets[0]) : undefined, setupHint: "הגדרות פרופילים ← ספקים", disabled: !rows.length }}
    />
    <Section
      title="מוטות לפי ספק"
      subtitle={`מוטות שלמים לכל מק״ט לפי מיטוב החיתוך (מוט ${num1.format(settings.cutting.stockLengthMm / 1000)} מ׳, אלא אם הוגדר אחרת לפרופיל). העלות בפרויקט מחושבת מאותם מוטות — לא מק״ג נטו.`}
      actions={
        <>
          <select className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm" value={only} onChange={(e) => setOnly(e.target.value)} aria-label="ספק">
            <option value="">כל הספקים</option>
            {[...groups.keys()].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </>
      }
    >
      {rows.length === 0 ? (
        <div className="text-sm text-slate-500">
          אין פרופילים להזמנה. בחרו תבניות ייצור בייצור ועלויות ← &quot;פריטים ותבניות&quot; וודאו שלפריטים יש מידות, או הוסיפו מוטות בכפתור ״הוספת מוטות״ למטה.
        </div>
      ) : (
        <>
          <JobTotals
            totals={[
              { label: "מק״טים", value: String(rows.length) },
              { label: "סה״כ מוטות", value: String(totalBars) },
              { label: "סה״כ מטרים", value: metersText(rows.reduce((s, r) => s + (r.bars * r.stockMm) / 1000, 0)), note: "אורך המוטות המלא" },
              { label: "סה״כ משקל", value: `${num1.format(totalKg)} ק״ג` },
              { label: "סה״כ לפני מע״מ", value: ils.format(totalCost), note: unpriced ? `בלי ${unpriced} מק״טים שחסר להם מחיר` : undefined, tone: "price" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              גוון / צבע
              <TextField className="w-48" value={project.profileColor} onCommit={(v) => updateProject((p) => ({ ...p, profileColor: v }))} placeholder="למשל: לבן RAL 9016" />
            </label>
            {removed > 0 && (
              <button
                type="button"
                className="btn btn-ghost py-1 text-xs"
                onClick={() => updateProject((p) => ({ ...p, profileEdits: Object.fromEntries(Object.entries(p.profileEdits).map(([k, v]) => [k, { ...v, removed: false }])) }))}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden />
                החזרת {removed} מק״טים שהוסרו
              </button>
            )}
          </div>
          {shown.map(([supplier, list]) => {
            const bars = list.reduce((s, r) => s + r.bars, 0);
            const kg = list.reduce((s, r) => s + rowKg(r), 0);
            const cost = list.reduce((s, r) => s + (rowCost(r) ?? 0), 0);
            return (
              <div key={supplier} className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                  <span className="font-semibold">{supplier}</span>
                  <span className="text-xs text-slate-500">
                    {list.length} מק״טים · {bars} מוטות · {num1.format(kg)} ק״ג
                  </span>
                  <span className="flex-1" />
                  <span className="font-bold tabular-nums text-emerald-800" dir="ltr">{ils.format(cost)}</span>
                </div>
                <div className="job-list p-2">
                  <table className="job-table">
                    <thead>
                      <tr>
                        <th>שרטוט</th>
                        <th>מק״ט ותיאור</th>
                        <th>סדרה</th>
                        <th className="num">אורך מוט</th>
                        <th className="num">מוטות</th>
                        <th className="num">ק״ג למוט</th>
                        <th className="num">סה״כ ק״ג</th>
                        <th className="num">מחיר למוט</th>
                        <th className="num">סה״כ</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((r) => {
                        const cost = rowCost(r);
                        return (
                          <tr key={r.key}>
                            <td>
                              {makatImageUrl(r.makat) ? (
                                <img src={makatImageUrl(r.makat)} alt={`שרטוט ${r.makat}`} loading="lazy" className="h-12 w-16 object-contain rounded bg-white border border-slate-100" />
                              ) : (
                                <span className="text-xs text-slate-300">—</span>
                              )}
                            </td>
                            <td className="wide">
                              <bdi className="font-bold tabular-nums">{r.makat}</bdi> {r.name}
                              {r.extra && (
                                <span className="ms-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] px-1.5 leading-4 whitespace-nowrap">
                                  {r.manual ? "נוסף ידנית · לא בקטלוג" : "נוסף ידנית"}
                                </span>
                              )}
                              {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
                              <JobWindowList refs={windowsOf(costing.groups.find((g) => g.key === r.key)?.pieces)} />
                            </td>
                            <td data-label="סדרה">{r.series || "—"}</td>
                            <td className="num" data-label="אורך מוט">{num1.format(r.stockMm / 1000)} מ׳</td>
                            <td className="num" data-label="מוטות">
                              <NumberField className="w-16" value={r.bars} allowEmpty={!r.extra} onCommit={(v) => setEdit(r.key, { bars: v ?? undefined })} ariaLabel="מוטות" />
                              {r.edited && <div className="text-[11px] text-slate-500">בתכנון: {r.plannedBars}</div>}
                            </td>
                            <td className="num" data-label="ק״ג למוט">{r.barKg ? num2.format(r.barKg) : <VerifyBadge>חסר משקל</VerifyBadge>}</td>
                            <td className="num" data-label="סה״כ ק״ג">{num1.format(rowKg(r))}</td>
                            <td className="num" data-label="מחיר למוט">{r.kgPrice != null && r.barKg ? ils.format(r.barKg * r.kgPrice) : "—"}</td>
                            <td className="price" data-label="סה״כ">{cost != null ? ils.format(cost) : <VerifyBadge>אין מחיר לק״ג</VerifyBadge>}</td>
                            <td className="whitespace-nowrap">
                              {r.edited && (
                                <button type="button" className="btn btn-ghost px-1.5" title="חזרה לכמות המחושבת" aria-label="איפוס" onClick={() => setEdit(r.key, { bars: undefined })}>
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                              )}
                              {r.extra && (
                                <button
                                  type="button"
                                  className="btn btn-ghost px-1.5"
                                  aria-label="עריכה"
                                  title="עריכת השורה"
                                  onClick={() => setDialog({ edit: project.extraProfiles.find((x) => `extra:${x.id}` === r.key) })}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost px-1.5 text-rose-600"
                                aria-label="הסרה"
                                title={r.extra ? "מחיקת השורה" : "הסרה מההזמנה (אפשר להחזיר)"}
                                onClick={() => (!r.extra || window.confirm(`למחוק את ${r.makat} (${r.bars} מוטות) מההזמנה?`)) && setEdit(r.key, { removed: true })}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}
      <div className="flex flex-wrap gap-2 items-start">
        <label className="grid gap-1 flex-1 min-w-[16rem] text-sm">
          הערות להזמנה
          <textarea
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm min-h-[50px]"
            defaultValue={project.profileNotes}
            onBlur={(e) => e.target.value !== project.profileNotes && updateProject((p) => ({ ...p, profileNotes: e.target.value }))}
          />
        </label>
      </div>
      {dialog && (
        <AddBarsDialog
          settings={settings}
          rows={rows}
          editing={dialog.edit}
          onClose={() => setDialog(null)}
          onAdd={(added) => {
            updateProject((p) => ({ ...p, extraProfiles: [...p.extraProfiles, ...added] }));
            setDialog(null);
          }}
          onUpdate={(row) => {
            updateProject((p) => ({ ...p, extraProfiles: p.extraProfiles.map((x) => (x.id === row.id ? row : x)) }));
            setDialog(null);
          }}
        />
      )}
    </Section>
    <JobBottomBar
      add={{ label: "הוספת מוטות", onClick: () => setDialog({}) }}
      facts={[
        { label: "מק״טים", value: String(rows.length) },
        { label: "מוטות", value: String(totalBars) },
        { label: "ק״ג", value: num1.format(totalKg) },
      ]}
      total={{ label: "סה״כ לפני מע״מ", value: ils.format(totalCost), note: unpriced ? `בלי ${unpriced} מק״טים שחסר להם מחיר` : undefined }}
    />
    </div>
  );
}
