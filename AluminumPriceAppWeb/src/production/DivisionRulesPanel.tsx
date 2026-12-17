// הגדרות חלוקה — the construction rules a drawing with divisions is built with (divisionRules.ts), per series.
// Bundled values come from the Klil catalogs (source on every row); an edit is saved as the series' own copy and can be
// reset. Confirming a value ("אומת") removes the "לאימות" mark from every piece cut with it.
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { BUNDLED_DIVISION_RULES, divisionRulesFor, type DivisionRules, type EdgeKind } from "./divisionRules";
import type { CostingSettings } from "./types";
import { NumberField, VerifyBadge } from "./ui";

type SetFn = (fn: (s: CostingSettings) => CostingSettings) => void;

const EDGE: Record<EdgeKind, string> = { frame: "משקוף", mullion: "חציץ", bar: "חציץ זיגוג" };

function Row({ title, source, verified, onVerified, children }: { title: string; source: string; verified: boolean; onVerified: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div className={`rounded-lg border p-2.5 grid gap-1.5 ${verified ? "border-slate-200" : "border-amber-200 bg-amber-50/40"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{title}</span>
        {!verified && <VerifyBadge>לאימות</VerifyBadge>}
        <label className="ms-auto flex items-center gap-1 text-xs">
          <input type="checkbox" checked={verified} onChange={(e) => onVerified(e.target.checked)} />
          אומת
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">{children}</div>
      <div className="text-xs text-slate-500">מקור: {source}</div>
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="flex items-center gap-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <NumberField className="w-16" value={value} onCommit={(n) => n != null && onChange(n)} ariaLabel={label} />
    </label>
  );
}

export function DivisionRulesPanel({ s, set }: { s: CostingSettings; set: SetFn }) {
  const seriesList = BUNDLED_DIVISION_RULES.map((r) => r.series);
  const [series, setSeries] = useState(seriesList[0] ?? "");
  const rules = divisionRulesFor(series, s.divisionRules);
  const edited = (s.divisionRules ?? []).some((r) => r.series === series);
  if (!rules) return <div className="text-sm text-slate-500">אין עדיין כללי חלוקה.</div>;
  const save = (fn: (r: DivisionRules) => DivisionRules) =>
    set((x) => ({ ...x, divisionRules: [...(x.divisionRules ?? []).filter((r) => r.series !== series), fn(structuredClone(rules))] }));
  const reset = () => set((x) => ({ ...x, divisionRules: (x.divisionRules ?? []).filter((r) => r.series !== series) }));

  return (
    <div className="grid gap-2">
      <p className="text-sm text-slate-600">
        כאשר בשרטוט הפריט יש חלוקה (חציץ אנכי/אופקי, קבוע ליד כנף, חציץ זיגוג שמחלק זכוכית) — החיתוך, הזכוכית, הסרגלים והעלות נבנים לפי
        השרטוט עם הערכים שכאן. כל מידה בשרטוט נמדדת מקצה המשקוף החיצוני או ממרכז החציץ, וממנה מנכים בכל צד לפי מה שיש בו. הערכים
        לקוחים מטבלאות קטלוג קליל (המקור בכל שורה); ערך שהוסק ולא הופיע במפורש מסומן לאימות.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>סדרה</span>
        <select className="rounded-md border border-slate-300 bg-white px-2 py-1" value={series} onChange={(e) => setSeries(e.target.value)}>
          {seriesList.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <span className="text-slate-500">{rules.title}</span>
        {edited && (
          <button type="button" className="btn btn-ghost py-1 text-xs" onClick={reset}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
            חזרה לערכי הקטלוג
          </button>
        )}
      </div>
      <div className="text-xs text-slate-500">כל הערכים במ״מ, ניכוי לכל צד.</div>
      <div className="grid gap-2">
            {rules.mullion && (
              <Row
                title={`${rules.mullion.name} ${rules.mullion.makat}`}
                source={rules.mullion.source}
                verified={rules.mullion.verified}
                onVerified={(v) => save((r) => ({ ...r, mullion: { ...r.mullion!, verified: v } }))}
              >
                <Num label="קצה מול משקוף" value={rules.mullion.end.frame} onChange={(n) => save((r) => ({ ...r, mullion: { ...r.mullion!, end: { ...r.mullion!.end, frame: n } } }))} />
                <Num label="קצה מול חציץ" value={rules.mullion.end.mullion} onChange={(n) => save((r) => ({ ...r, mullion: { ...r.mullion!, end: { ...r.mullion!.end, mullion: n } } }))} />
              </Row>
            )}
            {rules.sash && (
              <Row
                title={`כנף ${rules.sash.makat ?? ""}`}
                source={rules.sash.source}
                verified={rules.sash.verified}
                onVerified={(v) => save((r) => ({ ...r, sash: { ...r.sash!, verified: v } }))}
              >
                <Num label="צד משקוף" value={rules.sash.side.frame} onChange={(n) => save((r) => ({ ...r, sash: { ...r.sash!, side: { ...r.sash!.side, frame: n } } }))} />
                <Num label="צד חציץ" value={rules.sash.side.mullion} onChange={(n) => save((r) => ({ ...r, sash: { ...r.sash!, side: { ...r.sash!.side, mullion: n } } }))} />
                <Num label="זכוכית מהכנף, לכל צד" value={rules.sash.glassPerSide} onChange={(n) => save((r) => ({ ...r, sash: { ...r.sash!, glassPerSide: n } }))} />
                {rules.sash.bead && (
                  <>
                    <Num label={`סרגל ${rules.sash.bead.byThickness ? "(לפי עובי הזכוכית)" : rules.sash.bead.makat} רוחב: כנף −`} value={rules.sash.bead.w} onChange={(n) => save((r) => ({ ...r, sash: { ...r.sash!, bead: { ...r.sash!.bead!, w: n } } }))} />
                    <Num label="גובה: כנף −" value={rules.sash.bead.h} onChange={(n) => save((r) => ({ ...r, sash: { ...r.sash!, bead: { ...r.sash!.bead!, h: n } } }))} />
                  </>
                )}
              </Row>
            )}
            {(["fixedGlass", "fixedBead"] as const).map((key) => {
              const v = rules[key];
              if (!v) return null;
              return (
                <Row
                  key={key}
                  title={key === "fixedGlass" ? "זכוכית בקבוע" : `סרגלי זיגוג בקבוע (${rules.fixedBead!.byThickness.map((b) => b.makats.join("/")).join(", ")})`}
                  source={v.source}
                  verified={v.verified}
                  onVerified={(ok) => save((r) => ({ ...r, [key]: { ...r[key]!, verified: ok } }))}
                >
                  {(["w", "h"] as const).map((ax) =>
                    (["frame", "mullion", "bar"] as const).map((k) => (
                      <Num
                        key={`${ax}${k}`}
                        label={`${ax === "w" ? "רוחב" : "גובה"} · ${EDGE[k]}`}
                        value={v[ax][k]}
                        onChange={(n) => save((r) => ({ ...r, [key]: { ...r[key]!, [ax]: { ...r[key]![ax], [k]: n } } }))}
                      />
                    )),
                  )}
                </Row>
              );
            })}
            {rules.bar && (
              <Row
                title={`${rules.bar.name} ${rules.bar.makat}`}
                source={rules.bar.source}
                verified={rules.bar.verified}
                onVerified={(v) => save((r) => ({ ...r, bar: { ...r.bar!, verified: v } }))}
              >
                <Num label="מעבר לזכוכית בקבוע, לכל קצה" value={rules.bar.overGlass.fixed} onChange={(n) => save((r) => ({ ...r, bar: { ...r.bar!, overGlass: { ...r.bar!.overGlass, fixed: n } } }))} />
                <Num label="בכנף" value={rules.bar.overGlass.sash} onChange={(n) => save((r) => ({ ...r, bar: { ...r.bar!, overGlass: { ...r.bar!.overGlass, sash: n } } }))} />
              </Row>
            )}
            {rules.barGlass && (
              <Row
                title="זכוכית ליד חציץ זיגוג"
                source={rules.barGlass.source}
                verified={rules.barGlass.verified}
                onVerified={(v) => save((r) => ({ ...r, barGlass: { ...r.barGlass!, verified: v } }))}
              >
                <Num label="לכל צד" value={rules.barGlass.perSide} onChange={(n) => save((r) => ({ ...r, barGlass: { ...r.barGlass!, perSide: n } }))} />
              </Row>
            )}
      </div>
      {rules.notes?.length ? (
        <ul className="text-xs text-slate-500 list-disc ps-5">
          {rules.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs text-slate-500">
        סדרות ללא כללי חלוקה (הזזה, דלתות וסדרות שעוד לא הוזנו) נחתכות לפי נוסחאות התבנית, ובפריט מופיעה הערה כשהשרטוט כולל חלוקה שהתבנית לא מתארת.
      </p>
    </div>
  );
}
