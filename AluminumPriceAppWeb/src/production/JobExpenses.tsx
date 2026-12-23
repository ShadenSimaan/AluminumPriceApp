// Everything the job costs, one row per page of the job: what is bought there, how much, and a tap to open it. The
// amounts are the ones calculated on those pages (see orderCosts.ts); the expenses typed on the job come last.
import { ChevronLeft, Copy, Trash2 } from "lucide-react";
import type { AppState, Quote } from "../types";
import { motorsForSupplier } from "../quote/shutterMotors";
import { jobBoxRows, jobShutterRows } from "./boxShutterOrder";
import { isMotorRow, type ProjectCosting } from "./compute";
import type { CostCategory } from "./estimates";
import { ils, num1, num2 } from "./format";
import { jobMotorRows } from "./motorOrder";
import { coveredBy } from "./orderCosts";
import { preframeOrderSummary } from "./preframeOrder";
import { profileOrderRows } from "./profileOrder";
import type { OrderKind } from "./ProductionPage";
import type { ProjectRecord } from "./types";
import { NumberField, Section, TextField, VerifyBadge } from "./ui";

type Row = { key: string; emoji: string; label: string; detail?: string; amount: number; estimated?: number; page?: OrderKind; missing?: string };

const pieces = (list: { qty: number }[]) => list.reduce((s, r) => s + r.qty, 0);
const some = (n: number, one: string, many: string) => (n === 1 ? one : `${num2.format(n)} ${many}`);

function expenseRows(state: AppState, quote: Quote, costing: ProjectCosting, project: ProjectRecord, readyMade: boolean): Row[] {
  const c = costing.costs;
  const est = (k: CostCategory) => c.estimatedBy[k] ?? 0;
  const missing = (k: "hardware" | "motors" | "frames") => costing.unpriced.find((x) => x.category === k)?.count ?? 0;
  const lack = (n: number, one: string, many: string) => (n ? `חסר מחיר ל${n === 1 ? one : `-${num2.format(n)} ${many}`}` : undefined);
  const bars = profileOrderRows(costing, project);
  const glassUnits = pieces(costing.glassRows);
  const hardware = costing.hardware.filter((h) => !isMotorRow(h)).length;
  const motors = pieces(jobMotorRows(quote.items, motorsForSupplier(state.shutterMotors, project.motorSupplierId), project));
  const shutters = pieces(jobShutterRows(project, state.shutterMotors.rollerShutters));
  const withShutter = costing.lines.filter((l) => l.shutter).reduce((s, l) => s + l.units, 0);
  const boxes = pieces(jobBoxRows(project, state.shutterMotors.boxes));
  const screens = costing.lines.filter((l) => l.screen && l.screenCost > 0).reduce((s, l) => s + l.units, 0);
  const bought = costing.lines.filter((l) => l.supplier).reduce((s, l) => s + l.units, 0);
  return [
    { key: "purchased", emoji: "🌍", label: "מחיר הספק למוצרים מוכנים", detail: bought ? some(bought, "חלון אחד", "חלונות") : "", amount: c.purchased },
    { key: "purchaseShipping", emoji: "🚛", label: "אריזה והובלה אצל הספק", amount: c.purchaseShipping },
    { key: "aluminum", emoji: "🧱", label: "אלומיניום", detail: bars.length ? `${some(bars.length, "מק״ט אחד", "מק״טים")} · ${some(bars.reduce((s, r) => s + r.bars, 0), "מוט אחד", "מוטות")}, כולל פחת` : "", amount: c.aluminum, estimated: est("aluminum"), page: "profiles" },
    { key: "glass", emoji: "🪟", label: "זכוכית", detail: glassUnits ? `${some(glassUnits, "יחידה אחת", "יחידות")} · ${num2.format(costing.glassRows.reduce((s, r) => s + r.areaM2, 0))} מ״ר` : "", amount: c.glass, estimated: est("glass"), page: "glass" },
    { key: "hardware", emoji: "🔩", label: "פרזול ואביזרים", detail: hardware ? `${some(hardware, "פריט אחד", "פריטים")}, בלי המנועים` : "", amount: c.hardware, estimated: est("hardware"), page: "hardware", missing: lack(missing("hardware"), "תוספת אחת מההצעה", "תוספות מההצעה") },
    { key: "motors", emoji: "⚡", label: "מנועים", detail: motors ? some(motors, "מנוע אחד", "מנועים") : "", amount: c.motors, page: "motors", missing: lack(missing("motors"), "מנוע אחד", "מנועים") },
    { key: "shutters", emoji: "🎚️", label: "תריסים", detail: shutters ? `${some(shutters, "תריס אחד", "תריסים")} לפי דף ההזמנה` : withShutter ? `${some(withShutter, "תריס אחד", "תריסים")} לפי מידות החלונות` : "", amount: c.shutters, estimated: est("shutters"), page: "shutters" },
    { key: "boxes", emoji: "📦", label: "ארגזי תריס", detail: boxes ? some(boxes, "ארגז אחד", "ארגזים") : "", amount: c.boxes, page: "boxes" },
    { key: "frames", emoji: "📐", label: "פריקסטים ומשקופי עיוור", detail: preframeOrderSummary(project.preframes).text, amount: c.frames, page: "preframes", missing: lack(missing("frames"), "משקוף אחד", "משקופים") },
    { key: "screens", emoji: "🕸️", label: "רשתות", detail: screens ? some(screens, "רשת אחת", "רשתות") : "", amount: c.screens, estimated: est("screens") },
    { key: "labor", emoji: "🛠️", label: readyMade ? "התקנה" : "ייצור והתקנה", amount: c.labor, estimated: est("labor") },
    { key: "extras", emoji: "🚚", label: readyMade ? "הובלה, מכס והוצאות יבוא" : "הובלה והוצאות נוספות", detail: project.extraCosts.filter((x) => x.amount > 0 && !coveredBy(x, c)).map((x) => x.name).join(", "), amount: c.extras },
    { key: "quoteExpenses", emoji: "🧾", label: "הובלה ועבודה מההצעה", detail: costing.quoteExpenses.map((e) => e.name).join(", "), amount: c.quoteExpenses },
  ];
}

