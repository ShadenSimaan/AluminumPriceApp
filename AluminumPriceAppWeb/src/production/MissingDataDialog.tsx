// השלמת נתונים — the pop-up that asks for what a page is missing, on that page (opened by
// useMissingData.tsx). Leaving a field empty is fine: the value stays missing and the bar stays.
import { useMemo, useState, type ReactNode } from "react";
import { Check, ExternalLink, Plus, Trash2 } from "lucide-react";
import { RfqModal } from "../rfq/ui";
import type { ShutterMotorSettings } from "../quote/shutterMotors";
import { BASIS_LABELS, seriesLabel } from "./accessoryLibrary";
import { effectiveCatalog, type EffectiveCatalog } from "./catalog";
import { OPENING_KIND_LABELS } from "./compute";
import { computeFormula, normalizeFormula } from "./formula";
import { GAP_OPTIONS, PANE_THICKNESSES } from "./glassRules";
import {
  emptyAnswers,
  glassAnswerError,
  paneVars,
  valueKey,
  varKey,
  varsWithAnswers,
  type GlassAnswer,
  type MissingAnswers,
  type PaneAnswer,
  type RuleAnswer,
} from "./missingData";
import type { MissingNeed, NeedData } from "./missingNeeds";
import type { CostingSettings, HardwareBasis, ShutterUnit } from "./types";

type NeedOf<K extends NeedData["kind"]> = Extract<MissingNeed, { kind: K }>;

const GROUPS: { title: string; note: string; kinds: NeedData["kind"][] }[] = [
  { title: "מידות חלון", note: "", kinds: ["size"] },
  { title: "תבנית ייצור", note: "לעבודה הזו", kinds: ["template"] },
  { title: "מידות משנה", note: "לעבודה הזו", kinds: ["lineVar"] },
  { title: "נוסחאות חיתוך", note: "נשמר בתבנית — לכל העבודות", kinds: ["partFormula"] },
  { title: "מידות זכוכית", note: "", kinds: ["glassSize", "orderLine"] },
  { title: "הרכב זכוכית לפי סדרה", note: "לכל העבודות", kinds: ["glassBuild"] },
  { title: "מחירי זכוכית", note: "לכל העבודות · לפני מע״מ", kinds: ["panePrice", "glassTypePrice"] },
  { title: "אלומיניום", note: "לכל העבודות · לפני מע״מ", kinds: ["kgPrice", "profileWeight"] },
  { title: "פרזול לסדרה", note: "לכל העבודות", kinds: ["hardwareRules"] },
  { title: "מחירי פרזול ואביזרים", note: "לפני מע״מ", kinds: ["hardwarePrice"] },
  { title: "מנועים", note: "לעבודה הזו", kinds: ["motorCapacity"] },
  { title: "תריסים ורשתות", note: "לכל העבודות · לפני מע״מ", kinds: ["shutterPrice", "screenPrice"] },
  { title: "עלויות ייצור והתקנה", note: "לכל העבודות · ממלאים רק מה שרלוונטי", kinds: ["labor"] },
  { title: "פרטי ספק", note: "לא חובה — לשליחת ההזמנה בוואטסאפ", kinds: ["supplier"] },
];

const INPUT = "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";

const parseNumber = (text: string): number | null => {
  const t = text.replace(",", ".").trim();
  return t && isFinite(Number(t)) ? Number(t) : null;
};

/** Number typed freely; the parsed value is reported on every key, so saving never misses the last field. */
function Num({ value, onChange, label, className = "w-28", placeholder }: { value: number | null | undefined; onChange: (v: number | null) => void; label: string; className?: string; placeholder?: string }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  // Rows share inputs by position: after one is removed, the text follows the value it now shows.
  if (parseNumber(text) !== (value ?? null)) setText(value == null ? "" : String(value));
  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      aria-label={label}
      placeholder={placeholder}
      className={`${INPUT} text-end tabular-nums ${className}`}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseNumber(e.target.value));
      }}
    />
  );
}

