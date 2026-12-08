// הוספת מוטות להזמנת הפרופילים — bars added by hand to a job's profile order: picked from the profile catalog
// (search, series, drawings; several at once) or typed for a profile that is not in the catalog. Also edits a
// row that was added before.
import { useMemo, useState } from "react";
import { Check, ImagePlus, Minus, Plus, Search, Trash2 } from "lucide-react";
import { effectiveCatalog } from "./catalog";
import { profileCategory } from "./profileLibrary";
import { makatImageUrl } from "./profileImages";
import { supplierGroup, type ProfileOrderRow } from "./profileOrder";
import type { CostingSettings, ExtraProfileRow, ProfileDef } from "./types";
import { NumberField } from "./ui";
import { Chip, Field } from "./libraryUi";
import { RfqModal } from "../rfq/ui";
import { num1, num2 } from "./format";

type Picked = { profile: ProfileDef; bars: number; note: string };
const SUPPLIERS = ["קליל", "אלומיל", "אקסטל"];

export function AddBarsDialog({
  settings,
  rows,
  editing,
  onAdd,
  onUpdate,
  onClose,
}: {
  settings: CostingSettings;
  /** Rows already on the order (to show what is ordered and the job's series). */
  rows: ProfileOrderRow[];
  /** A row added before, to edit; unset = add new bars. */
  editing?: ExtraProfileRow;
  onAdd: (rows: ExtraProfileRow[]) => void;
  onUpdate: (row: ExtraProfileRow) => void;
  onClose: () => void;
}) {
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const profiles = useMemo(() => [...catalog.profiles.values()].filter((p) => !p.hidden), [catalog]);
  const jobSeries = useMemo(() => [...new Set(rows.filter((r) => !r.extra).map((r) => r.series))], [rows]);
  const [tab, setTab] = useState<"catalog" | "manual">(editing && !editing.profileId ? "manual" : "catalog");

  if (editing) return <EditRow row={editing} settings={settings} series={catalog.series} onSave={onUpdate} onClose={onClose} />;

  return (
    <RfqModal dir="rtl" wide title="הוספת מוטות להזמנה" onClose={onClose}>
      <div className="grid gap-3">
        <div className="flex rounded-lg border border-slate-200 overflow-hidden text-sm w-fit" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "catalog"} className={`px-3 py-1.5 ${tab === "catalog" ? "bg-sky-600 text-white" : "bg-white"}`} onClick={() => setTab("catalog")}>
            בחירה מהקטלוג
          </button>
          <button type="button" role="tab" aria-selected={tab === "manual"} className={`px-3 py-1.5 ${tab === "manual" ? "bg-sky-600 text-white" : "bg-white"}`} onClick={() => setTab("manual")}>
            פרופיל שלא בקטלוג
          </button>
        </div>
        {tab === "catalog" ? (
          <CatalogPicker profiles={profiles} seriesList={catalog.series} jobSeries={jobSeries} rows={rows} settings={settings} onAdd={onAdd} />
        ) : (
          <ManualForm settings={settings} series={catalog.series} onAdd={(r) => onAdd([r])} />
        )}
      </div>
    </RfqModal>
  );
}