export function ExpenseList({ state, quote, costing, project, readyMade, onOpen }: { state: AppState; quote: Quote; costing: ProjectCosting; project: ProjectRecord; readyMade: boolean; onOpen?: (kind: OrderKind) => void }) {
  const total = costing.costs.total;
  const all = expenseRows(state, quote, costing, project, readyMade);
  const rows = all.filter((r) => r.amount > 0.005 || r.missing);
  const empty = all.filter((r) => !rows.includes(r) && r.page && !readyMade);
  const body = (r: Row) => (
    <>
      <span className="text-2xl leading-none" aria-hidden>{r.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-slate-900">{r.label}</span>
        {r.detail && <span className="block text-xs text-slate-500">{r.detail}</span>}
        {r.missing && <span className="mt-0.5 block"><VerifyBadge>{r.missing}</VerifyBadge></span>}
      </span>
      <span className="shrink-0 text-end tabular-nums">
        <span className="block text-base font-bold" dir="ltr">{r.amount > 0.005 ? ils.format(r.amount) : "—"}</span>
        {(r.estimated ?? 0) > 0.5 ? (
          <span className="block text-[11px] text-amber-700">{r.estimated! >= r.amount - 0.5 ? "הערכה" : `מזה הערכה ${ils.format(r.estimated!)}`}</span>
        ) : (
          r.amount > 0.005 && total > 0 && <span className="block text-[11px] text-slate-500">{num1.format((r.amount / total) * 100)}%</span>
        )}
      </span>
    </>
  );
  return (
    <Section title="כל ההוצאות של העבודה" subtitle={`מחושב אוטומטית מדפי העבודה, לפני מע״מ.${readyMade ? "" : " לחיצה על שורה פותחת את הדף שלה."}`}>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200" data-testid="job-expenses">
        {rows.map((r) => (
          <li key={r.key} data-expense={r.key}>
            {r.page && onOpen && !(readyMade && ["profiles", "glass", "hardware"].includes(r.page)) ? (
              <button type="button" className="flex w-full items-center gap-3 px-3 py-2.5 text-start hover:bg-sky-50" onClick={() => onOpen(r.page!)}>
                {body(r)}
                <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              </button>
            ) : (
              <div className="flex items-center gap-3 px-3 py-2.5">
                {body(r)}
                <span className="w-4 shrink-0" />
              </div>
            )}
          </li>
        ))}
        <li className="flex items-center gap-3 bg-slate-50 px-3 py-3 text-base font-bold" data-expense="total">
          <span className="flex-1">סה״כ הוצאות</span>
          <span className="tabular-nums" dir="ltr">{ils.format(total)}</span>
          <span className="w-4 shrink-0" />
        </li>
      </ul>
      {empty.length > 0 && <p className="text-xs text-slate-500">אין בעבודה הזו: {empty.map((r) => r.label).join(", ")}.</p>}
    </Section>
  );
}

const IMPORT_COSTS = ["הובלה ימית", "מכס ומסים", "עמיל מכס", "הובלה מהנמל", "אחסנה בנמל", "מנוף"];
const COVERED_TEXT = { boxes: "דף הזמנת הארגזים", frames: "דף הפריקסטים" } as const;

/** The expenses typed on the job (delivery, crane, subcontractor…). */
export function ExtraCostsSection({ costing, project, updateProject, readyMade }: { costing: ProjectCosting; project: ProjectRecord; updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void; readyMade: boolean }) {
  const set = (id: string, patch: Partial<ProjectRecord["extraCosts"][number]>) => updateProject((p) => ({ ...p, extraCosts: p.extraCosts.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  const add = (list: { name: string; amount: number }[]) => updateProject((p) => ({ ...p, extraCosts: [...p.extraCosts, ...list.map((x) => ({ id: crypto.randomUUID(), ...x }))] }));
  return (
    <Section
      title={readyMade ? "הובלה, מכס והוצאות יבוא" : "הובלה והוצאות נוספות"}
      subtitle={readyMade ? "הוצאות היבוא של המשלוח (ב-₪): הובלה ימית, מכס, עמיל, הובלה מהנמל…" : "הוצאות שאין להן דף משלהן: הובלה, מנוף, חומרי עזר, קבלן משנה…"}
    >
      <div className="grid gap-1.5">
        {costing.quoteExpenses.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm" data-testid="quote-expenses">
            <span className="min-w-0 flex-1 basis-60">
              נלקח מההצעה: {costing.quoteExpenses.map((e) => `${e.name} ${ils.format(e.amount)}`).join(" · ")}. סכום שיוזן כאן יחליף אותם.
            </span>
            <button type="button" className="btn btn-secondary py-1" onClick={() => add(costing.quoteExpenses)}>
              <Copy className="h-4 w-4" aria-hidden />
              העתקה לעריכה
            </button>
          </div>
        )}
        {readyMade && (
          <div className="flex flex-wrap gap-1.5">
            {IMPORT_COSTS.filter((n) => !project.extraCosts.some((e) => e.name === n)).map((name) => (
              <button key={name} type="button" className="rounded-full border border-dashed border-sky-300 px-3 py-1 text-xs text-sky-800 hover:bg-sky-50" onClick={() => add([{ name, amount: 0 }])}>
                + {name}
              </button>
            ))}
          </div>
        )}
        {project.extraCosts.map((x) => {
          const covered = coveredBy(x, costing.costs);
          const both = coveredBy({ ...x, countAnyway: false }, costing.costs);
          return (
            <div key={x.id} data-extra-cost className="grid gap-1">
              <div className="flex items-center gap-2">
                <TextField className="flex-1" value={x.name} ariaLabel="שם ההוצאה" onCommit={(name) => set(x.id, { name })} />
                <NumberField className={`w-28 ${covered ? "line-through opacity-60" : ""}`} value={x.amount} allowEmpty={false} ariaLabel="סכום" onCommit={(amount) => set(x.id, { amount: amount ?? 0 })} />
                <span className="text-sm text-slate-500">₪</span>
                <button type="button" className="btn btn-ghost px-2 text-rose-600" aria-label="מחיקה" onClick={() => updateProject((p) => ({ ...p, extraCosts: p.extraCosts.filter((e) => e.id !== x.id) }))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {both && (
                <label className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900" data-testid="covered-cost">
                  <input type="checkbox" className="h-4 w-4 shrink-0" checked={!covered} onChange={(e) => set(x.id, { countAnyway: e.target.checked })} />
                  <span>{covered ? `לא נספר, כי ${COVERED_TEXT[both]} כבר מחושב. לסמן כדי להוסיף גם את הסכום הזה.` : `נספר בנוסף למה שחושב ב${COVERED_TEXT[both]}.`}</span>
                </label>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
