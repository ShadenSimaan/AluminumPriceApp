// Cutting shape diagram (צורת חיתוך) — the piece as drawn in the Klil catalog table: a bar whose ends are straight
// (90°) or slanted (45°…), with the angle written over each end. Black on light grey so it prints in black & white.
// Pieces without a verified shape are drawn as a dashed bar with "?".
import { openExternal } from "../market/format";
import { angleText, AXIS_LABEL, shapePolygon, STATUS_LABEL, type CutAxis, type CutInfo } from "./cutShapes";

const W = 120;
const H = 34;
const BAR_Y = 13;
const BAR_H = 14;
const PAD = 4;

export function CutShapeSvg({ cut, className = "w-28 h-8" }: { cut: CutInfo | undefined; className?: string }) {
  const shape = cut?.shape ?? null;
  const w = W - PAD * 2;
  const title = shape ? `${cut?.status === "manual" ? "צורת חיתוך ידנית" : "צורת חיתוך"}: שמאל ${angleText(shape.left)} · ימין ${angleText(shape.right)}` : "צורת חיתוך לא מאומתת";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={title} style={{ direction: "ltr" }}>
      <title>{title}</title>
      {shape ? (
        <>
          <polygon
            points={shapePolygon(shape, w, BAR_H)
              .map(([x, y]) => `${x + PAD},${y + BAR_Y}`)
              .join(" ")}
            fill="#e5e7eb"
            stroke="#111827"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <text x={PAD + 1} y={9} fontSize={9} fill="#111827" textAnchor="start">
            {angleText(shape.left)}
          </text>
          <text x={W - PAD - 1} y={9} fontSize={9} fill="#111827" textAnchor="end">
            {angleText(shape.right)}
          </text>
        </>
      ) : (
        <>
          <rect x={PAD} y={BAR_Y} width={w} height={BAR_H} fill="none" stroke="#6b7280" strokeWidth={1} strokeDasharray="4 3" />
          <text x={W / 2} y={BAR_Y + BAR_H - 3} fontSize={11} fontWeight={700} fill="#6b7280" textAnchor="middle">
            ?
          </text>
        </>
      )}
    </svg>
  );
}

/** "7484 – L" tag: L = width (horizontal), H = height (vertical). */
export function AxisTag({ makat, axis }: { makat?: string; axis: CutAxis | undefined }) {
  const a = axis ?? "";
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={a ? `${a} = ${AXIS_LABEL[a]} (${a === "L" ? "אופקי" : "אנכי"})` : "אורך קבוע"}>
      {makat && (
        <span className="tabular-nums" dir="ltr">
          {makat}
        </span>
      )}
      {a && (
        <span className={`inline-block rounded px-1 text-[11px] font-bold leading-4 border ${a === "L" ? "border-slate-700 text-slate-900" : "border-slate-900 bg-slate-800 text-white"}`} dir="ltr">
          {a}
        </span>
      )}
    </span>
  );
}

export function CutStatusTag({ cut }: { cut: CutInfo | undefined }) {
  if (!cut) return <span className="text-slate-400">—</span>;
  const tone =
    cut.status === "unverified"
      ? "bg-amber-50 text-amber-800 border-amber-300"
      : cut.status === "manual"
        ? "bg-violet-50 text-violet-800 border-violet-300"
        : "bg-emerald-50 text-emerald-800 border-emerald-300";
  const tip = [cut.source, cut.catalogDesc && `בקטלוג: ${cut.catalogDesc}`, cut.catalogEq && `נוסחה בקטלוג: ${cut.catalogEq}`, ...cut.notes].filter(Boolean).join("\n");
  return (
    <span className="inline-grid gap-0.5" title={tip}>
      <span className={`inline-block w-fit rounded border px-1 text-[11px] leading-4 ${tone}`}>{STATUS_LABEL[cut.status]}</span>
      {cut.source &&
        (cut.sourceUrl ? (
          <button
            type="button"
            className="text-[11px] text-sky-700 hover:underline text-start"
            onClick={() => void openExternal(`${cut.sourceUrl}#page=${cut.sourcePdfPage ?? 1}`)}
            title="פתיחת הקטלוג באתר קליל"
          >
            {cut.source}
          </button>
        ) : (
          <span className="text-[11px] text-slate-500">{cut.source}</span>
        ))}
    </span>
  );
}
