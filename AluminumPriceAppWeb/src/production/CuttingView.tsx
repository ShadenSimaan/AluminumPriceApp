// חיתוך פרופילים — one job's cutting plan: per series → per makat, a card with the profile's drawing and numbers,
// the bars drawn to scale (trim, pieces with length and item number, kerf, offcut) and the lengths to cut with their
// direction (L = width, H = height), position and cutting shape from the Klil catalog; then the same pieces per window.
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import type { ProjectCosting } from "./compute";
import type { CostingSettings, ProjectRecord } from "./types";
import { makatImageUrl } from "./profileImages";
import { OrderActionBar } from "./OrderActionBar";
import { JobWindow, JobWindowList } from "./JobWindow";
import { JobBottomBar } from "./JobBottomBar";
import { AddCutDialog } from "./JobAddDialogs";
import { ils, num1 } from "./format";
import { NumberField, Section, VerifyBadge } from "./ui";
import type { CutInfo } from "./cutShapes";
import { kerfAlongBar } from "./cutting";

type Group = ProjectCosting["groups"][number];
type Bar = Group["plan"]["bars"][number];

/** Identical bars (same lengths for the same items) drawn once with their count. */
function patterns(g: Group): { bar: Bar; count: number; first: number }[] {
  const map = new Map<string, { bar: Bar; count: number; first: number }>();
  g.plan.bars.forEach((bar, i) => {
    const key = bar.cuts.map((c) => `${c.lengthMm.toFixed(1)}:${c.ref ?? ""}`).join("|");
    const hit = map.get(key);
    if (hit) hit.count += 1;
    else map.set(key, { bar, count: 1, first: i + 1 });
  });
  return [...map.values()];
}

