// The windows behind the + of the bottom bar: a motor / shutter box / shutter by its size, a hardware item from the
// price list (or typed), and a piece for the cutting plan.
import { useJobWindows, WINDOW_NAMES } from "./JobWindow";
import { useMemo, useState, type ReactNode } from "react";
import { Check, ImagePlus, Plus, Search, Trash2 } from "lucide-react";
import { RfqModal } from "../rfq/ui";
import { effectiveCatalog } from "./catalog";
import { accessoryPrice } from "./priceLists";
import { makatImageUrl } from "./profileImages";
import { Chip, Field } from "./libraryUi";
import { NumberField } from "./ui";
import { ils2 } from "./format";
import type { AccessoryDef, CostingSettings, ExtraCutRow, ExtraHardwareRow, ExtraSizeRow } from "./types";

type Unit = "cm" | "mm";
const INPUT = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
const NUM = `${INPUT} text-end tabular-nums`;
const numOf = (v: string) => Math.max(0, Number(v.replace(",", ".")) || 0);
const countOf = (v: string) => Math.max(1, Math.round(numOf(v)) || 1);

/** Close / add and stay / add and close — the same footer in every add window. */
function AddFooter({ added, canAdd, onAdd, onClose }: { added: number; canAdd: boolean; onAdd: () => void; onClose: () => void }) {
  return (
    <>
      <span className="me-auto self-center text-xs text-slate-500">{added ? `נוספו ${added} — אפשר להמשיך` : "Enter מוסיף ומשאיר את החלון פתוח"}</span>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        סגירה
      </button>
      <button type="button" className="btn btn-secondary" onClick={onAdd} disabled={!canAdd}>
        <Plus className="w-4 h-4" aria-hidden />
        הוסף ועוד אחד
      </button>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!canAdd}
        onClick={() => {
          onAdd();
          onClose();
        }}
      >
        <Plus className="w-4 h-4" aria-hidden />
        הוסף וסגור
      </button>
    </>
  );
}

/** A motor, a shutter box or a shutter: name, place, size and quantity. */
export function AddSizeDialog({
  title,
  note,
  unit,
  namePlaceholder,
  preview,
  onAdd,
  onClose,
}: {
  title: string;
  /** Which size to type (the opening's, or the finished one). */
  note: string;
  unit: Unit;
  namePlaceholder: string;
  /** What the typed size comes to (motor, price). */
  preview: (row: ExtraSizeRow) => ReactNode;
  onAdd: (row: ExtraSizeRow) => void;
  onClose: () => void;
}) {
  const windows = useJobWindows();
  const [d, setD] = useState({ reference: "", location: "", w: "", h: "", qty: "1" });
  const [added, setAdded] = useState(0);
  const cm = (v: string) => (unit === "mm" ? numOf(v) / 10 : numOf(v));
  const row: ExtraSizeRow = { id: "", reference: d.reference.trim() || namePlaceholder, location: d.location.trim(), widthCm: cm(d.w), heightCm: cm(d.h), qty: countOf(d.qty) };
  const canAdd = row.widthCm > 0 && row.heightCm > 0;
  const add = () => {
    if (!canAdd) return;
    onAdd({ ...row, id: crypto.randomUUID() });
    setAdded((n) => n + 1);
    setD({ reference: "", location: "", w: "", h: "", qty: "1" });
  };
  const enter = (e: React.KeyboardEvent) => e.key === "Enter" && add();
  const u = unit === "mm" ? "מ״מ" : "ס״מ";
  return (
    <RfqModal dir="rtl" title={title} onClose={onClose} footer={<AddFooter added={added} canAdd={canAdd} onAdd={add} onClose={onClose} />}>
      <div className="grid gap-3">
        <p className="text-sm text-slate-500">{note}</p>
        <div className="grid grid-cols-3 gap-2">
          <Field label={`רוחב (${u})`}>
            <input autoFocus className={NUM} dir="ltr" inputMode="decimal" autoComplete="off" value={d.w} onChange={(e) => setD({ ...d, w: e.target.value })} onKeyDown={enter} />
          </Field>
          <Field label={`גובה (${u})`}>
            <input className={NUM} dir="ltr" inputMode="decimal" autoComplete="off" value={d.h} onChange={(e) => setD({ ...d, h: e.target.value })} onKeyDown={enter} />
          </Field>
          <Field label="כמות">
            <input className={NUM} dir="ltr" inputMode="numeric" value={d.qty} onChange={(e) => setD({ ...d, qty: e.target.value })} onKeyDown={enter} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="שם / מספר חלון">
            <input
              className={INPUT}
              list={WINDOW_NAMES}
              value={d.reference}
              placeholder={namePlaceholder}
              onChange={(e) => {
                const w = windows.find((x) => x.name === e.target.value.trim());
                setD({ ...d, reference: e.target.value, ...(w && !d.location ? { location: w.location } : {}) });
              }}
              onKeyDown={enter}
            />
          </Field>
          <Field label="מיקום">
            <input className={INPUT} value={d.location} placeholder="סלון, חדר שינה…" onChange={(e) => setD({ ...d, location: e.target.value })} onKeyDown={enter} />
          </Field>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700" aria-live="polite">
          {canAdd ? preview(row) : "מזינים רוחב וגובה כדי לראות את המחיר."}
        </div>
      </div>
    </RfqModal>
  );
}

