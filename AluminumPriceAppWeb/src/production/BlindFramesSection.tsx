// משקופי עיוור — the second part of the pre-frame order page: the profile sizes of the order (typed once, under the
// side views that show what each one measures), a quick-add form with the four choices and the box / window sizes and
// a live front drawing, and one card per blind frame.
import { useState, useEffect } from "react";
import { ClipboardCopy, FileUp, Plus, Ruler, Trash2 } from "lucide-react";
import type { LineItem } from "../types";
import { blindRowsFromItems, lineHasShutter } from "./boxShutterOrder";
import { PreframeImportDialog } from "./PreframeImportDialog";
import { RfqModal } from "../rfq/ui";
import { ANCHOR_LABELS, effectiveSpec, PROFILE_KEYS, PROFILE_LABELS, profileOverrideText, type ProfileKey, blindFrameMeters, blindSectionScene, isBlindRowComplete, newBlindFrameRow, sillSectionScene, type BlindAnchor, type BlindFrameRow, type BlindFrameSpec } from "./blindFrame";
import type { PreframeOrder } from "./preframeOrder";
import { BlindFrameDrawing, SceneSvg } from "./BlindFrameDrawing";
import { num1 } from "./format";
import { useJobWindows, WindowPicker, WindowSelect, WindowThumb, type JobWindowInfo } from "./JobWindow";
import { linkFrame, suggestFrameWindows } from "./siteMeasure";
import { RowPrice } from "./RowPrice";
import { NumberField, TextField } from "./ui";

type Unit = "cm" | "mm";
const toCm = (v: number, unit: Unit) => (unit === "mm" ? v / 10 : v);
const fromCm = (v: number, unit: Unit) => (unit === "mm" ? Math.round(v * 10) : v);

type Choice = Pick<BlindFrameRow, "connected" | "sill" | "box" | "anchor" | "boxAnchor">;

