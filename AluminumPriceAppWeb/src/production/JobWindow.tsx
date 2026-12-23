// A window as every job page shows it: its small drawing, its name (W-01) and its place. JobWindowsProvider gives the
// pages the job's windows as measured on site; a row finds its window by the item id, else by the name.
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { LineItem } from "../types";
import type { RfqItem } from "../rfq/types";
import { buildDiagram } from "../rfq/diagram";
import { DiagramSvg } from "../rfq/RfqDiagram";
import { parseLooseNumber } from "../quote/pricing";
import { itemShapes } from "./itemShapes";
import { jobItems, type JobSource } from "./jobItems";

export type JobWindowInfo = { id: string; name: string; location: string; widthCm: number; heightCm: number; shape?: RfqItem };
type Lookup = { list: JobWindowInfo[]; byId: Map<string, JobWindowInfo>; byName: Map<string, JobWindowInfo> };

const Ctx = createContext<Lookup>({ list: [], byId: new Map(), byName: new Map() });

export function JobWindowsProvider({ items, project, children }: { items: LineItem[]; project: JobSource | undefined; children: ReactNode }) {
  const all = jobItems(items, project);
  const value = useMemo<Lookup>(() => {
    const shapes = itemShapes(all);
    const list = all.map((it) => ({ id: it.id, name: it.jobName ?? "", location: it.location?.trim() ?? "", widthCm: parseLooseNumber(it.widthCm), heightCm: parseLooseNumber(it.heightCm), shape: shapes.get(it.id) }));
    const byName = new Map<string, JobWindowInfo>();
    for (const w of list) if (!byName.has(w.name)) byName.set(w.name, w);
    return { list, byId: new Map(list.map((w) => [w.id, w])), byName };
  }, [all]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useJobWindows = () => useContext(Ctx).list;

export function useJobWindow(lineId?: string, reference?: string): JobWindowInfo | undefined {
  const { byId, byName } = useContext(Ctx);
  return (lineId ? byId.get(lineId) : undefined) ?? (reference ? byName.get(reference.trim()) : undefined);
}

const cache = new WeakMap<RfqItem, ReturnType<typeof buildDiagram>>();
function diagram(cfg: RfqItem) {
  let d = cache.get(cfg);
  if (!d) cache.set(cfg, (d = buildDiagram(cfg, { width: 120, height: 96, customPlaceholder: "?", showDimensions: false, showReference: false })));
  return d;
}

/** The window's drawing, small. Without a drawing: its outline in its proportions. */
export function WindowThumb({ window: w, small }: { window: JobWindowInfo | undefined; small?: boolean }) {
  const box = small ? "h-6 w-8" : "h-10 w-12";
  if (w?.shape && w.shape.openingType !== "custom")
    return (
      <span className={`inline-flex shrink-0 items-center justify-center ${box}`} data-window-shape>
        <DiagramSvg spec={diagram(w.shape)} className="max-h-full max-w-full" title={w.name} />
      </span>
    );
  const k = w && w.widthCm > 0 && w.heightCm > 0 ? Math.min(44 / w.widthCm, 34 / w.heightCm) : 0;
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${box}`} aria-hidden data-window-shape={k ? "" : undefined}>
      {w && k > 0 && (
        <svg viewBox="0 0 48 38" className="h-full w-full">
          <rect x={24 - (w.widthCm * k) / 2} y={19 - (w.heightCm * k) / 2} width={w.widthCm * k} height={w.heightCm * k} fill="#e0f2fe" stroke="#475569" strokeWidth="1.5" />
        </svg>
      )}
    </span>
  );
}

/** Drawing, name and place of a row's window. `reference` is shown when the row belongs to no window of the job. */
export function JobWindow({ lineId, reference, location, badge, children }: { lineId?: string; reference?: string; location?: string; badge?: ReactNode; children?: ReactNode }) {
  const w = useJobWindow(lineId, reference);
  const place = location ?? w?.location;
  return (
    <span className="flex min-w-0 items-center gap-2" data-job-window={w?.name ?? reference ?? ""}>
      {w && <WindowThumb window={w} />}
      <span className="min-w-0">
        <span className="block font-semibold">
          <bdi className="whitespace-nowrap">{(lineId && w?.name) || reference || w?.name || "—"}</bdi>
          {badge}
        </span>
        {place && <span className="block text-xs font-normal text-slate-500">{place}</span>}
        {children}
      </span>
    </span>
  );
}

const SHOWN = 6;

/** The windows a profile or an accessory goes to, each with its small drawing. */
export function JobWindowList({ refs }: { refs: { lineId?: string; reference: string; note?: string }[] }) {
  const [all, setAll] = useState(false);
  if (!refs.length) return null;
  const shown = all || refs.length <= SHOWN + 1 ? refs : refs.slice(0, SHOWN);
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {shown.map((r, i) => (
        <Chip key={`${r.lineId ?? r.reference}-${i}`} {...r} />
      ))}
      {shown.length < refs.length && (
        <button type="button" className="rounded-md border border-slate-200 px-1.5 text-xs text-sky-700 hover:bg-sky-50" onClick={() => setAll(true)}>
          עוד {refs.length - shown.length}
        </button>
      )}
    </span>
  );
}

function Chip({ lineId, reference, note }: { lineId?: string; reference: string; note?: string }) {
  const w = useJobWindow(lineId, reference);
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1 py-0.5 text-xs font-medium" title={w?.location || undefined} data-job-window={w?.name ?? reference}>
      <WindowThumb window={w} small />
      <bdi className="whitespace-nowrap">{(lineId && w?.name) || reference}</bdi>
      {note && <span className="font-normal text-slate-500 tabular-nums">{note}</span>}
    </span>
  );
}

/** Choosing which window a frame belongs to. */
export function WindowSelect({ value, onChange, className = "" }: { value: string | undefined; onChange: (id: string | undefined) => void; className?: string }) {
  const list = useJobWindows();
  return (
    <select className={`rounded-md border bg-white px-2 py-1.5 text-sm ${value ? "border-slate-300" : "border-amber-400"} ${className}`} value={value ?? ""} aria-label="שיוך לחלון" onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">— לא משויך לחלון —</option>
      {list.map((w) => (
        <option key={w.id} value={w.id}>
          {[w.name, w.widthCm > 0 ? `${w.widthCm} × ${w.heightCm}` : "", w.location].filter(Boolean).join(" · ")}
        </option>
      ))}
    </select>
  );
}

/** Names of the job's windows, for a name field (list={WINDOW_NAMES}). */
export const WINDOW_NAMES = "job-window-names";
export function WindowNamesList() {
  return (
    <datalist id={WINDOW_NAMES}>
      {useJobWindows().map((w) => (
        <option key={w.id} value={w.name}>
          {w.location}
        </option>
      ))}
    </datalist>
  );
}
