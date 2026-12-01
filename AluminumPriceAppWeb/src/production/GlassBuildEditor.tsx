// Glass build-up picker: outer pane, optional insulated gap + inner pane — thickness, glass type,
// tempered (מחוסמת), laminated (via 4+4 / 5+5 thicknesses), spacer and argon.
import type { GlassBuild, GlassPane, GlassType } from "./types";
import { GAP_OPTIONS, PANE_THICKNESSES, SPACER_LABELS, buildThicknessMm } from "./glassRules";

function PaneFields({ label, pane, types, onChange }: { label: string; pane: GlassPane; types: GlassType[]; onChange: (p: GlassPane) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs font-medium text-slate-600 w-8">{label}</span>
      <select className="spec-input w-auto" value={pane.thickness} onChange={(e) => onChange({ ...pane, thickness: e.target.value })} aria-label={`עובי ${label}`}>
        {[...new Set([...PANE_THICKNESSES, pane.thickness])].map((t) => (
          <option key={t} value={t}>
            {t} מ״מ{t.includes("+") ? " רבודה" : ""}
          </option>
        ))}
      </select>
      <select className="spec-input w-auto" value={pane.typeId} onChange={(e) => onChange({ ...pane, typeId: e.target.value })} aria-label={`סוג ${label}`}>
        {types.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" checked={Boolean(pane.tempered)} onChange={(e) => onChange({ ...pane, tempered: e.target.checked || undefined })} />
        מחוסמת
      </label>
    </div>
  );
}

export function GlassBuildEditor({ value, types, onChange }: { value: GlassBuild; types: GlassType[]; onChange: (b: GlassBuild) => void }) {
  const insulated = Boolean(value.inner);
  return (
    <div className="grid gap-1.5 text-sm">
      <PaneFields label="חוץ" pane={value.outer} types={types} onChange={(outer) => onChange({ ...value, outer })} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={insulated}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? { ...value, gapMm: value.gapMm || 12, inner: value.inner ?? { thickness: "4", typeId: "clear" }, spacer: value.spacer ?? "aluminum" }
                  : { outer: value.outer }
              )
            }
          />
          בידודית (זיגוג כפול)
        </label>
        {insulated && (
          <>
            <select className="spec-input w-auto" value={value.gapMm ?? 12} onChange={(e) => onChange({ ...value, gapMm: Number(e.target.value) })} aria-label="מרווח אוויר">
              {GAP_OPTIONS.filter(Boolean).map((g) => (
                <option key={g} value={g}>
                  מרווח {g} מ״מ
                </option>
              ))}
            </select>
            <select className="spec-input w-auto" value={value.spacer ?? "aluminum"} onChange={(e) => onChange({ ...value, spacer: e.target.value as GlassBuild["spacer"] })} aria-label="ספייסר">
              {Object.entries(SPACER_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={Boolean(value.argon)} onChange={(e) => onChange({ ...value, argon: e.target.checked || undefined })} />
              גז ארגון
            </label>
          </>
        )}
        <span className="text-xs text-slate-500">עובי כולל {buildThicknessMm(value)} מ״מ</span>
      </div>
      {insulated && value.inner && <PaneFields label="פנים" pane={value.inner} types={types} onChange={(inner) => onChange({ ...value, inner })} />}
    </div>
  );
}