export function CuttingView({
  costing,
  project,
  settings,
  updateProject,
  onExport,
  onExportCsv,
  onPrintPdf,
  onOpenSettings,
}: {
  costing: ProjectCosting;
  project: ProjectRecord;
  settings: CostingSettings;
  updateProject: (fn: (p: ProjectRecord) => ProjectRecord) => void;
  onExport: () => void;
  onExportCsv: () => void;
  onPrintPdf: () => void;
  /** The page's settings (prices, suppliers), when the page has no title bar of its own. */
  onOpenSettings?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const extra = project.extraCuts ?? [];
  const c = settings.cutting;
  const groups = useMemo(
    () => [...costing.groups].sort((a, b) => a.series.localeCompare(b.series, undefined, { numeric: true }) || a.makat.localeCompare(b.makat, undefined, { numeric: true })),
    [costing.groups]
  );
  const bars = groups.reduce((s, g) => s + g.plan.bars.length, 0);
  const cuts = groups.reduce((s, g) => s + g.pieces.reduce((n, p) => n + p.count, 0), 0);
  const kg = groups.reduce((s, g) => s + g.purchasedKg, 0);
  const purchased = groups.reduce((s, g) => s + g.plan.purchasedMm, 0);
  const net = groups.reduce((s, g) => s + g.plan.netMm, 0);
  const cost = groups.reduce((s, g) => s + g.cost, 0);
  const reusable = groups.reduce((s, g) => s + g.plan.reusableMm, 0);
  const [open, setOpen] = useState<Set<string>>(() => new Set(groups.slice(0, 1).map((g) => g.key)));
  const toggle = (key: string) => setOpen((s) => (s.has(key) ? new Set([...s].filter((k) => k !== key)) : new Set([...s, key])));
  const series = [...new Set(groups.map((g) => g.series))];
  const unverified = groups.reduce((n, g) => n + g.pieces.filter((p) => p.cut?.status === "unverified").reduce((m, p) => m + p.count, 0), 0);

  return (
    <div className="flex flex-col gap-3 min-w-0">
    <OrderActionBar
      title="מידות חיתוך"
      settings={onOpenSettings && { onClick: onOpenSettings, title: "הגדרות חיתוך" }}
      excel={{ onClick: onExportCsv, disabled: !groups.length }}
      print={{ onClick: onPrintPdf, disabled: !groups.length }}
      pdf={{ label: "PDF לסדנה", shortLabel: "PDF", onClick: onExport, disabled: !groups.length }}
    />
    <Section
      title="תכנית החיתוך"
      subtitle={`מוטות ${c.stockLengthMm} מ״מ · מסור ${c.kerfMm} מ״מ · חיתוך קצוות ${c.trimMm} מ״מ מכל צד · שארית לשימוש מ-${c.minReusableMm} מ״מ`}
      actions={
        groups.length > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(open.size ? new Set() : new Set(groups.map((g) => g.key)))}>
            {open.size ? "סגירת הכל" : "פתיחת הכל"}
          </button>
        )
      }
    >
      {groups.length === 0 ? (
        <div className="text-sm text-slate-500">אין חלקי פרופיל לחיתוך. בחרו תבניות ייצור לפריטים (ייצור ועלויות ← פריטים ותבניות) וודאו שלפריטים יש מידות, או הוסיפו חלק בכפתור ״הוספת חלק״ למטה.</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <Legend className="bg-slate-300" text={`חיתוך קצה (${c.trimMm} מ״מ)`} />
            <Legend className="bg-sky-200 border border-sky-600" text="חלק לחיתוך — אורך ושם החלון" />
            <Legend className="bg-slate-700" text={`מסור (${c.kerfMm} מ״מ)`} />
            <Legend className="bg-emerald-100 border border-emerald-600" text={`שארית לשימוש (מ-${c.minReusableMm} מ״מ)`} />
            <Legend className="bg-amber-50 border border-amber-500" text="פחת" />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              <b dir="ltr">L</b> = רוחב (אופקי) · <b dir="ltr">H</b> = גובה (אנכי)
            </span>
            <span>כל חלק במוט מצויר בצורת החיתוך שלו (ישר / 45°) כפי שבטבלאות קטלוג קליל · מסגרת מקווקוות = צורה לאימות · חיתוך 45° מוריד מהמוט מסור ×1.41</span>
            {unverified > 0 && <VerifyBadge>{unverified} חיתוכים ללא צורה מאומתת — לאימות</VerifyBadge>}
          </div>
          {series.map((s) => (
            <div key={s} className="grid gap-2">
              <h4 className="font-semibold text-sky-800 border-b border-sky-200 pb-1">סדרה {s}</h4>
              {groups
                .filter((g) => g.series === s)
                .map((g) => (
                  <MakatCard key={g.key} g={g} open={open.has(g.key)} onToggle={() => toggle(g.key)} kerf={c.kerfMm} trim={c.trimMm} minReusable={c.minReusableMm} />
                ))}
            </div>
          ))}
          <ItemKey costing={costing} />
        </>
      )}
      {extra.length > 0 && (
        <div className="grid gap-1.5" data-testid="extra-cuts">
          <h4 className="border-b border-sky-200 pb-1 font-semibold text-sky-800">חלקים שנוספו ידנית</h4>
          {extra.map((x) => {
            const set = (patch: Partial<typeof x>) => updateProject((p) => ({ ...p, extraCuts: p.extraCuts?.map((y) => (y.id === x.id ? { ...y, ...patch } : y)) }));
            return (
              <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
                <span className="min-w-[10rem] flex-1">
                  <bdi className="font-bold tabular-nums">{x.makat}</bdi> {x.name}
                  {x.note && <span className="text-slate-500"> · {x.note}</span>}
                </span>
                <label className="flex items-center gap-1 text-xs text-slate-500">
                  אורך (מ״מ)
                  <NumberField className="w-20" value={x.lengthMm} allowEmpty={false} onCommit={(v) => set({ lengthMm: Math.max(0, v ?? 0) })} />
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-500">
                  כמות
                  <NumberField className="w-14" value={x.count} allowEmpty={false} onCommit={(v) => set({ count: Math.max(1, Math.round(v ?? 1)) })} />
                </label>
                <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label="מחיקת החלק" title="מחיקת החלק" onClick={() => updateProject((p) => ({ ...p, extraCuts: p.extraCuts?.filter((y) => y.id !== x.id) }))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Section>
    <JobBottomBar
      add={{ label: "הוספת חלק", title: "הוספת חלק לתכנית החיתוך", onClick: () => setAdding(true) }}
      facts={[
        { label: "מק״טים", value: String(groups.length) },
        { label: "מוטות", value: String(bars) },
        { label: "חיתוכים", value: String(cuts) },
        { label: "ק״ג", value: num1.format(kg) },
        { label: "ניצולת", value: purchased ? `${num1.format((net / purchased) * 100)}%` : "—" },
        ...(reusable ? [{ label: "שאריות", value: `${num1.format(reusable / 1000)} מ׳` }] : []),
      ]}
      total={{ label: "עלות אלומיניום", value: ils.format(cost), note: groups.some((g) => g.kgPriceEstimated) ? "כולל מחיר משוער לק״ג" : undefined }}
    />
    {adding && (
      <AddCutDialog
        settings={settings}
        jobSeries={series}
        onAdd={(row) => updateProject((p) => ({ ...p, extraCuts: [...(p.extraCuts ?? []), row] }))}
        onClose={() => setAdding(false)}
      />
    )}
    </div>
  );
}

/** The windows of a makat with the lengths each one takes ("2×1463"). */
function windowPieces(g: Group) {
  const m = new Map<string, { lineId?: string; reference: string; parts: string[] }>();
  for (const p of g.pieces) {
    if (!p.ref) continue;
    const key = p.lineId || p.ref;
    const e = m.get(key) ?? { lineId: p.lineId || undefined, reference: p.ref, parts: [] };
    e.parts.push(`${p.count}×${Math.round(p.lengthMm)}`);
    m.set(key, e);
  }
  return [...m.values()].map((e) => ({ lineId: e.lineId, reference: e.reference, note: e.parts.join(", ") }));
}

function Legend({ className, text }: { className: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block w-4 h-3 rounded-sm ${className}`} aria-hidden />
      {text}
    </span>
  );
}

function MakatCard({
  g,
  open,
  onToggle,
  kerf,
  trim,
  minReusable,
}: {
  g: Group;
  open: boolean;
  onToggle: () => void;
  kerf: number;
  trim: number;
  minReusable: number;
}) {
  const img = makatImageUrl(g.makat);
  const pieces = g.pieces.reduce((n, p) => n + p.count, 0);
  const util = g.plan.purchasedMm ? (g.plan.netMm / g.plan.purchasedMm) * 100 : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <button type="button" className="w-full flex items-center gap-3 px-3 py-2 text-start bg-slate-50/70 hover:bg-sky-50/60" onClick={onToggle} aria-expanded={open}>
        <span className="w-16 h-16 shrink-0 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden">
          {img ? <img src={img} alt={`שרטוט ${g.makat}`} className="max-w-full max-h-full object-contain" loading="lazy" /> : <span className="text-[10px] text-slate-400">אין שרטוט</span>}
        </span>
        <span className="min-w-0 flex-1 grid gap-0.5">
          <span className="font-semibold">
            <span className="tabular-nums">{g.makat}</span> — {g.name}
          </span>
          <span className="text-xs text-slate-600 tabular-nums">
            {g.plan.bars.length} מוטות × {g.plan.stockMm} מ״מ · {pieces} חיתוכים · {num1.format(g.purchasedKg)} ק״ג{g.supplier ? ` · ${g.supplier}` : ""}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 tabular-nums">ניצולת {num1.format(util)}%</span>
            <span className={`tabular-nums ${g.plan.wasteRatio > 0.15 ? "text-amber-700 font-medium" : "text-slate-500"}`}>פחת {num1.format(g.plan.wasteRatio * 100)}%</span>
            {g.plan.reusableMm > 0 && <span className="text-emerald-700 tabular-nums">שאריות {num1.format(g.plan.reusableMm / 1000)} מ׳</span>}
            {g.kgPrice == null && <VerifyBadge>אין מחיר לק״ג</VerifyBadge>}
            {g.plan.oversize.length > 0 && <VerifyBadge>{g.plan.oversize.length} חלקים ארוכים מהמוט</VerifyBadge>}
          </span>
        </span>
        <span className="text-center shrink-0 px-2">
          <span className="block text-2xl font-bold text-sky-700 tabular-nums leading-none">{g.plan.bars.length}</span>
          <span className="block text-[11px] text-slate-500">מוטות</span>
          {g.kgPrice != null && <span className="block text-sm font-semibold tabular-nums text-emerald-800" dir="ltr">{ils.format(g.cost)}</span>}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-slate-100 px-3 py-3 grid gap-3">
          <JobWindowList refs={windowPieces(g)} />
          <div className="grid gap-2.5">
            {patterns(g).map((pat, i) => (
              <BarRow key={i} {...pat} kerf={kerf} trim={trim} minReusable={minReusable} />
            ))}
          </div>
          {g.plan.oversize.length > 0 && (
            <div className="text-xs text-rose-700">ארוכים מהמוט (לא בתכנית): {g.plan.oversize.map((p) => `${num1.format(p.lengthMm)} (${p.label})`).join(", ")}</div>
          )}
        </div>
      )}
    </div>
  );
}

const pieceTitle = (len: number, label: string, cut: CutInfo | undefined, kerf: number) =>
  [
    `${len} מ״מ — ${label}`,
    cut?.axis ? `${cut.axis} = ${cut.axis === "L" ? "רוחב (אופקי)" : "גובה (אנכי)"}` : "",
    cut ? (cut.shape ? `קצוות: ${cut.shape.left.deg}° / ${cut.shape.right.deg}°` : "צורת חיתוך לאימות") : "",
    cut ? `${cut.component} · ${cut.side}` : "",
    cut?.source ?? "",
    `מסור לאורך המוט ${num1.format(kerf)} מ״מ`,
  ]
    .filter(Boolean)
    .join("\n");

/** Horizontal run of a slanted end at the piece's height (30 px), so 45° is drawn as 45°; at most 45% of the piece. */
const endRun = (deg: number) => `min(${(30 / Math.tan((deg * Math.PI) / 180)).toFixed(1)}px, 45%)`;

/**
 * One piece inside a drawn bar, in its cutting shape (as in the Klil catalog): straight ends are vertical, slanted
 * ends are drawn with their slant, a piece without a verified shape gets a dashed outline.
 */
function PieceInBar({ cut, alt, title, children }: { cut: CutInfo | undefined; alt: boolean; title: string; children: ReactNode }) {
  const fill = alt ? "bg-sky-100" : "bg-sky-200";
  const shape = cut?.shape;
  if (!shape)
    return (
      <div
        className={`flex-1 min-w-0 border border-dashed ${cut ? "border-amber-600" : "border-sky-600"} ${fill} text-[11px] leading-[30px] text-center overflow-hidden whitespace-nowrap tabular-nums font-semibold`}
        title={title}
        dir="ltr"
      >
        {children}
      </div>
    );
  const { left, right } = shape;
  const l = left.deg < 90 ? endRun(left.deg) : "0px";
  const r = right.deg < 90 ? endRun(right.deg) : "0px";
  const tl = left.long === "bottom" ? l : "0px";
  const bl = left.long === "top" ? l : "0px";
  const tr = right.long === "bottom" ? `calc(100% - ${r})` : "100%";
  const br = right.long === "top" ? `calc(100% - ${r})` : "100%";
  const slant = (side: "left" | "right", run: string, down: boolean) => (
    <svg className="absolute top-0 h-full pointer-events-none" style={{ [side]: 0, width: run }} viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden>
      <line x1="0" y1={down ? 0 : 10} x2="10" y2={down ? 10 : 0} stroke="#0369a1" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
    </svg>
  );
  return (
    <div className="relative flex-1 min-w-0 text-[11px] leading-8 text-center overflow-hidden whitespace-nowrap tabular-nums font-semibold" title={title}>
      <div className={`absolute inset-0 ${fill}`} style={{ clipPath: `polygon(${tl} 0, ${tr} 0, ${br} 100%, ${bl} 100%)` }} />
      <div className="absolute inset-x-0 top-0 border-t border-sky-600 pointer-events-none" style={{ left: tl, right: `calc(100% - ${tr})` }} />
      <div className="absolute inset-x-0 bottom-0 border-b border-sky-600 pointer-events-none" style={{ left: bl, right: `calc(100% - ${br})` }} />
      {left.deg < 90 ? slant("left", l, left.long === "top") : <div className="absolute inset-y-0 left-0 border-l border-sky-600" />}
      {right.deg < 90 ? slant("right", r, right.long === "bottom") : <div className="absolute inset-y-0 right-0 border-r border-sky-600" />}
      <span className="relative" dir="ltr">{children}</span>
    </div>
  );
}

function BarRow({ bar, count, first, kerf, trim, minReusable }: { bar: Bar; count: number; first: number; kerf: number; trim: number; minReusable: number }) {
  const pct = (mm: number) => `${(mm / bar.stockMm) * 100}%`;
  const off = bar.offcutMm;
  const reusable = minReusable > 0 && off >= minReusable;
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-center">
        <span className="block text-base font-bold text-sky-700 tabular-nums">×{count}</span>
        <span className="block text-[10px] text-slate-400 tabular-nums">{count > 1 ? `מוט ${first}–${first + count - 1}` : `מוט ${first}`}</span>
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex h-8 rounded border border-slate-300 bg-slate-50 overflow-hidden">
          <div className="bg-slate-300 shrink-0" style={{ width: pct(trim) }} title={`חיתוך קצה ${trim} מ״מ`} />
          {bar.cuts.map((c, i) => {
            const k = kerfAlongBar(c, kerf);
            return (
              <div key={i} className="flex shrink-0" style={{ width: pct(c.lengthMm + k) }}>
                <PieceInBar cut={c.cut} alt={i % 2 === 1} title={pieceTitle(c.lengthMm, c.label, c.cut, k)}>
                  {Math.round(c.lengthMm)}
                  {c.cut?.axis && <span className={`ms-1 font-bold ${c.cut.axis === "H" ? "text-slate-900" : "text-sky-900"}`}>{c.cut.axis}</span>}
                </PieceInBar>
                <div className="shrink-0 bg-slate-700" style={{ width: `${(k / (c.lengthMm + k)) * 100}%` }} />
              </div>
            );
          })}
          <div
            className={`flex-1 text-[11px] leading-8 text-center whitespace-nowrap overflow-hidden ${off >= 1 ? (reusable ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-800") : ""}`}
            title={`שארית ${Math.round(off)} מ״מ`}
          >
            {off >= 1 ? Math.round(off) : ""}
          </div>
        </div>
        <div className="flex h-4 text-[10px] text-slate-500" aria-hidden>
          <div className="shrink-0" style={{ width: pct(trim) }} />
          {bar.cuts.map((c, i) => (
            <div key={i} className="shrink-0 text-center overflow-hidden whitespace-nowrap tabular-nums" style={{ width: pct(c.lengthMm + kerfAlongBar(c, kerf)) }}>
              <bdi title={c.ref}>{c.ref ?? ""}</bdi>
            </div>
          ))}
        </div>
      </div>
      <span className="w-24 shrink-0 text-[11px] leading-tight text-slate-500 tabular-nums">
        נוצל {Math.round(bar.stockMm - off)}
        <br />
        שארית {Math.round(off)}
        <br />
        <span className={off / bar.stockMm > 0.15 ? "text-amber-700" : ""}>פחת {num1.format((off / bar.stockMm) * 100)}%</span>
      </span>
    </div>
  );
}

function ItemKey({ costing }: { costing: ProjectCosting }) {
  const lines = costing.lines.filter((l) => l.pieces.length);
  if (!lines.length) return null;
  return (
    <details className="rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer px-3 py-2 font-semibold text-sm">מפתח פריטים ({lines.length})</summary>
      <div className="job-list px-3 pb-2">
        <table className="job-table">
          <thead>
            <tr>
              <th>פריט</th>
              <th>מיקום</th>
              <th>תבנית</th>
              <th>מידות (מ״מ)</th>
              <th>כמות</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.lineId}>
                <td className="wide"><JobWindow lineId={l.lineId} reference={l.reference} location="" /></td>
                <td data-label="מיקום">{l.location || "—"}</td>
                <td data-label="תבנית">{l.template?.name ?? "—"}</td>
                <td data-label="מידות (מ״מ)" className="tabular-nums">
                  <bdi dir="ltr">{l.widthMm} × {l.heightMm}</bdi>
                </td>
                <td data-label="כמות" className="tabular-nums">{l.units}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
