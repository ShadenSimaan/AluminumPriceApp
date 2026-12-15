// Blind frame drawings (משקופי עיוור): one frame with its options — the front, its frame + U side view beside it and
// its sill side view under it — and (SceneSvg) any scene, also the order's two cross-sections in the fixed sizes. The PDF draws the same scenes.
import { blindOptionLabels, blindProductScene, type BlindFrameRow, type BlindFrameSpec, type BlindScene } from "./blindFrame";

export function SceneSvg({ scene, width, label }: { scene: BlindScene; width: number; label: string }) {
  const height = (scene.height / scene.width) * width;
  return (
    <svg viewBox={`0 0 ${scene.width} ${scene.height}`} width={width} height={height} role="img" aria-label={label} className="max-w-full h-auto">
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
        <line key={`l${i}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.color} strokeWidth={l.width ?? 0.7} strokeLinecap="round" strokeDasharray={l.dash ? "4 3" : undefined} />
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
  );
}

export function BlindFrameDrawing({ row, spec, width = 280, chips = true, format }: { row: BlindFrameRow; spec: BlindFrameSpec; width?: number; chips?: boolean; format?: (cm: number) => string }) {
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
      <SceneSvg scene={blindProductScene(row, spec, format)} width={width} label={`שרטוט משקוף עיוור: ${blindOptionLabels(row).join(", ")}`} />
    </figure>
  );
}

const CHIP = ["bg-slate-100 text-slate-700", "bg-amber-100 text-amber-800", "bg-emerald-100 text-emerald-800", "bg-orange-100 text-orange-800", "bg-teal-100 text-teal-800"];