function Row({ title, detail, refs, children }: { title: ReactNode; detail?: ReactNode; refs?: string[]; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex-1 min-w-[11rem]">
        <div className="font-medium">{title}</div>
        {detail && <div className="text-xs text-slate-500">{detail}</div>}
        {refs && refs.length > 0 && <div className="text-xs text-slate-500">עבור: {refs.slice(0, 8).join(", ")}{refs.length > 8 ? "…" : ""}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm min-w-0">{children}</div>
    </div>
  );
}

const SHUTTER_UNITS: Record<ShutterUnit, string> = { m2: "₪ למ״ר", width_m: "₪ למטר רוחב", height_m: "₪ למטר גובה", unit: "₪ ליחידה" };
const LABOR_FIELDS = [
  ["manufacturingPerUnit", "ייצור — ₪ לפריט"],
  ["manufacturingPerM2", "ייצור — ₪ למ״ר"],
  ["installationPerUnit", "התקנה — ₪ לפריט"],
  ["installationPerM2", "התקנה — ₪ למ״ר"],
] as const;

export function MissingDataDialog({
  needs,
  settings,
  motors,
  onSave,
  onClose,
  onOpenQuote,
}: {
  needs: MissingNeed[];
  settings: CostingSettings;
  motors?: ShutterMotorSettings;
  onSave: (answers: MissingAnswers) => void;
  onClose: () => void;
  onOpenQuote?: () => void;
}) {
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const [answers, setAnswers] = useState<MissingAnswers>(() => initialAnswers(needs));
  const setValue = (key: string, v: number | string | null) => setAnswers((a) => ({ ...a, values: { ...a.values, [key]: v } }));
  const setGlass = (id: string, g: GlassAnswer) => setAnswers((a) => ({ ...a, glass: { ...a.glass, [id]: g } }));
  const setRules = (id: string, r: RuleAnswer[]) => setAnswers((a) => ({ ...a, rules: { ...a.rules, [id]: r } }));

  const glassNeeds = needs.filter((n): n is NeedOf<"glassSize"> => n.kind === "glassSize");
  const complete = withSharedFormulas(glassNeeds, answers);
  const errors = new Map(glassNeeds.map((n) => [n.id, glassAnswerError(complete.glass[n.id], varsWithAnswers(n.lineId, n.vars, complete))]));
  const blocked = [...errors.values()].some(Boolean);
  const onlySizes = needs.every((n) => n.kind === "size");

  const field = (n: MissingNeed): ReactNode => {
    const num = (label: string, key = "v", className?: string) => (
      <Num label={label} className={className} value={answers.values[valueKey(n.id, key)] as number | null | undefined} onChange={(v) => setValue(valueKey(n.id, key), v)} />
    );
    const str = (key: string) => (answers.values[valueKey(n.id, key)] as string | undefined) ?? "";
    switch (n.kind) {
      case "size":
        return (
          <Row key={n.id} title={`${n.reference || "פריט"} — חסרים רוחב וגובה`} detail="המידות קובעות גם את המחיר ללקוח, ולכן מזינים אותן בהצעה עצמה.">
            {onOpenQuote && (
              <button type="button" className="btn btn-secondary py-1" onClick={onOpenQuote}>
                <ExternalLink className="w-4 h-4" aria-hidden />
                פתיחת ההצעה
              </button>
            )}
          </Row>
        );
      case "template":
        return (
          <Row key={n.id} title={`${n.reference} — באיזו תבנית מייצרים?`} detail={[n.description, n.series && `סדרה ${n.series}`].filter(Boolean).join(" · ")}>
            <TemplatePicker catalog={catalog} series={n.series} value={str("v")} onChange={(v) => setValue(valueKey(n.id), v)} />
          </Row>
        );
      case "lineVar":
        return (
          <Row key={n.id} title={<>{n.reference} — מידה <bdi dir="ltr">{n.name}</bdi></>} detail={`${n.name.startsWith("H") ? "גובה" : "רוחב"} של חלק ${n.name.slice(1)} בחלון, לפי התבנית ״${n.templateName}״`}>
            {num(`${n.reference} ${n.name}`)} מ״מ
          </Row>
        );
      case "partFormula": {
        const eq = str("v");
        const parsed = normalizeFormula(eq);
        return (
          <Row key={n.id} title={`${n.makat} · ${n.name}`} detail={`אורך החיתוך בתבנית ״${n.templateName}״ (סדרה ${n.series}). L = רוחב, H = גובה`} refs={n.refs}>
            <input className={`${INPUT} w-36`} dir="ltr" aria-label={`נוסחת אורך ${n.makat}`} placeholder="L-100" value={eq} onChange={(e) => setValue(valueKey(n.id), e.target.value)} />
            {eq.trim() && !parsed.expr && <span className="text-xs text-rose-700">נוסחה לא תקינה</span>}
          </Row>
        );
      }
      case "glassSize":
        return (
          <GlassSizeRow
            key={n.id}
            need={n}
            answer={answers.glass[n.id]}
            shared={sharedFormula(glassNeeds, answers, n)}
            answers={answers}
            error={errors.get(n.id) ?? null}
            onChange={(g) => setGlass(n.id, g)}
            onVar={(name, v) => setValue(varKey(n.lineId, name), v)}
          />
        );
      case "orderLine":
        return (
          <Row key={n.id} title={`${n.reference || "שורה"} — מידת הזכוכית המוגמרת`} detail={n.widthMm && n.heightMm ? "המידה מחישוב הייצור — לאשר או לתקן" : "לא מידת החלון"}>
            רוחב {num(`${n.reference} רוחב`, "w", "w-24")} × גובה {num(`${n.reference} גובה`, "h", "w-24")} מ״מ
          </Row>
        );
      case "glassBuild":
        return (
          <Row key={n.id} title={`סדרה ${n.series}`} detail="מבחוץ פנימה. בלי זכוכית פנים = זכוכית יחידה" refs={n.refs}>
            <PaneSelect label="זכוכית חוץ" empty="חוץ…" value={str("outer")} onChange={(v) => setValue(valueKey(n.id, "outer"), v)} />
            <select className={INPUT} aria-label="מרווח אוויר" value={String(answers.values[valueKey(n.id, "gap")] ?? 12)} onChange={(e) => setValue(valueKey(n.id, "gap"), Number(e.target.value))}>
              {GAP_OPTIONS.filter(Boolean).map((g) => (
                <option key={g} value={g}>
                  מרווח {g}
                </option>
              ))}
            </select>
            <PaneSelect label="זכוכית פנים" empty="ללא פנים" value={str("inner")} onChange={(v) => setValue(valueKey(n.id, "inner"), v)} />
          </Row>
        );
      case "panePrice":
        return (
          <Row key={n.id} title={`זכוכית ${n.thickness} מ״מ`} refs={n.refs}>
            {num(`מחיר זכוכית ${n.thickness}`)} ₪ למ״ר
          </Row>
        );
      case "glassTypePrice":
        return (
          <Row key={n.id} title={n.name} refs={n.refs}>
            {num(`מחיר ${n.name}`)} ₪ למ״ר
          </Row>
        );
      case "kgPrice":
        return (
          <Row key={n.id} title={`מחיר אלומיניום — סדרה ${n.series}`} refs={n.refs}>
            {num(`מחיר לק״ג סדרה ${n.series}`)} ₪ לק״ג
          </Row>
        );
      case "profileWeight":
        return (
          <Row key={n.id} title={`משקל ${n.makat} · ${n.name}`} detail={`סדרה ${n.series}`} refs={n.refs}>
            {num(`משקל ${n.makat}`)} גרם למטר
          </Row>
        );
      case "hardwareRules":
        return <HardwareRulesRow key={n.id} need={n} catalog={catalog} rows={answers.rules[n.id] ?? []} onChange={(r) => setRules(n.id, r)} />;
      case "hardwarePrice":
        return (
          <Row key={n.id} title={[n.makat, n.name].filter(Boolean).join(" · ")} detail={n.accessoryId ? "נשמר במחירון — לכל העבודות" : "לעבודה הזו"} refs={n.refs}>
            {num(`מחיר ${n.name}`)} ₪ ליחידה
          </Row>
        );
      case "motorCapacity":
        return (
          <Row key={n.id} title={`${n.reference} — תריס ~${n.weightKg} ק״ג`} detail="מעל המנוע הגדול במחירון. בוחרים מנוע אחרי בדיקה עם המפעל, או מוסיפים מנוע חזק יותר במחירון המנועים.">
            <select className={INPUT} aria-label={`מנוע ${n.reference}`} value={String(answers.values[valueKey(n.id)] ?? "")} onChange={(e) => setValue(valueKey(n.id), e.target.value ? Number(e.target.value) : null)}>
              <option value="">בחירת מנוע…</option>
              {[...(motors?.capacities ?? [])].sort((a, b) => b.maxKg - a.maxKg).map((c) => (
                <option key={c.maxKg} value={c.maxKg}>
                  {c.maxKg} ק״ג · ₪{c.price}
                </option>
              ))}
            </select>
          </Row>
        );
      case "shutterPrice":
        return (
          <Row key={n.id} title="מחיר רכישה לתריס" refs={n.refs}>
            {num("מחיר תריס")} {SHUTTER_UNITS[settings.shutter.unit]}
          </Row>
        );
      case "screenPrice":
        return (
          <Row key={n.id} title="מחיר רשת יתושים (רשת ואביזרים, ללא פרופיל)" refs={n.refs}>
            {num("מחיר רשת")} {settings.screen.unit === "unit" ? "₪ ליחידה" : "₪ למ״ר"}
          </Row>
        );
      case "labor":
        return (
          <div key={n.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            {LABOR_FIELDS.map(([k, label]) => (
              <label key={k} className="grid gap-1">
                {label}
                {num(label, k, "w-full min-w-0")}
              </label>
            ))}
          </div>
        );
      case "supplier":
        return (
          <Row key={n.id} title={n.name || "ספק ההזמנה"}>
            {!n.name && (
              <input className={`${INPUT} w-40`} aria-label="שם הספק" placeholder="שם הספק" value={str("name")} onChange={(e) => setValue(valueKey(n.id, "name"), e.target.value)} />
            )}
            <input className={`${INPUT} w-40`} dir="ltr" type="tel" aria-label="טלפון לוואטסאפ" placeholder="טלפון" value={str("phone")} onChange={(e) => setValue(valueKey(n.id, "phone"), e.target.value)} />
          </Row>
        );
    }
  };

  return (
    <RfqModal
      dir="rtl"
      title="השלמת נתונים חסרים"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            לא עכשיו
          </button>
          {!onlySizes && (
            <button type="button" className="btn btn-primary" disabled={blocked} onClick={() => onSave(complete)}>
              <Check className="w-4 h-4" aria-hidden />
              שמירה
            </button>
          )}
        </>
      }
    >
      <div className="grid gap-4">
        <p className="text-sm text-slate-600">ממלאים מה שידוע ושומרים; שדה שנשאר ריק יישאר ברשימת החסרים.</p>
        {GROUPS.map((g) => {
          const list = needs.filter((n) => g.kinds.includes(n.kind));
          if (!list.length) return null;
          return (
            <section key={g.title} className="grid gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <h4 className="font-semibold">{g.title}</h4>
                {g.note && <span className="text-xs text-slate-500">{g.note}</span>}
              </div>
              {list.map(field)}
            </section>
          );
        })}
      </div>
    </RfqModal>
  );
}

function initialAnswers(needs: MissingNeed[]): MissingAnswers {
  const a = emptyAnswers();
  for (const n of needs) {
    if (n.kind === "glassSize") a.glass[n.id] = emptyGlass(n, "job");
    if (n.kind === "hardwareRules") a.rules[n.id] = [emptyRule()];
    if (n.kind === "orderLine") {
      a.values[valueKey(n.id, "w")] = n.widthMm;
      a.values[valueKey(n.id, "h")] = n.heightMm;
    }
  }
  return a;
}

const emptyRule = (): RuleAnswer => ({ accessoryId: "", makat: "", name: "", basis: "item", qty: 1, price: null });

const emptyGlass = (n: NeedOf<"glassSize">, scope: GlassAnswer["scope"]): GlassAnswer => ({
  scope,
  // A formula counts panes per window; a size for this job counts all the panes to order.
  panes: [{ w: "", h: "", qty: scope === "job" ? n.qty : Math.max(1, Math.round(n.qty / Math.max(1, n.units))) }],
});

const isFilled = (g: GlassAnswer | undefined) => Boolean(g?.panes.some((p) => p.w.trim() && p.h.trim()));

/** The formula typed for another window cut by the same template; undefined when this window has its own answer. */
function sharedFormula(list: NeedOf<"glassSize">[], answers: MissingAnswers, n: NeedOf<"glassSize">): { from: string; answer: GlassAnswer } | undefined {
  if (!n.templateId || isFilled(answers.glass[n.id])) return undefined;
  const other = list.find((x) => x.id !== n.id && x.templateId === n.templateId && x.glassIndex === n.glassIndex && answers.glass[x.id]?.scope === "template" && isFilled(answers.glass[x.id]));
  return other && { from: other.reference, answer: answers.glass[other.id] };
}

function withSharedFormulas(list: NeedOf<"glassSize">[], answers: MissingAnswers): MissingAnswers {
  const glass = { ...answers.glass };
  for (const n of list) {
    const shared = sharedFormula(list, answers, n);
    if (shared) glass[n.id] = shared.answer;
  }
  return { ...answers, glass };
}

function GlassSizeRow({
  need: n,
  answer,
  shared,
  answers,
  error,
  onChange,
  onVar,
}: {
  need: NeedOf<"glassSize">;
  answer: GlassAnswer;
  shared?: { from: string; answer: GlassAnswer };
  answers: MissingAnswers;
  error: string | null;
  onChange: (g: GlassAnswer) => void;
  onVar: (name: string, v: number | null) => void;
}) {
  const formula = answer.scope === "template";
  const used = shared?.answer ?? answer;
  const vars = varsWithAnswers(n.lineId, n.vars, answers);
  const extraVars = used.scope === "template" ? paneVars(used.panes, n.vars) : [];
  const setPane = (i: number, patch: Partial<PaneAnswer>) => onChange({ ...answer, panes: answer.panes.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 grid gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex-1 min-w-[12rem]">
          <div className="font-medium">
            {n.reference}
            {n.location && ` · ${n.location}`}
          </div>
          <div className="text-xs text-slate-500">
            {[n.series && `סדרה ${n.series}`, n.templateName, `חלון ${n.vars.L}×${n.vars.H} מ״מ`, `${n.units} יח׳`].filter(Boolean).join(" · ")}
          </div>
        </div>
        {n.templateId && !shared && (
          <div className="inline-flex rounded-md border border-slate-300 overflow-hidden text-xs" role="group" aria-label="איפה לשמור">
            {(
              [
                ["job", "מידה לעבודה הזו"],
                ["template", "נוסחה לכל העבודות"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={answer.scope === k}
                className={`px-2.5 py-1.5 ${answer.scope === k ? "bg-sky-600 text-white" : "bg-white hover:bg-slate-50"}`}
                onClick={() => answer.scope !== k && onChange(emptyGlass(n, k))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {shared ? (
        <div className="text-slate-600">
          לפי הנוסחה שהוזנה ב-{shared.from} (אותה תבנית).{" "}
          <FormulaSizes panes={shared.answer.panes} vars={vars} />
        </div>
      ) : (
        <>
          {answer.panes.map((p, i) => (
            <div key={`${answer.scope}-${i}`} className="flex flex-wrap items-center gap-2">
              <span>רוחב</span>
              <PaneInput formula={formula} value={p.w} label={`${n.reference} רוחב זכוכית ${i + 1}`} placeholder={formula ? "L-118" : "מ״מ"} onChange={(w) => setPane(i, { w })} />
              <span>× גובה</span>
              <PaneInput formula={formula} value={p.h} label={`${n.reference} גובה זכוכית ${i + 1}`} placeholder={formula ? "H-118" : "מ״מ"} onChange={(h) => setPane(i, { h })} />
              <span>כמות</span>
              <Num label={`${n.reference} כמות זכוכית ${i + 1}`} className="w-16" value={p.qty} onChange={(qty) => setPane(i, { qty })} />
              <span className="text-xs text-slate-500">{formula ? "לכל חלון" : "סה״כ להזמנה"}</span>
              {formula && <FormulaSizes panes={[p]} vars={vars} />}
              {answer.panes.length > 1 && (
                <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרת זכוכית" onClick={() => onChange({ ...answer, panes: answer.panes.filter((_, k) => k !== i) })}>
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => onChange({ ...answer, panes: [...answer.panes, { w: "", h: "", qty: formula ? 1 : n.units }] })}>
              <Plus className="w-3.5 h-3.5" aria-hidden />
              עוד זכוכית בחלון
            </button>
            <span className="text-xs text-slate-500">{formula ? "L = רוחב החלון, H = גובה, H1 / L1… = מידות משנה" : "מידת הזכוכית המוגמרת, לא מידת החלון"}</span>
          </div>
        </>
      )}
      {extraVars.map((name) => (
        <label key={name} className="flex items-center gap-2">
          <span>
            {n.reference} — מידה <bdi dir="ltr">{name}</bdi>
          </span>
          <Num label={`${n.reference} ${name}`} className="w-24" value={answers.values[varKey(n.lineId, name)] as number | null | undefined} onChange={(v) => onVar(name, v)} /> מ״מ
        </label>
      ))}
      {error && <div className="text-xs text-rose-700">{error}</div>}
    </div>
  );
}

function PaneInput({ formula, value, label, placeholder, onChange }: { formula: boolean; value: string; label: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <input
      className={`${INPUT} ${formula ? "w-32" : "w-24 text-end tabular-nums"}`}
      dir="ltr"
      inputMode={formula ? "text" : "decimal"}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** The size the typed formulas give for this window. */
function FormulaSizes({ panes, vars }: { panes: PaneAnswer[]; vars: NeedOf<"glassSize">["vars"] }) {
  const sizes = panes
    .filter((p) => p.w.trim() && p.h.trim())
    .map((p) => [computeFormula(p.w, vars).value, computeFormula(p.h, vars).value])
    .filter(([w, h]) => w != null && h != null);
  if (!sizes.length) return null;
  return <span className="text-xs text-emerald-700 tabular-nums">= {sizes.map(([w, h]) => `${Math.floor(w!)}×${Math.floor(h!)}`).join(", ")} מ״מ</span>;
}

function TemplatePicker({ catalog, series, value, onChange }: { catalog: EffectiveCatalog; series?: string; value: string; onChange: (v: string) => void }) {
  const bySeries = new Map<string, EffectiveCatalog["templates"]>();
  for (const t of catalog.templates) bySeries.set(t.series, [...(bySeries.get(t.series) ?? []), t]);
  const groups = [...bySeries.entries()].sort(([a], [b]) => (a === series ? -1 : b === series ? 1 : a.localeCompare(b, "he", { numeric: true })));
  return (
    <select className={`${INPUT} w-full sm:w-72`} aria-label="תבנית ייצור" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">בחירת תבנית…</option>
      {groups.map(([s, list]) => (
        <optgroup key={s} label={`סדרה ${s}`}>
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </optgroup>
      ))}
      <option value="none">ללא תבנית (עלות לפי שטח)</option>
    </select>
  );
}

function PaneSelect({ label, empty, value, onChange }: { label: string; empty: string; value: string; onChange: (v: string) => void }) {
  return (
    <select className={INPUT} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {PANE_THICKNESSES.map((t) => (
        <option key={t} value={t}>
          {t} מ״מ
        </option>
      ))}
    </select>
  );
}

function HardwareRulesRow({ need: n, catalog, rows, onChange }: { need: NeedOf<"hardwareRules">; catalog: EffectiveCatalog; rows: RuleAnswer[]; onChange: (r: RuleAnswer[]) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, EffectiveCatalog["accessories"]>();
    for (const a of catalog.accessories) if (!a.hidden) m.set(a.series, [...(m.get(a.series) ?? []), a]);
    return [...m.entries()].sort(([a], [b]) => (a === n.series ? -1 : b === n.series ? 1 : a.localeCompare(b, "he", { numeric: true })));
  }, [catalog.accessories, n.series]);
  const set = (i: number, patch: Partial<RuleAnswer>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 grid gap-2 text-sm">
      <div>
        <div className="font-medium">
          סדרה {n.series} · {OPENING_KIND_LABELS[n.opening]} — איזה פרזול נדרש?
        </div>
        <div className="text-xs text-slate-500">עבור: {n.refs.join(", ")}</div>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <select className={`${INPUT} w-full sm:w-64`} aria-label={`פריט פרזול ${i + 1}`} value={r.accessoryId} onChange={(e) => set(i, { accessoryId: e.target.value })}>
            <option value="">פריט חדש (הקלדה)…</option>
            {groups.map(([s, list]) => (
              <optgroup key={s} label={`סדרה ${seriesLabel(s)}`}>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.makat} · {a.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {!r.accessoryId && (
            <>
              <input className={`${INPUT} w-24`} aria-label={`מק״ט ${i + 1}`} placeholder="מק״ט" value={r.makat} onChange={(e) => set(i, { makat: e.target.value })} />
              <input className={`${INPUT} w-40`} aria-label={`שם הפריט ${i + 1}`} placeholder="שם הפריט" value={r.name} onChange={(e) => set(i, { name: e.target.value })} />
            </>
          )}
          <span>כמות</span>
          <Num label={`כמות פרזול ${i + 1}`} className="w-16" value={r.qty} onChange={(qty) => set(i, { qty })} />
          <select className={INPUT} aria-label={`בסיס כמות ${i + 1}`} value={r.basis} onChange={(e) => set(i, { basis: e.target.value as HardwareBasis })}>
            {(Object.keys(BASIS_LABELS) as HardwareBasis[]).map((b) => (
              <option key={b} value={b}>
                {BASIS_LABELS[b]}
              </option>
            ))}
          </select>
          <span>מחיר</span>
          <Num label={`מחיר פרזול ${i + 1}`} className="w-20" value={r.price} onChange={(price) => set(i, { price })} /> ₪
          {rows.length > 1 && (
            <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="הסרת פריט" onClick={() => onChange(rows.filter((_, k) => k !== i))}>
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-ghost py-1 text-xs" onClick={() => onChange([...rows, emptyRule()])}>
          <Plus className="w-3.5 h-3.5" aria-hidden />
          פריט נוסף
        </button>
      </div>
    </div>
  );
}
