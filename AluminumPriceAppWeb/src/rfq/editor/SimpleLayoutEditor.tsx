// The divisions of one window in the quote calculator, in three plain steps:
// 1. pick a division (one tap, with a small picture), 2. type the size of each part (the rest is shared equally),
// 3. choose how each part opens. Splitting or merging one part is still done by tapping it in the drawing.
import type { ReactNode } from "react";
import type { RfqItem, SplitDirection } from "../types";
import { OPENING_TYPE_DEFS, makePanelFor, setPanelCount } from "../presets";
import {
  equalizeSplit,
  gridLayout,
  isAdvancedLayout,
  isSplit,
  layoutGeometry,
  panelLeaves,
  setChildSize,
  topLightLayout,
  walk,
  type SplitNode,
} from "../layout";
import { panelTitles } from "../i18n";
import { cmToUnit, unitToCm } from "../units";
import { NumberInput } from "./common";
import { PanelSettings } from "./LayoutEditor";

type Change = (fn: (it: RfqItem) => RfqItem) => void;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Small picture of a division: columns per row, top row first. */
function DivisionIcon({ rows }: { rows: { cols: number; h: number }[] }) {
  const W = 40;
  const H = 30;
  let y = 1;
  const parts: ReactNode[] = [];
  rows.forEach((r, ri) => {
    const h = (H - 2) * r.h;
    for (let c = 1; c < r.cols; c++) {
      const x = 1 + ((W - 2) * c) / r.cols;
      parts.push(<line key={`c${ri}-${c}`} x1={x} y1={y} x2={x} y2={y + h} stroke="currentColor" strokeWidth={1.4} />);
    }
    if (ri > 0) parts.push(<line key={`r${ri}`} x1={1} y1={y} x2={W - 1} y2={y} stroke="currentColor" strokeWidth={1.4} />);
    y += h;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-10 h-8" aria-hidden>
      <rect x={1} y={1} width={W - 2} height={H - 2} rx={1.5} fill="#e0f2fe" stroke="currentColor" strokeWidth={1.6} />
      {parts}
    </svg>
  );
}

type Preset = { key: string; label: string; rows: { cols: number; h: number }[]; apply: (it: RfqItem) => RfqItem };

function presetsFor(item: RfqItem): Preset[] {
  const def = OPENING_TYPE_DEFS[item.openingType];
  const maker = (total: number) => {
    let made = 0;
    return (i: number) => makePanelFor(def, i, total, made++);
  };
  const min = Math.max(1, def.minPanels);
  const cols = [1, 2, 3, 4]
    .filter((n) => n >= min)
    .map<Preset>((n) => ({
      key: `cols${n}`,
      label: n === 1 ? "חלק אחד" : `${n} חלקים`,
      rows: [{ cols: n, h: 1 }],
      apply: (it) => setPanelCount(it, n),
    }));
  const extra: Preset[] = [
    {
      key: "top2",
      label: "עליון + 2 חלקים",
      rows: [
        { cols: 1, h: 0.3 },
        { cols: 2, h: 0.7 },
      ],
      apply: (it) => ({ ...it, layout: topLightLayout(panelLeaves(it.layout), 2, null, (i) => makePanelFor(def, i, 2, i)) }),
    },
    {
      key: "top1",
      label: "עליון + חלק אחד",
      rows: [
        { cols: 1, h: 0.3 },
        { cols: 1, h: 0.7 },
      ],
      apply: (it) => ({ ...it, layout: topLightLayout(panelLeaves(it.layout), 1, null, (i) => makePanelFor(def, i, 1, i)) }),
    },
    {
      key: "grid22",
      label: "רשת 2 × 2",
      rows: [
        { cols: 2, h: 0.5 },
        { cols: 2, h: 0.5 },
      ],
      apply: (it) => ({ ...it, layout: gridLayout(panelLeaves(it.layout), 2, 2, maker(4)) }),
    },
  ];
  return def.allowFixedPanels || def.minPanels <= 1 ? [...cols, ...extra.filter((p) => p.key !== "top1" || def.minPanels <= 1)] : cols;
}

/** Which preset the current layout is, if any (so its button shows as chosen). */
function currentPreset(item: RfqItem): string | undefined {
  const root = item.layout;
  if (!isSplit(root)) return "cols1";
  if (root.kind === "frameSplit" && root.direction === "columns" && root.children.every((c) => c.node.kind === "panel")) return `cols${root.children.length}`;
  if (root.kind === "frameSplit" && root.direction === "rows" && root.children.length === 2) {
    const lower = root.children[1].node;
    if (root.children[0].node.kind === "panel") {
      if (lower.kind === "panel") return "top1";
      if (lower.kind === "frameSplit" && lower.direction === "columns" && lower.children.length === 2 && lower.children.every((c) => c.node.kind === "panel")) {
        return "top2";
      }
    }
    if (root.children.every((c) => c.node.kind === "frameSplit" && (c.node as SplitNode).direction === "columns" && (c.node as SplitNode).children.length === 2)) return "grid22";
  }
  return undefined;
}

function dirLabel(direction: SplitDirection, level: "frame" | "glass") {
  const what = level === "glass" ? "קטעי הזכוכית" : "החלקים";
  return direction === "columns" ? `רוחב ${what} (משמאל לימין, במבט מבחוץ)` : `גובה ${what} (מלמעלה למטה)`;
}

/** One row of sizes for one division: typed sizes are kept, the rest of the width/height is shared equally. */
function SplitSizes({ item, split, change }: { item: RfqItem; split: SplitNode; change: Change }) {
  const w = item.widthCm && isFinite(item.widthCm) ? item.widthCm : null;
  const h = item.heightCm && isFinite(item.heightCm) ? item.heightCm : null;
  const geo = layoutGeometry(item.layout, w ?? 100, h ?? 100);
  const g = geo.splits.find((s) => s.node.id === split.id);
  if (!g) return null;
  const known = w != null && h != null;
  const total = split.direction === "columns" ? g.rect.w : g.rect.h;
  const typed = split.children.reduce((s, c) => s + (c.sizeCm ?? 0), 0);
  const free = split.children.filter((c) => c.sizeCm == null).length;
  const u = item.unit === "mm" ? "מ״מ" : "ס״מ";
  const show = (cm: number) => round1(cmToUnit(cm, item.unit));
  const over = known && typed > total + 0.05;
  const mismatch = known && !free && Math.abs(typed - total) > 0.05;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2.5 grid gap-2">
      <div className="text-sm font-medium text-slate-800">{dirLabel(split.direction, split.kind === "glassSplit" ? "glass" : "frame")}</div>
      <div className="flex flex-wrap items-end gap-2" dir={split.direction === "columns" ? "ltr" : "rtl"}>
        {split.children.map((c, i) => (
          <label key={c.node.id} className="grid gap-0.5 w-24 text-xs text-slate-600">
            <span className="text-center">{split.direction === "columns" ? `חלק ${i + 1}` : `שורה ${i + 1}`}</span>
            <NumberInput
              value={c.sizeCm != null ? show(c.sizeCm) : null}
              placeholder={known ? `${show(g.sizes[i])}` : "אוטו׳"}
              onChange={(v) => change((it) => ({ ...it, layout: setChildSize(it.layout, split.id, i, v == null ? null : unitToCm(v, it.unit)) }))}
              ariaLabel={`${dirLabel(split.direction, "frame")} ${i + 1}`}
            />
          </label>
        ))}
        <button
          type="button"
          className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-sm hover:bg-slate-50"
          onClick={() => change((it) => ({ ...it, layout: equalizeSplit(it.layout, split.id) }))}
        >
          שווים
        </button>
      </div>
      {known && (
        <div className={`text-xs ${over || mismatch ? "text-rose-700 font-medium" : "text-slate-500"}`}>
          {over
            ? `המידות שהוקלדו (${show(typed)}) גדולות מ-${show(total)} ${u}`
            : mismatch
            ? `סכום המידות ${show(typed)} ולא ${show(total)} ${u} — השאירו חלק אחד ריק והוא יחושב לבד`
            : typed
            ? `הוקלד ${show(typed)} מתוך ${show(total)} ${u} · ${free === 1 ? "החלק הריק מקבל" : `${free} החלקים הריקים מתחלקים ב`} ${show(total - typed)} ${u}`
            : `${show(total)} ${u} מתחלקים שווה. מקלידים מידה רק לחלק שצריך מידה מיוחדת.`}
        </div>
      )}
    </div>
  );
}

