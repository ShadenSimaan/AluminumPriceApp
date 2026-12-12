// Drawing of one pre-frame: width × height with each size beside its edge, and the bottom sill (an amber band) or an
// open bottom for a door, so the order can be checked against the opening at a glance. (A shutter box typed on an
// older order still draws on top, as a T.) The same picture is printed in the PDF.
import { preframeShape, totalHeightCm, type PreframeRow } from "./preframeOrder";

const PAD = { top: 24, bottom: 24, side: 50 };
const TEXT = { fontSize: 11, fill: "#0f172a", paintOrder: "stroke" as const, stroke: "#fff", strokeWidth: 3 };

export function PreframeShape({
  row,
  format,
  width = 240,
  height = 210,
  className,
}: {
  row: PreframeRow;
  /** Size in cm → text in the user's unit. */
  format: (cm: number) => string;
  width?: number;
  height?: number;
  className?: string;
}) {
  const shape = preframeShape(row);
  if (!(row.widthCm > 0 && row.heightCm > 0)) {
    return (
      <div className={`grid place-items-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400 ${className ?? ""}`} style={{ width, height }}>
        מזינים רוחב וגובה כדי לראות את השרטוט
      </div>
    );
  }
  const k = Math.min((width - 2 * PAD.side) / shape.width, (height - PAD.top - PAD.bottom) / shape.height);
  const ox = (width - shape.width * k) / 2;
  const oy = PAD.top + (height - PAD.top - PAD.bottom - shape.height * k) / 2;
  const X = (cm: number) => ox + cm * k;
  const Y = (cm: number) => oy + cm * k;
  const pts = shape.outline.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ");
  const [b1, b2] = shape.bottom;
  const open = row.sides === 3;
  const s = shape.shutter;
  const w = shape.window;

  /** Horizontal size line at y, from x1 to x2 (px), label above or below. */
  const hDim = (x1: number, x2: number, y: number, label: string, below: boolean) => (
    <g>
      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#0284c7" strokeWidth={1} />
      <line x1={x1} y1={y - 4} x2={x1} y2={y + 4} stroke="#0284c7" strokeWidth={1} />
      <line x1={x2} y1={y - 4} x2={x2} y2={y + 4} stroke="#0284c7" strokeWidth={1} />
      <text x={(x1 + x2) / 2} y={below ? y + 14 : y - 5} textAnchor="middle" direction="ltr" {...TEXT}>
        {label}
      </text>
    </g>
  );
  /** Vertical size line at x, from y1 to y2 (px), label on the right or the left. */
  const vDim = (y1: number, y2: number, x: number, label: string, right: boolean, color = "#0284c7") => (
    <g>
      <line x1={x} y1={y1} x2={x} y2={y2} stroke={color} strokeWidth={1} />
      <line x1={x - 4} y1={y1} x2={x + 4} y2={y1} stroke={color} strokeWidth={1} />
      <line x1={x - 4} y1={y2} x2={x + 4} y2={y2} stroke={color} strokeWidth={1} />
      <text x={right ? x + 5 : x - 5} y={(y1 + y2) / 2 + 4} textAnchor={right ? "start" : "end"} direction="ltr" {...TEXT}>
        {label}
      </text>
    </g>
  );

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className={className} role="img" aria-label="שרטוט הפריקסט">
      {/* the window's own area, lightly shaded */}
      <rect x={X(w.x)} y={Y(w.y)} width={w.width * k} height={w.height * k} fill="#f0f9ff" />
      {s && <rect x={X(s.x)} y={Y(0)} width={s.width * k} height={s.height * k} fill="#f8fafc" />}
      <polyline points={`${pts} ${X(shape.outline[0].x)},${Y(shape.outline[0].y)}`} fill="none" stroke="#0f172a" strokeWidth={2} strokeLinejoin="round" />
      {!open && <rect x={X(b2.x) - 2} y={Y(b1.y)} width={(b1.x - b2.x) * k + 4} height={5} fill="#fcd34d" stroke="#b45309" strokeWidth={0.8} />}
      {!open && (
        <text x={X(w.x + w.width / 2)} y={Y(shape.height) - 5} textAnchor="middle" fontSize={9} fontWeight={700} fill="#b45309">
          סף תחתון
        </text>
      )}
      {open && <line x1={X(b1.x)} y1={Y(b1.y)} x2={X(b2.x)} y2={Y(b2.y)} stroke="#fff" strokeWidth={3} />}
      {open && <line x1={X(b1.x)} y1={Y(b1.y)} x2={X(b2.x)} y2={Y(b2.y)} stroke="#94a3b8" strokeWidth={1.2} strokeDasharray="4 3" />}
      {s && (
        <text x={X(s.x + s.width / 2)} y={Y(s.height / 2) + 4} textAnchor="middle" fontSize={10} fill="#64748b">
          תריס
        </text>
      )}
      <text x={X(w.x + w.width / 2)} y={Y(w.y + w.height / 2) + 4} textAnchor="middle" fontSize={open ? 12 : 10} fontWeight={open ? 700 : 400} fill={open ? "#b45309" : "#64748b"}>
        {open ? "דלת" : "חלון"}
      </text>
      {open && (
        <text x={X(w.x + w.width / 2)} y={Y(shape.height) - 4} textAnchor="middle" fontSize={9} fontWeight={700} fill="#b45309">
          ללא סף
        </text>
      )}
      {open && (
        <g>
          <rect x={4} y={3} width={118} height={17} rx={8} fill="#fffbeb" stroke="#f59e0b" />
          <text x={63} y={15} textAnchor="middle" fontSize={10} fontWeight={700} fill="#b45309">
            דלת · ללא סף תחתון
          </text>
        </g>
      )}

      {s ? hDim(X(s.x), X(s.x + s.width), Y(0) - 8, format(s.width), false) : null}
      {hDim(X(w.x), X(w.x + w.width), Y(shape.height) + (open ? 8 : 12), format(w.width), true)}
      {s && vDim(Y(0), Y(s.height), X(s.x + s.width) + 8, format(s.height), true)}
      {vDim(Y(w.y), Y(shape.height), X(w.x + w.width) + 8, format(w.height), true)}
      {s && vDim(Y(0), Y(shape.height), X(Math.min(s.x, w.x)) - 8, format(totalHeightCm(row)), false, "#64748b")}
      {row.wallThicknessCm > 0 && (
        <text x={width - 4} y={12} textAnchor="end" fontSize={10} fill="#64748b">
          עובי קיר: {format(row.wallThicknessCm)}
        </text>
      )}
    </svg>
  );
}