/** Two-way switch (מחובר / לא מחובר …). */
function Pair<T extends string | boolean>({ value, options, onChange, label }: { value: T | undefined; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="grid gap-1 text-xs text-slate-500" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-100 p-0.5">
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${value === v ? "bg-white text-sky-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The choices (and the box's anchor when there may be a box); a choice left undefined shows neither side pressed (the frames differ). */
function Choices({ value, onChange }: { value: Partial<Choice>; onChange: (patch: Partial<Choice>) => void }) {
  const boxAnchor = value.box !== false;
  return (
    <div className={`grid grid-cols-2 gap-2 ${boxAnchor ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
      <Pair label="חיבור" value={value.connected} options={[[true, "מחובר"], [false, "לא מחובר"]]} onChange={(v) => onChange({ connected: v })} />
      <Pair label="סף תחתון" value={value.sill} options={[[true, "עם סף"], [false, "בלי סף — דלת"]]} onChange={(v) => onChange({ sill: v })} />
      <Pair label="ארגז" value={value.box} options={[[true, "עם ארגז"], [false, "בלי ארגז"]]} onChange={(v) => onChange({ box: v })} />
      <Pair<BlindAnchor> label="עוגן" value={value.anchor} options={[["through", ANCHOR_LABELS.through], ["regular", ANCHOR_LABELS.regular]]} onChange={(v) => onChange({ anchor: v })} />
      {boxAnchor && (
        <Pair<BlindAnchor> label="עוגן ארגז" value={value.boxAnchor} options={[["through", ANCHOR_LABELS.through], ["regular", ANCHOR_LABELS.regular]]} onChange={(v) => onChange({ boxAnchor: v })} />
      )}
    </div>
  );
}

export function BlindFramesSection({
  order,
  set,
  unit,
  adding,
  onAddClose,
  items = [],
}: {
  /** The job's windows: blind frames can be copied from them (window number, size, quantity). */
  items?: LineItem[];
  order: PreframeOrder;
  set: (fn: (o: PreframeOrder) => PreframeOrder) => void;
  unit: Unit;
  /** The add window is open (its button is in the bar at the bottom). */
  adding: boolean;
  onAddClose: () => void;
}) {
  const spec = order.blindSpec;
  const rows = order.blindRows;
  const windows = useJobWindows();
  /** A window that has a pre-frame or a blind frame is taken. */
  const frames = [...rows, ...order.rows];
  const suggested = suggestFrameWindows(rows, items);
  const unlinked = items.length ? rows.filter((r) => !r.lineId).length : 0;
  /** Links frames to windows (frame id → window id); a frame takes the window's name. */
  const link = (to: Map<string, string | undefined>) =>
    set((o) => ({ ...o, blindRows: o.blindRows.map((r) => (to.has(r.id) ? linkFrame(r, items.find((it) => it.id === to.get(r.id))) : r)) }));
  const unitLabel = unit === "mm" ? "מ״מ" : "ס״מ";
  const setSpec = (patch: Partial<BlindFrameSpec>) => set((o) => ({ ...o, blindSpec: { ...o.blindSpec, ...patch } }));
  const patchRow = (id: string, patch: Partial<BlindFrameRow>) => set((o) => ({ ...o, blindRows: o.blindRows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const removeRow = (id: string) => set((o) => ({ ...o, blindRows: o.blindRows.filter((r) => r.id !== id) }));
  const patchAll = (patch: Partial<BlindFrameRow>) => set((o) => ({ ...o, blindRows: o.blindRows.map((r) => ({ ...r, ...patch })) }));
  // what all the frames share (undefined where they differ), for the apply-to-all bar
  const same = <K extends keyof BlindFrameRow>(k: K): BlindFrameRow[K] | undefined => (rows.length && rows.every((r) => r[k] === rows[0][k]) ? rows[0][k] : undefined);
  const common: Partial<Choice> = { connected: same("connected"), sill: same("sill"), box: same("box"), anchor: same("anchor"), boxAnchor: same("boxAnchor") };
  const commonWall = same("wallThicknessCm");
  // a profile size the frames share (their own or the order's), undefined where they differ
  const commonProfile = (k: ProfileKey) => {
    const vals = rows.map((r) => effectiveSpec(r, spec)[k]);
    return vals.every((v) => v === vals[0]) ? vals[0] : undefined;
  };
  /** A profile size for every frame: it becomes the order's size, and no frame keeps its own. */
  const profileForAll = (k: ProfileKey, v: number) =>
    set((o) => ({
      ...o,
      blindSpec: { ...o.blindSpec, [k]: v },
      blindRows: o.blindRows.map((r) => {
        const { [k]: _drop, ...rest } = r.profile ?? {};
        return { ...r, profile: rest };
      }),
    }));
  /** One frame's own profile size; empty (or the order's) = back to the order's. */
  const patchProfile = (r: BlindFrameRow, k: ProfileKey, v: number | null) => {
    const { [k]: _drop, ...rest } = r.profile ?? {};
    patchRow(r.id, { profile: v && v > 0 && v !== spec[k] ? { ...rest, [k]: v } : rest });
  };
  const specEmpty = !spec.frameWidthMm && !spec.uWidthMm && !spec.uGapMm && !spec.sillHeightMm;
  const [specOpen, setSpecOpen] = useState(specEmpty);

  // Quick add: the choices stay for the next one (an order is usually all the same kind)
  const [draft, setDraft] = useState({ w: "", h: "", qty: "1", location: "", bw: "", box: "", wall: "" });
  const [choice, setChoice] = useState<Choice>(() => {
    const last = rows[rows.length - 1];
    return last ? { connected: last.connected, sill: last.sill, box: last.box, anchor: last.anchor, boxAnchor: last.boxAnchor } : { connected: true, sill: true, box: false, anchor: "regular", boxAnchor: "regular" };
  });
  /** The window the new frame is for; its size, place and quantity fill what was not typed. */
  const [target, setTarget] = useState<JobWindowInfo | undefined>();
  const pick = (w: (JobWindowInfo & { left: number }) | undefined) => {
    const old = target;
    setTarget(w);
    const text = (cm: number) => String(fromCm(cm, unit));
    const next = (now: string, was: string | undefined, to: string | undefined) => (now === "" || now === was ? to ?? "" : now);
    setDraft((d) => ({
      ...d,
      w: next(d.w, old && text(old.widthCm), w && text(w.widthCm)),
      h: next(d.h, old && text(old.heightCm), w && text(w.heightCm)),
      location: next(d.location, old?.location, w?.location),
      qty: w ? String(w.left) : "1",
    }));
    const item = w && items.find((it) => it.id === w.id);
    if (item) setChoice((c) => ({ ...c, box: lineHasShutter(item), sill: item.configuration?.category !== "door" }));
  };
  const numOf = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
  const draftRow = newBlindFrameRow({
    ...choice,
    widthCm: toCm(numOf(draft.w), unit),
    heightCm: toCm(numOf(draft.h), unit),
    boxWidthCm: toCm(numOf(draft.bw), unit),
    boxHeightCm: draft.box ? toCm(numOf(draft.box), unit) : 0,
    wallThicknessCm: toCm(numOf(draft.wall), unit),
  });
  const canAdd = draftRow.widthCm > 0 && draftRow.heightCm > 0;
  // how many were added since the window opened
  const [added, setAdded] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  useEffect(() => {
    if (adding) setAdded(0);
    setTarget(undefined);
  }, [adding]);
  const add = () => {
    if (!canAdd) return false;
    const row = { ...draftRow, id: crypto.randomUUID(), qty: Math.max(1, Math.round(Number(draft.qty) || 1)), location: draft.location.trim(), reference: target ? "" : `משקוף ${rows.length + 1}` };
    const linked = target ? linkFrame(row, items.find((it) => it.id === target.id)) : row;
    set((o) => ({ ...o, blindRows: [...o.blindRows, linked] }));
    setTarget(undefined);
    setDraft((d) => ({ ...d, w: "", h: "", qty: "1", location: "" }));
    setAdded((n) => n + 1);
    return true;
  };

  const fmt = (cm: number) => num1.format(fromCm(cm, unit));
  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
  const mmField = (key: keyof BlindFrameSpec, label: string) => (
    <label className="grid gap-0.5 text-xs text-slate-500">
      {label}
      <NumberField value={spec[key] || null} onCommit={(v) => setSpec({ [key]: Math.max(0, v ?? 0) })} placeholder="—" className="text-base sm:text-sm py-1.5" ariaLabel={label} />
    </label>
  );

  return (
    <div className="grid gap-3">
      {/* Sizes of the whole order */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 grid gap-2">
        <button type="button" className="flex items-center gap-2 text-start" onClick={() => setSpecOpen((v) => !v)} aria-expanded={specOpen}>
          <Ruler className="w-4 h-4 text-sky-700 shrink-0" aria-hidden />
          <span className="flex-1 min-w-0">
            <span className="font-semibold text-slate-800">מידות קבועות לכל ההזמנה</span>
            <span className="block text-xs text-slate-500">
              {specEmpty
                ? "מזינים פעם אחת: המרחק בין המשקוף ל-U, מידות ה-U, השפה והסף התחתון (מ״מ) — עם חתכים שמראים מה מודדים."
                : [
                    spec.uGapMm ? `מרחק ${spec.uGapMm}` : "",
                    spec.uWidthMm || spec.uDepthMm ? `U ${spec.uWidthMm || "?"}×${spec.uDepthMm || "?"}` : "",
                    spec.frameWidthMm ? `שפה ${spec.frameWidthMm}` : "",
                    spec.sillDepthMm || spec.sillHeightMm ? `סף ${spec.sillDepthMm || "?"}×${spec.sillHeightMm || "?"}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ") + " מ״מ"}
            </span>
          </span>
          <span className="text-sm text-sky-700 shrink-0">{specOpen ? "סגירה" : "עריכה"}</span>
        </button>
        {specOpen && (
          <div className="grid gap-2">
            <div className="grid lg:grid-cols-[3fr_2fr] gap-3">
              <fieldset className="rounded-lg border border-slate-200 bg-white p-2 grid gap-2 content-start">
                <legend className="px-1 text-sm font-medium text-slate-700">חתך צד — משקוף ו-U</legend>
                <div className="flex justify-center">
                  <SceneSvg scene={blindSectionScene(spec)} width={400} label="חתך צד של המשקוף ותעלת ה-U עם המידות" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {mmField("uGapMm", "מרחק")}
                  {mmField("uWidthMm", "רוחב U")}
                  {mmField("uDepthMm", "עומק U")}
                  {mmField("frameWidthMm", "שפה")}
                </div>
              </fieldset>
              <fieldset className="rounded-lg border border-slate-200 bg-white p-2 grid gap-2 content-start">
                <legend className="px-1 text-sm font-medium text-slate-700">חתך סף תחתון</legend>
                <div className="flex justify-center">
                  <SceneSvg scene={sillSectionScene(spec)} width={210} label="חתך הסף התחתון עם המידות" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {mmField("sillDepthMm", "רוחב")}
                  {mmField("sillHeightMm", "גובה")}
                  <label className="grid gap-0.5 text-xs text-slate-500">
                    גובה ארגז רגיל ({unitLabel})
                    <NumberField value={spec.boxHeightCm ? fromCm(spec.boxHeightCm, unit) : null} onCommit={(v) => setSpec({ boxHeightCm: Math.max(0, toCm(v ?? 0, unit)) })} placeholder="—" className="text-base sm:text-sm py-1.5" ariaLabel="גובה ארגז" />
                  </label>
                </div>
              </fieldset>
            </div>
            <p className="text-xs text-slate-500">כל המידות במ״מ (חוץ מגובה הארגז). כל שדה מסומן בשרטוט שמעליו — המרחק נמדד מהקצה החיצוני של המשקוף עד תעלת ה-U, והמשקוף בגובה ה-U. גובה הארגז הרגיל חל על כל משקוף עם ארגז שלא הוזן לו גובה משלו.</p>
          </div>
        )}
      </div>

      {/* Adding a frame: a window over the page (the button is in the bar at the bottom) */}
      {adding && (
      <RfqModal
        dir="rtl"
        wide
        title="הוספת משקוף עיוור"
        onClose={onAddClose}
        footer={
          <>
            <span className="me-auto self-center text-xs text-slate-500">{added ? `נוספו ${added} — אפשר להמשיך` : "Enter מוסיף ומשאיר את החלון פתוח"}</span>
            <button type="button" className="btn btn-ghost" onClick={onAddClose}>
              סגירה
            </button>
            <button type="button" className="btn btn-secondary" onClick={add} disabled={!canAdd}>
              <Plus className="w-4 h-4" aria-hidden />
              הוסף ועוד אחד
            </button>
            <button type="button" className="btn btn-primary" onClick={() => { if (add()) onAddClose(); }} disabled={!canAdd}>
              <Plus className="w-4 h-4" aria-hidden />
              הוסף וסגור
            </button>
          </>
        }
      >
      <div className="grid gap-3">
        <div className="flex flex-col xl:flex-row gap-3 items-stretch">
          <div className="flex-1 min-w-0 grid gap-2 content-start">
            <WindowPicker unit={unit} value={target?.id} frames={frames} sizeCm={{ width: draftRow.widthCm, height: draftRow.heightCm }} onChange={pick} />
            <Choices value={choice} onChange={(p) => setChoice((c) => ({ ...c, ...p }))} />
            <div className={`grid grid-cols-1 gap-2 ${choice.box ? "sm:grid-cols-2" : ""}`}>
              {choice.box && (
                <fieldset className="rounded-lg border border-emerald-200 bg-white p-2 grid grid-cols-2 gap-2">
                  <legend className="px-1 text-sm font-medium text-emerald-800">ארגז (למעלה)</legend>
                  <label className="grid gap-1 text-sm">
                  <span className="text-slate-600">רוחב ({unitLabel})</span>
                  <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.bw} onChange={(e) => setDraft({ ...draft, bw: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" placeholder="כמו החלון" />
                </label>
                  <label className="grid gap-1 text-sm">
                  <span className="text-slate-600">גובה ({unitLabel})</span>
                  <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.box} onChange={(e) => setDraft({ ...draft, box: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" placeholder={spec.boxHeightCm ? String(fromCm(spec.boxHeightCm, unit)) : "—"} />
                </label>
                </fieldset>
              )}
              <fieldset className="rounded-lg border border-sky-200 bg-white p-2 grid grid-cols-2 gap-2">
                <legend className="px-1 text-sm font-medium text-sky-800">חלון</legend>
                <label className="grid gap-1 text-sm">
                  <span className="text-slate-600">רוחב ({unitLabel})</span>
                  <input autoFocus className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.w} onChange={(e) => setDraft({ ...draft, w: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-slate-600">גובה ({unitLabel})</span>
                  <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.h} onChange={(e) => setDraft({ ...draft, h: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" />
                </label>
              </fieldset>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-[6rem_7rem_1fr] gap-2 items-end">
              <label className="grid gap-1 text-sm">
                <span className="text-slate-600">כמות</span>
                <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="numeric" value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-slate-600">עובי קיר ({unitLabel})</span>
                <input className={`${input} text-end tabular-nums`} dir="ltr" inputMode="decimal" value={draft.wall} onChange={(e) => setDraft({ ...draft, wall: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} autoComplete="off" placeholder="לא חובה" />
              </label>
              <label className="grid gap-1 text-sm col-span-2 sm:col-span-1">
                <span className="text-slate-600">מיקום</span>
                <input className={input} value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="סלון, חדר שינה…" />
              </label>
            </div>
          </div>
          <div className="shrink-0 self-center rounded-lg bg-white border border-slate-200 p-2">
            <BlindFrameDrawing row={draftRow} spec={spec} width={360} format={fmt} />
          </div>
        </div>
      </div>
      </RfqModal>
      )}

      {/* Many frames at once: from an Excel / CSV file or pasted rows */}
      <div className="flex flex-wrap gap-1">
        {blindRowsFromItems(items, rows).length > 0 && (
          <button
            type="button"
            className="btn btn-ghost text-sky-800"
            title="מספר החלון, מיקום, רוחב, גובה וכמות מפריטי העבודה; חלון עם תריס מקבל ארגז"
            onClick={() => set((o) => ({ ...o, blindRows: [...o.blindRows, ...blindRowsFromItems(items, o.blindRows)] }))}
          >
            <ClipboardCopy className="w-4 h-4" aria-hidden />
            העתקה מפריטי העבודה ({blindRowsFromItems(items, rows).length})
          </button>
        )}
        <button type="button" className="btn btn-ghost text-sky-800" onClick={() => setImportOpen(true)} title="Excel / CSV, או טבלה שהודבקה — כולל הנחיה ל-AI שמסדר קובץ לא מסודר">
          <FileUp className="w-4 h-4" aria-hidden />
          ייבוא מקובץ Excel
        </button>
      </div>
      {importOpen && (
        <PreframeImportDialog
          kind="blind"
          existingCount={rows.length}
          blindDefaults={choice}
          onClose={() => setImportOpen(false)}
          onImport={(imported) => {
            set((o) => ({ ...o, blindRows: [...o.blindRows, ...imported] }));
            setImportOpen(false);
          }}
        />
      )}

      {rows.length === 0 ? (
        <div className="text-sm text-slate-500 text-center py-6">עדיין אין משקופי עיוור. בוחרים את האפשרויות, מזינים מידות חלון (ועם ארגז — גם את מידות הארגז) בכפתור ״הוספת משקוף עיוור״ למטה.</div>
      ) : (
        <>
        {unlinked > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="frames-unlinked">
            <span className="min-w-0 flex-1 basis-60">
              <b>{unlinked === 1 ? "משקוף אחד לא משויך לחלון" : `${unlinked} משקופים לא משויכים לחלון`}</b> — אחרי השיוך שם החלון והציור שלו מופיעים כאן, בארגזים ובתריסים. ההצעות הן לפי מידה בלבד: בחלונות באותה מידה צריך לבדוק איזה הוא איזה.
            </span>
            {suggested.size > 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => window.confirm(`לשייך ${suggested.size} משקופים לחלונות לפי המידות? אפשר לשנות כל אחד אחר כך.`) && link(suggested)}>
                אישור כל ההצעות ({suggested.size})
              </button>
            )}
          </div>
        )}
        {rows.length > 1 && (
          <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 grid gap-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold text-violet-900">שינוי לכל המשקופים ({rows.length})</span>
              <span className="text-xs text-violet-700">לחיצה משנה מיד את כולם. כשהמשקופים שונים — אף צד לא מסומן.</span>
            </div>
            <div className="flex flex-col xl:flex-row gap-2 xl:items-end">
              <div className="flex-1 min-w-0">
                <Choices value={common} onChange={(p) => patchAll(p)} />
              </div>
              <label className="grid gap-1 text-xs text-slate-500 xl:w-36">
                עובי קיר לכולם ({unitLabel})
                <NumberField
                  key={commonWall ?? "mixed"}
                  value={commonWall ? fromCm(commonWall, unit) : null}
                  onCommit={(v) => patchAll({ wallThicknessCm: Math.max(0, toCm(v ?? 0, unit)) })}
                  placeholder={commonWall === undefined ? "שונה" : "—"}
                  className="text-base sm:text-sm py-1.5"
                  ariaLabel="עובי קיר לכל המשקופים"
                />
              </label>
            </div>
            <div className="grid gap-1">
              <span className="text-xs font-medium text-violet-900">חתכים לכולם (מ״מ) — משנה את מידות ההזמנה ומבטל מידות משקוף פרטיות</span>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {PROFILE_KEYS.map((k) => {
                  const v = commonProfile(k);
                  return (
                    <label key={k} className="grid gap-0.5 text-xs text-slate-500">
                      {PROFILE_LABELS[k]}
                      <NumberField key={`${k}-${v ?? "mixed"}`} value={v || null} onCommit={(n) => profileForAll(k, Math.max(0, n ?? 0))} placeholder={v === undefined ? "שונה" : "—"} className="text-base sm:text-sm py-1.5" ariaLabel={`${PROFILE_LABELS[k]} לכל המשקופים`} />
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        <ul className="grid gap-2">
          {rows.map((r, i) => (
            <li key={r.id} className={`rounded-xl border bg-white p-3 grid gap-2 ${isBlindRowComplete(r) ? "border-slate-200" : "border-amber-300 bg-amber-50/40"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-sm font-semibold tabular-nums shrink-0">{i + 1}</span>
                <WindowThumb window={windows.find((w) => w.id === r.lineId)} />
                <TextField value={r.reference} onCommit={(v) => patchRow(r.id, { reference: v })} placeholder="שם / מספר פריט" className="w-24 min-w-0 rounded-md border border-transparent hover:border-slate-200 focus:border-slate-300 px-2 py-1 font-semibold" ariaLabel="שם המשקוף" />
                <WindowSelect className="min-w-0 flex-1 sm:max-w-xs" value={r.lineId} frameId={r.id} frames={frames} onChange={(id) => link(new Map([[r.id, id]]))} />
                {!r.lineId && suggested.has(r.id) && (
                  <button type="button" className="btn btn-secondary py-1 text-xs" title="הצעה לפי המידות בלבד" onClick={() => link(new Map([[r.id, suggested.get(r.id)]]))}>
                    אישור: {windows.find((w) => w.id === suggested.get(r.id))?.name}
                  </button>
                )}
                <span className="hidden flex-1 sm:block" />
                <RowPrice meters={blindFrameMeters(r, spec)} pricePerM={order.blindPricePerM} />
                <button type="button" className="p-2 rounded-lg text-rose-600 hover:bg-rose-50" onClick={() => removeRow(r.id)} aria-label={`מחק משקוף ${i + 1}`} title="מחק">
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <div className="flex flex-col xl:flex-row gap-3">
                <div className="flex-1 min-w-0 grid gap-2 content-start">
                  <Choices value={r} onChange={(p) => patchRow(r.id, p)} />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {r.box && (
                      <>
                        <label className="grid gap-0.5 text-xs text-emerald-800">
                      ארגז — רוחב ({unitLabel})
                      <NumberField value={r.boxWidthCm ? fromCm(r.boxWidthCm, unit) : null} placeholder="כמו החלון" onCommit={(v) => patchRow(r.id, { boxWidthCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="רוחב הארגז" />
                    </label>
                        <label className="grid gap-0.5 text-xs text-emerald-800">
                      ארגז — גובה ({unitLabel})
                      <NumberField value={r.boxHeightCm ? fromCm(r.boxHeightCm, unit) : null} placeholder={spec.boxHeightCm ? String(fromCm(spec.boxHeightCm, unit)) : "—"} onCommit={(v) => patchRow(r.id, { boxHeightCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="גובה הארגז" />
                    </label>
                      </>
                    )}
                    <label className="grid gap-0.5 text-xs text-sky-800">
                      חלון — רוחב ({unitLabel})
                      <NumberField value={fromCm(r.widthCm, unit)} allowEmpty={false} onCommit={(v) => patchRow(r.id, { widthCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="רוחב החלון" />
                    </label>
                    <label className="grid gap-0.5 text-xs text-sky-800">
                      חלון — גובה ({unitLabel})
                      <NumberField value={fromCm(r.heightCm, unit)} allowEmpty={false} onCommit={(v) => patchRow(r.id, { heightCm: Math.max(0, toCm(v ?? 0, unit)) })} className="text-base sm:text-sm py-1.5" ariaLabel="גובה החלון" />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-[5rem_6rem_1fr_1.5fr] gap-2">
                    <label className="grid gap-0.5 text-xs text-slate-500">
                      כמות
                      <NumberField value={r.qty} allowEmpty={false} onCommit={(v) => patchRow(r.id, { qty: Math.max(0, Math.round(v ?? 0)) })} className="text-base sm:text-sm py-1.5" ariaLabel="כמות" />
                    </label>
                    <label className="grid gap-0.5 text-xs text-slate-500">
                      עובי קיר ({unitLabel})
                      <NumberField value={r.wallThicknessCm ? fromCm(r.wallThicknessCm, unit) : null} onCommit={(v) => patchRow(r.id, { wallThicknessCm: Math.max(0, toCm(v ?? 0, unit)) })} placeholder="—" className="text-base sm:text-sm py-1.5" ariaLabel="עובי קיר" />
                    </label>
                    <label className="grid gap-0.5 text-xs text-slate-500">
                      מיקום
                      <TextField value={r.location} onCommit={(v) => patchRow(r.id, { location: v })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" ariaLabel="מיקום" />
                    </label>
                    <label className="grid gap-0.5 text-xs text-slate-500 col-span-2 sm:col-span-1">
                      הערה
                      <TextField value={r.note} onCommit={(v) => patchRow(r.id, { note: v })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" ariaLabel="הערה" />
                    </label>
                  </div>
                  <ProfileFields row={r} spec={spec} onChange={(k, v) => patchProfile(r, k, v)} />
                </div>
                <div className="shrink-0 self-center">
                  <BlindFrameDrawing row={r} spec={spec} width={360} format={fmt} />
                </div>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}

      <label className="grid gap-1 text-sm sm:max-w-xs">
        <span className="text-slate-600">מחיר למטר רץ משקוף (לפני מע״מ, פנימי)</span>
        <NumberField value={order.blindPricePerM || null} onCommit={(v) => set((o) => ({ ...o, blindPricePerM: Math.max(0, v ?? 0) }))} placeholder="לא חובה" className={`${input} text-end`} />
      </label>
    </div>
  );
}

/** One frame's own profile sizes (the two side views), over the order's; folded while it has none. */
function ProfileFields({ row, spec, onChange }: { row: BlindFrameRow; spec: BlindFrameSpec; onChange: (k: ProfileKey, v: number | null) => void }) {
  const own = profileOverrideText(row, spec);
  const [open, setOpen] = useState(own !== "");
  const keys = PROFILE_KEYS.filter((k) => row.sill || (k !== "sillDepthMm" && k !== "sillHeightMm"));
  return (
    <div className={`rounded-lg border px-2 py-1.5 ${own ? "border-violet-300 bg-violet-50/60" : "border-slate-200 bg-slate-50"}`}>
      <button type="button" className="flex w-full items-center gap-2 text-start text-xs" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="font-medium text-slate-700">חתכים למשקוף זה (מ״מ)</span>
        <span className={`flex-1 min-w-0 truncate ${own ? "text-violet-700 font-semibold" : "text-slate-500"}`}>{own || "כמו ההזמנה"}</span>
        <span className="text-sky-700">{open ? "סגירה" : "שינוי"}</span>
      </button>
      {open && (
        <div className="mt-1.5 grid grid-cols-3 sm:grid-cols-6 gap-2">
          {keys.map((k) => {
            const mine = row.profile?.[k];
            return (
              <label key={k} className={`grid gap-0.5 text-xs ${mine ? "text-violet-800 font-semibold" : "text-slate-500"}`}>
                {PROFILE_LABELS[k]}
                <NumberField value={mine || null} onCommit={(v) => onChange(k, v)} placeholder={spec[k] ? String(spec[k]) : "—"} className="text-base sm:text-sm py-1.5" ariaLabel={`${PROFILE_LABELS[k]} למשקוף זה`} />
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