function CatalogPicker({
  profiles,
  seriesList,
  jobSeries,
  rows,
  settings,
  onAdd,
}: {
  profiles: ProfileDef[];
  seriesList: string[];
  jobSeries: string[];
  rows: ProfileOrderRow[];
  settings: CostingSettings;
  onAdd: (rows: ExtraProfileRow[]) => void;
}) {
  const [series, setSeries] = useState<string>(() => jobSeries[0] ?? seriesList.find((x) => profiles.some((p) => p.series === x)) ?? "");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Picked[]>([]);
  const needle = q.trim().toLowerCase();
  const shown = profiles
    .filter((p) => (needle ? `${p.makat} ${p.name} ${p.series}`.toLowerCase().includes(needle) : p.series === series))
    .sort((a, b) => profileCategory(a).localeCompare(profileCategory(b), "he") || a.makat.localeCompare(b.makat, "he", { numeric: true }));
  const ordered = (p: ProfileDef) => rows.filter((r) => r.makat === p.makat && r.series === p.series).reduce((s, r) => s + r.bars, 0);
  const isPicked = (p: ProfileDef) => picked.some((x) => x.profile.id === p.id);
  const toggle = (p: ProfileDef) => setPicked((xs) => (xs.some((x) => x.profile.id === p.id) ? xs.filter((x) => x.profile.id !== p.id) : [...xs, { profile: p, bars: 1, note: "" }]));
  const patch = (id: string, v: Partial<Picked>) => setPicked((xs) => xs.map((x) => (x.profile.id === id ? { ...x, ...v } : x)));
  const otherSeries = seriesList.filter((x) => !jobSeries.includes(x) && profiles.some((p) => p.series === x));

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[14rem]">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
          <input
            type="search"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="חיפוש מק״ט או תיאור בכל הסדרות"
            className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-1.5 text-sm"
          />
        </label>
      </div>
      {!needle && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          {jobSeries.length > 0 && <span className="text-xs text-slate-500">סדרות העבודה:</span>}
          {jobSeries.map((x) => (
            <Chip key={x} active={series === x} onClick={() => setSeries(x)}>
              {x}
            </Chip>
          ))}
          <select
            className={`rounded-full border px-2 py-0.5 text-sm ${!jobSeries.includes(series) ? "bg-sky-600 border-sky-600 text-white" : "bg-white border-slate-200"}`}
            value={jobSeries.includes(series) ? "" : series}
            onChange={(e) => e.target.value && setSeries(e.target.value)}
            aria-label="סדרה אחרת"
          >
            <option value="">{jobSeries.length ? "סדרה אחרת…" : "בחירת סדרה…"}</option>
            {otherSeries.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="max-h-[46vh] overflow-y-auto rounded-lg border border-slate-200 p-2">
        {shown.length === 0 ? (
          <div className="text-sm text-slate-500 text-center py-6">לא נמצאו פרופילים. אפשר להוסיף פרופיל שלא בקטלוג בלשונית השנייה.</div>
        ) : (
          <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
            {shown.map((p) => {
              const on = isPicked(p);
              const n = ordered(p);
              const src = makatImageUrl(p.makat);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p)}
                  aria-pressed={on}
                  className={`relative text-start rounded-lg border p-1.5 grid gap-1 transition ${on ? "border-sky-500 ring-2 ring-sky-300 bg-sky-50" : "border-slate-200 bg-white hover:border-sky-300"}`}
                >
                  {on && (
                    <span className="absolute top-1 start-1 rounded-full bg-sky-600 text-white p-0.5">
                      <Check className="w-3 h-3" aria-hidden />
                    </span>
                  )}
                  {src ? (
                    <img src={src} alt={`שרטוט ${p.makat}`} loading="lazy" className="h-16 w-full object-contain bg-white rounded" />
                  ) : (
                    <div className="h-16 grid place-items-center text-slate-300">
                      <ImagePlus className="w-5 h-5" aria-hidden />
                    </div>
                  )}
                  <div className="flex items-baseline gap-1 flex-wrap">
                    <bdi dir="ltr" className="font-bold tabular-nums text-sm">
                      {p.makat}
                    </bdi>
                    {needle && <span className="text-[10px] text-slate-500">סדרה {p.series}</span>}
                  </div>
                  <div className="text-xs leading-snug line-clamp-2 min-h-[2.4em]">{p.name}</div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                    <span>{p.weightGm ? `${p.weightGm} ג׳/מ׳` : "חסר משקל"}</span>
                    {n > 0 && <span className="text-emerald-700">בהזמנה: {n}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 p-2 grid gap-2 bg-slate-50/60">
        <div className="text-sm font-semibold">נבחרו {picked.length} פרופילים</div>
        {picked.length === 0 ? (
          <div className="text-xs text-slate-500">לחצו על פרופיל כדי לבחור אותו. אפשר לבחור כמה ולקבוע לכל אחד כמה מוטות.</div>
        ) : (
          <div className="grid gap-1.5">
            {picked.map((x) => {
              const stock = x.profile.stockLengthMm || settings.cutting.stockLengthMm;
              return (
                <div key={x.profile.id} className="flex flex-wrap items-center gap-2 text-sm bg-white rounded-md border border-slate-200 px-2 py-1">
                  <bdi dir="ltr" className="font-semibold tabular-nums w-16">
                    {x.profile.makat}
                  </bdi>
                  <span className="flex-1 min-w-[8rem] truncate">
                    {x.profile.name} <span className="text-xs text-slate-500">· סדרה {x.profile.series}</span>
                  </span>
                  <BarsStepper value={x.bars} onChange={(bars) => patch(x.profile.id, { bars })} />
                  <span className="text-xs text-slate-500 tabular-nums w-24">
                    {num1.format(stock / 1000)} מ׳ · {num2.format((x.bars * stock * x.profile.weightGm) / 1e6)} ק״ג
                  </span>
                  <input
                    value={x.note}
                    onChange={(e) => patch(x.profile.id, { note: e.target.value })}
                    placeholder="הערה (למשל: רזרבה)"
                    className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-sm w-40"
                  />
                  <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label={`הסרת ${x.profile.makat} מהבחירה`} onClick={() => toggle(x.profile)}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!picked.length}
            onClick={() =>
              onAdd(
                picked.map((x) => ({
                  id: crypto.randomUUID(),
                  profileId: x.profile.id,
                  makat: x.profile.makat,
                  name: x.profile.name,
                  series: x.profile.series,
                  supplier: x.profile.supplier || "קליל",
                  bars: x.bars,
                  stockMm: x.profile.stockLengthMm || settings.cutting.stockLengthMm,
                  weightGm: x.profile.weightGm,
                  ...(x.note.trim() ? { note: x.note.trim() } : {}),
                }))
              )
            }
          >
            <Plus className="w-4 h-4" aria-hidden />
            הוספה להזמנה{picked.length ? ` (${picked.reduce((s, x) => s + x.bars, 0)} מוטות)` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}

function BarsStepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <span className="inline-flex items-center rounded-md border border-slate-300 bg-white">
      <button type="button" className="px-1.5 py-0.5 disabled:opacity-30" aria-label="פחות" disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}>
        <Minus className="w-3.5 h-3.5" />
      </button>
      <NumberField className="w-12 border-0 text-center" value={value} allowEmpty={false} ariaLabel="מוטות" onCommit={(v) => onChange(Math.max(1, Math.round(v ?? value)))} />
      <button type="button" className="px-1.5 py-0.5" aria-label="יותר" onClick={() => onChange(value + 1)}>
        <Plus className="w-3.5 h-3.5" />
      </button>
    </span>
  );
}

/** Fields of a bar row; shared by the "not in the catalog" form and the edit dialog. */
function RowFields({ row, set, settings, series, fromCatalog }: { row: ExtraProfileRow; set: (p: Partial<ExtraProfileRow>) => void; settings: CostingSettings; series: string[]; fromCatalog: boolean }) {
  const ro = "bg-slate-50 text-slate-600";
  const kg = (row.bars * row.stockMm * row.weightGm) / 1e6;
  const price = settings.kgPriceBySeries[row.series];
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="מק״ט *">
          <input dir="ltr" readOnly={fromCatalog} value={row.makat} onChange={(e) => set({ makat: e.target.value })} className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm ${fromCatalog ? ro : "bg-white"}`} />
        </Field>
        <Field label="סדרה">
          <input list="bars-series" readOnly={fromCatalog} value={row.series} onChange={(e) => set({ series: e.target.value })} className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm ${fromCatalog ? ro : "bg-white"}`} />
          <datalist id="bars-series">
            {series.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label="ספק" hint={`בהזמנה של: ${supplierGroup(row.supplier, row.series)}`}>
          <input list="bars-suppliers" value={row.supplier} onChange={(e) => set({ supplier: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
          <datalist id="bars-suppliers">
            {SUPPLIERS.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label="מוטות *">
          <BarsStepper value={row.bars} onChange={(bars) => set({ bars })} />
        </Field>
      </div>
      <Field label="תיאור *">
        <input readOnly={fromCatalog} value={row.name} onChange={(e) => set({ name: e.target.value })} className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm ${fromCatalog ? ro : "bg-white"}`} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="משקל (גרם למטר)" hint={fromCatalog ? "מהקטלוג — משנים בהגדרות פרופילים" : undefined}>
          <NumberField className={`w-full ${fromCatalog ? ro : ""}`} value={row.weightGm || null} placeholder="חסר" onCommit={(v) => !fromCatalog && set({ weightGm: v ?? 0 })} />
        </Field>
        <Field label="אורך מוט (מ״מ)">
          <NumberField className="w-full" value={row.stockMm} allowEmpty={false} onCommit={(v) => set({ stockMm: v ?? settings.cutting.stockLengthMm })} />
        </Field>
        <Field label="הערה" hint="מודפסת בהזמנה">
          <input value={row.note ?? ""} onChange={(e) => set({ note: e.target.value || undefined })} placeholder="למשל: רזרבה, תיקון" className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm" />
        </Field>
      </div>
      <div className="text-sm text-slate-600 rounded-md bg-slate-50 border border-slate-100 px-3 py-1.5">
        {row.weightGm ? `${num2.format(kg)} ק״ג` : "משקל חסר"} · {price != null && row.weightGm ? `${num1.format(kg * price)} ₪ לפני מע״מ` : `אין מחיר לק״ג לסדרה ${row.series || "—"}`}
      </div>
    </div>
  );
}

const rowErrors = (r: ExtraProfileRow) => [!r.makat.trim() && "חסר מק״ט", !r.name.trim() && "חסר תיאור", r.bars < 1 && "מספר מוטות"].filter(Boolean) as string[];

function ManualForm({ settings, series, onAdd }: { settings: CostingSettings; series: string[]; onAdd: (r: ExtraProfileRow) => void }) {
  const [row, setRow] = useState<ExtraProfileRow>({ id: crypto.randomUUID(), makat: "", name: "", series: "", supplier: "קליל", bars: 1, stockMm: settings.cutting.stockLengthMm, weightGm: 0 });
  const errors = rowErrors(row);
  return (
    <div className="grid gap-3">
      <div className="text-sm text-slate-500">לפרופיל שאינו בקטלוג (ספק אחר, מק״ט חדש). כדי שיופיע בפעם הבאה ברשימה — מוסיפים אותו בהגדרות פרופילים.</div>
      <RowFields row={row} set={(p) => setRow((r) => ({ ...r, ...p }))} settings={settings} series={series} fromCatalog={false} />
      <div className="flex justify-end">
        <button type="button" className="btn btn-primary" disabled={errors.length > 0} onClick={() => onAdd({ ...row, makat: row.makat.trim(), name: row.name.trim(), series: row.series.trim() })}>
          <Plus className="w-4 h-4" aria-hidden />
          הוספה להזמנה
        </button>
      </div>
    </div>
  );
}

function EditRow({ row: initial, settings, series, onSave, onClose }: { row: ExtraProfileRow; settings: CostingSettings; series: string[]; onSave: (r: ExtraProfileRow) => void; onClose: () => void }) {
  const [row, setRow] = useState(initial);
  const errors = rowErrors(row);
  const src = makatImageUrl(row.makat);
  return (
    <RfqModal
      dir="rtl"
      wide
      title={`עריכת שורה ידנית — ${initial.makat || "פרופיל"}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            ביטול
          </button>
          <button type="button" className="btn btn-primary" disabled={errors.length > 0} onClick={() => onSave({ ...row, makat: row.makat.trim(), name: row.name.trim(), series: row.series.trim() })}>
            שמירה
          </button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-[10rem_minmax(0,1fr)]">
        <div className="rounded-lg border border-slate-200 grid place-items-center p-2 min-h-[8rem] bg-white">
          {src ? <img src={src} alt={`שרטוט ${row.makat}`} className="max-h-40 object-contain" /> : <ImagePlus className="w-8 h-8 text-slate-300" aria-hidden />}
        </div>
        <RowFields row={row} set={(p) => setRow((r) => ({ ...r, ...p }))} settings={settings} series={series} fromCatalog={!!initial.profileId} />
      </div>
    </RfqModal>
  );
}
