// A blind frame (משקוף עיוור) in 3D, with its options and the order's profile sizes — the same scene the PDF draws.
import { blindFrameScene, blindOptionLabels, type BlindFrameRow, type BlindFrameSpec } from "./blindFrame";

export function BlindFrame3D({ row, spec, width = 300, chips = true }: { row: BlindFrameRow; spec: BlindFrameSpec; width?: number; chips?: boolean }) {
  const scene = blindFrameScene(row, spec);
  const height = (scene.height / scene.width) * width;
  return (
    <figure className="grid gap-1 justify-items-center">
      {chips && (
        <figcaption className="flex flex-wrap justify-center gap-1">
          {blindOptionLabels(row).map((t, i) => (
            <span key={i} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHIP[i]}`}>
              {t}
            </span>
          ))}
        </figcaption>
      )}
      <svg viewBox={`0 0 ${scene.width} ${scene.height}`} width={width} height={height} role="img" aria-label={`משקוף עיוור בתלת-ממד: ${blindOptionLabels(row).join(", ")}`}>
        {scene.polys.map((p, i) => (
          <polygon
            key={`p${i}`}
            points={p.pts.map(([x, y]) => `${x},${y}`).join(" ")}
            fill={p.fill}
            stroke={p.stroke}
            strokeWidth={p.width ?? 0.7}
            strokeDasharray={p.dash ? "3 2" : undefined}
            strokeLinejoin="round"
          />
        ))}
        {scene.lines.map((l, i) => (
          <line key={`l${i}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.color} strokeWidth={l.width ?? 0.7} strokeDasharray={l.dash ? "4 3" : undefined} />
        ))}
        {scene.labels.map((l, i) => (
          <text
            key={`t${i}`}
            x={l.x}
            y={l.y}
            fontSize={l.size}
            fontWeight={l.bold ? 700 : 400}
            fill={l.color}
            direction="ltr"
            textAnchor={l.align === "left" ? "start" : l.align === "right" ? "end" : "middle"}
          >
            {[l.num, l.he].filter(Boolean).join(" ")}
          </text>
        ))}
      </svg>
    </figure>
  );
}

const CHIP = ["bg-slate-100 text-slate-700", "bg-amber-100 text-amber-800", "bg-emerald-100 text-emerald-800", "bg-orange-100 text-orange-800"];