export default function SimpleLayoutEditor({
  item,
  selectedId,
  onSelect,
  change,
  confirm,
}: {
  item: RfqItem;
  selectedId: string | undefined;
  onSelect: (id: string | undefined) => void;
  change: Change;
  confirm: (message: string) => Promise<boolean>;
}) {
  const presets = presetsFor(item);
  const chosen = currentPreset(item);
  const advanced = isAdvancedLayout(item.layout);
  const leaves = panelLeaves(item.layout);
  const titles = panelTitles("he", item);
  const splits: SplitNode[] = [];
  walk(item.layout, (n) => {
    if (isSplit(n)) splits.push(n);
  });

  const apply = async (p: Preset) => {
    if (p.key === chosen) return;
    if (advanced && !(await confirm("להחליף את החלוקה? ההגדרות של החלקים נשמרות לפי הסדר; חלוקות פנימיות יוסרו."))) return;
    change(p.apply);
  };

  const step = (n: number, title: string, hint?: string) => (
    <div className="flex items-baseline gap-2">
      <span className="w-5 h-5 shrink-0 rounded-full bg-sky-600 text-white text-xs font-bold grid place-items-center">{n}</span>
      <span className="font-semibold text-slate-800">{title}</span>
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </div>
  );

  return (
    <div className="grid gap-4" data-testid="simple-layout">
      <div className="grid gap-2">
        {step(1, "חלוקה", "בוחרים — ואם צריך, לוחצים על חלק בשרטוט כדי לפצל או לאחד אותו")}
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={chosen === p.key}
              onClick={() => apply(p)}
              className={`rounded-xl border-2 px-1 py-2 grid justify-items-center gap-1 text-xs ${
                chosen === p.key ? "border-sky-500 bg-sky-50 text-sky-800 font-semibold" : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
              }`}
            >
              <span className="text-sky-700">
                <DivisionIcon rows={p.rows} />
              </span>
              {p.label}
            </button>
          ))}
        </div>
        {!chosen && <div className="text-xs text-slate-500">חלוקה מותאמת (שונתה בשרטוט).</div>}
      </div>

      {splits.length > 0 && (
        <div className="grid gap-2">
          {step(2, "מידות החלקים", "מספר אפור = מחושב אוטומטית")}
          {splits.map((s) => (
            <SplitSizes key={s.id} item={item} split={s} change={change} />
          ))}
        </div>
      )}

      <div className="grid gap-2">
        {step(splits.length ? 3 : 2, "פתיחה של כל חלק", "במבט מבחוץ")}
        <div dir="ltr" className="grid gap-2 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {leaves.map((p) => (
            <div
              key={p.id}
              dir="rtl"
              className={`rounded-lg border p-2 grid gap-2 content-start ${p.id === selectedId ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"}`}
            >
              <button type="button" className="text-sm font-semibold text-start hover:underline" onClick={() => onSelect(p.id)}>
                {titles.get(p.id)}
              </button>
              <PanelSettings item={item} lang="he" panel={p} change={change} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