const SHOWN_MAX = 120;

/** Hardware for the job: picked from the price list (several at once), or typed when it is not there. */
export function AddHardwareDialog({ settings, jobSeries, onAdd, onClose }: { settings: CostingSettings; jobSeries: string[]; onAdd: (rows: ExtraHardwareRow[]) => void; onClose: () => void }) {
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const items = useMemo(() => catalog.accessories.filter((a) => !a.hidden), [catalog]);
  const seriesList = useMemo(() => [...new Set(items.map((a) => a.series))].sort((a, b) => a.localeCompare(b, "he", { numeric: true })), [items]);
  const mine = jobSeries.filter((s) => seriesList.includes(s));
  const [tab, setTab] = useState<"catalog" | "manual">("catalog");
  const [series, setSeries] = useState(mine[0] ?? seriesList[0] ?? "");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<ExtraHardwareRow[]>([]);
  const [m, setM] = useState({ makat: "", name: "", supplier: "", qty: "1", price: "" });
  const needle = q.trim().toLowerCase();
  const found = items.filter((a) => (needle ? `${a.makat} ${a.name} ${a.series} ${a.supplier}`.toLowerCase().includes(needle) : a.series === series));
  const toggle = (a: AccessoryDef) =>
    setPicked((xs) =>
      xs.some((x) => x.accessoryId === a.id)
        ? xs.filter((x) => x.accessoryId !== a.id)
        : [...xs, { id: crypto.randomUUID(), accessoryId: a.id, makat: a.makat, name: a.name, series: a.series, supplier: a.supplier, qty: 1, unitPrice: accessoryPrice(settings, a.id) ?? 0 }]
    );
  const patch = (id: string, v: Partial<ExtraHardwareRow>) => setPicked((xs) => xs.map((x) => (x.id === id ? { ...x, ...v } : x)));
  const canManual = m.name.trim() !== "";
  const rows = tab === "catalog" ? picked : canManual ? [{ id: crypto.randomUUID(), makat: m.makat.trim(), name: m.name.trim(), series: "", supplier: m.supplier.trim(), qty: countOf(m.qty), unitPrice: numOf(m.price) }] : [];
  const total = rows.reduce((s, r) => s + r.qty * r.unitPrice, 0);

  return (
    <RfqModal
      dir="rtl"
      wide
      title="הוספת פרזול ואביזרים"
      onClose={onClose}
      footer={
        <>
          <span className="me-auto self-center text-sm text-slate-600">{rows.length ? `${rows.length} פריטים · ${ils2.format(total)}` : ""}</span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            סגירה
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!rows.length}
            onClick={() => {
              onAdd(rows);
              onClose();
            }}
          >
            <Plus className="w-4 h-4" aria-hidden />
            הוספה להזמנה
          </button>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="flex w-fit overflow-hidden rounded-lg border border-slate-200 text-sm" role="tablist">
          {(
            [
              ["catalog", "בחירה מהמחירון"],
              ["manual", "פריט שלא במחירון"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`px-3 py-1.5 ${tab === k ? "bg-sky-600 text-white" : "bg-white"}`} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        {tab === "manual" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="תיאור *">
              <input autoFocus className={INPUT} value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
            </Field>
            <Field label="מק״ט">
              <input className={INPUT} dir="ltr" value={m.makat} onChange={(e) => setM({ ...m, makat: e.target.value })} />
            </Field>
            <Field label="ספק">
              <input className={INPUT} value={m.supplier} onChange={(e) => setM({ ...m, supplier: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="כמות">
                <input className={NUM} dir="ltr" inputMode="numeric" value={m.qty} onChange={(e) => setM({ ...m, qty: e.target.value })} />
              </Field>
              <Field label="מחיר יח׳ (₪)">
                <input className={NUM} dir="ltr" inputMode="decimal" value={m.price} onChange={(e) => setM({ ...m, price: e.target.value })} />
              </Field>
            </div>
          </div>
        ) : (
          <>
            <label className="relative">
              <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" aria-hidden />
              <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש מק״ט, תיאור או ספק בכל הסדרות" className={`${INPUT} ps-9`} />
            </label>
            {!needle && (
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                {mine.map((x) => (
                  <Chip key={x} active={series === x} onClick={() => setSeries(x)}>
                    {x}
                  </Chip>
                ))}
                <select className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-sm" value={mine.includes(series) ? "" : series} onChange={(e) => e.target.value && setSeries(e.target.value)} aria-label="סדרה">
                  <option value="">סדרה אחרת…</option>
                  {seriesList
                    .filter((x) => !mine.includes(x))
                    .map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div className="max-h-[42vh] overflow-y-auto rounded-lg border border-slate-200 p-2">
              {found.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500">לא נמצאו פריטים. אפשר להוסיף פריט שלא במחירון בלשונית השנייה.</div>
              ) : (
                <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
                  {found.slice(0, SHOWN_MAX).map((a) => {
                    const on = picked.some((x) => x.accessoryId === a.id);
                    const src = a.image || makatImageUrl(a.makat);
                    const price = accessoryPrice(settings, a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(a)}
                        className={`relative grid gap-1 rounded-lg border p-1.5 text-start transition ${on ? "border-sky-500 bg-sky-50 ring-2 ring-sky-300" : "border-slate-200 bg-white hover:border-sky-300"}`}
                      >
                        {on && (
                          <span className="absolute top-1 start-1 rounded-full bg-sky-600 p-0.5 text-white">
                            <Check className="w-3 h-3" aria-hidden />
                          </span>
                        )}
                        {src ? (
                          <img src={src} alt="" loading="lazy" className="h-16 w-full rounded bg-white object-contain" />
                        ) : (
                          <span className="grid h-16 place-items-center text-slate-300">
                            <ImagePlus className="w-5 h-5" aria-hidden />
                          </span>
                        )}
                        <bdi className="text-sm font-bold tabular-nums">{a.makat}</bdi>
                        <span className="line-clamp-2 min-h-[2.4em] text-xs leading-snug">{a.name}</span>
                        <span className={`text-xs font-semibold ${price ? "text-emerald-700" : "text-amber-700"}`}>{price ? ils2.format(price) : "אין מחיר"}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {found.length > SHOWN_MAX && <div className="pt-2 text-center text-xs text-slate-500">מוצגים {SHOWN_MAX} מתוך {found.length} — חיפוש יצמצם את הרשימה.</div>}
            </div>
            {picked.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm">
                <span className="min-w-[9rem] flex-1">
                  <bdi className="font-semibold tabular-nums">{x.makat}</bdi> {x.name}
                </span>
                <label className="flex items-center gap-1 text-xs text-slate-500">
                  כמות
                  <NumberField className="w-16" value={x.qty} allowEmpty={false} onCommit={(v) => patch(x.id, { qty: Math.max(1, v ?? 1) })} />
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-500">
                  מחיר יח׳ (₪)
                  <NumberField className="w-20" value={x.unitPrice || null} placeholder="חסר" onCommit={(v) => patch(x.id, { unitPrice: Math.max(0, v ?? 0) })} />
                </label>
                <button type="button" className="btn btn-ghost px-1.5 text-rose-600" aria-label={`הסרת ${x.makat}`} onClick={() => setPicked((xs) => xs.filter((y) => y.id !== x.id))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </>
        )}
      </div>
    </RfqModal>
  );
}

const NOT_IN_CATALOG = "—";

/** One more piece for the cutting plan: a profile from the catalog (or typed), its length and how many. */
export function AddCutDialog({ settings, jobSeries, onAdd, onClose }: { settings: CostingSettings; jobSeries: string[]; onAdd: (row: ExtraCutRow) => void; onClose: () => void }) {
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const profiles = useMemo(() => [...catalog.profiles.values()].filter((p) => !p.hidden), [catalog]);
  const [series, setSeries] = useState(jobSeries.find((s) => profiles.some((p) => p.series === s)) ?? catalog.series[0] ?? NOT_IN_CATALOG);
  const [profileId, setProfileId] = useState("");
  const [typed, setTyped] = useState({ makat: "", name: "", weight: "" });
  const [d, setD] = useState({ length: "", count: "1", note: "" });
  const [added, setAdded] = useState(0);
  const manual = series === NOT_IN_CATALOG;
  const list = profiles.filter((p) => p.series === series).sort((a, b) => a.makat.localeCompare(b.makat, "he", { numeric: true }));
  const p = manual ? undefined : list.find((x) => x.id === profileId);
  const src = p && makatImageUrl(p.makat);
  const canAdd = numOf(d.length) > 0 && (manual ? typed.makat.trim() !== "" : !!p);
  const add = () => {
    if (!canAdd) return;
    onAdd({
      id: crypto.randomUUID(),
      ...(p ? { profileId: p.id } : {}),
      makat: p?.makat ?? typed.makat.trim(),
      name: p?.name ?? (typed.name.trim() || typed.makat.trim()),
      series: p?.series ?? "",
      weightGm: p?.weightGm ?? numOf(typed.weight),
      lengthMm: numOf(d.length),
      count: countOf(d.count),
      note: d.note.trim(),
    });
    setAdded((n) => n + 1);
    setD({ length: "", count: "1", note: "" });
  };
  const enter = (e: React.KeyboardEvent) => e.key === "Enter" && add();
  return (
    <RfqModal dir="rtl" title="הוספת חלק לחיתוך" onClose={onClose} footer={<AddFooter added={added} canAdd={canAdd} onAdd={add} onClose={onClose} />}>
      <div className="grid gap-3">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
          <Field label="סדרה">
            <select
              className={INPUT}
              value={series}
              onChange={(e) => {
                setSeries(e.target.value);
                setProfileId("");
              }}
            >
              {catalog.series.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value={NOT_IN_CATALOG}>לא בקטלוג</option>
            </select>
          </Field>
          {manual ? (
            <Field label="מק״ט *">
              <input className={INPUT} dir="ltr" value={typed.makat} onChange={(e) => setTyped({ ...typed, makat: e.target.value })} />
            </Field>
          ) : (
            <Field label="פרופיל *">
              <select className={INPUT} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                <option value="">בחירת פרופיל…</option>
                {list.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.makat} — {x.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {manual && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="תיאור">
              <input className={INPUT} value={typed.name} onChange={(e) => setTyped({ ...typed, name: e.target.value })} />
            </Field>
            <Field label="משקל (גרם למטר)">
              <input className={NUM} dir="ltr" inputMode="decimal" value={typed.weight} onChange={(e) => setTyped({ ...typed, weight: e.target.value })} />
            </Field>
          </div>
        )}
        {src && <img src={src} alt={`שרטוט ${p.makat}`} className="mx-auto h-24 rounded border border-slate-200 bg-white object-contain" />}
        <div className="grid grid-cols-2 gap-2">
          <Field label="אורך (מ״מ) *">
            <input className={NUM} dir="ltr" inputMode="decimal" autoComplete="off" value={d.length} onChange={(e) => setD({ ...d, length: e.target.value })} onKeyDown={enter} />
          </Field>
          <Field label="כמות">
            <input className={NUM} dir="ltr" inputMode="numeric" value={d.count} onChange={(e) => setD({ ...d, count: e.target.value })} onKeyDown={enter} />
          </Field>
        </div>
        <Field label="הערה">
          <input className={INPUT} value={d.note} placeholder="למשל: תיקון, רזרבה" onChange={(e) => setD({ ...d, note: e.target.value })} onKeyDown={enter} />
        </Field>
        <p className="text-xs text-slate-500">החלק נכנס לתכנית החיתוך, להזמנת החומר ולעלות העבודה.</p>
      </div>
    </RfqModal>
  );
}
