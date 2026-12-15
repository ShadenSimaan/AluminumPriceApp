// Price-list organization UI: the analysis summary above the profiles table, the one-line spec summary
// per profile, and the editor that links a profile to production (cutting) templates.
import { useMemo, useState, type ReactNode } from "react";
import type { Manufacturer, Profile } from "../types";
import type { CostingSettings } from "../production/types";
import { effectiveCatalog, linkCatalog } from "../production/catalog";
import {
  CATEGORY_LABELS,
  OPENING_LABELS,
  OPENING_SYSTEMS,
  PRODUCT_CATEGORIES,
  SERIES_INFO,
  SHUTTER_KINDS,
  SHUTTER_LABELS,
  buildProfileName,
  defaultTemplatesFor,
  isWindowProduct,
  organizeProfiles,
  productionSeriesFor,
  profileIssues,
  type ProfileIssue,
  type ProfileSpec,
} from "./profileSpec";
import { eklienSeriesInText } from "./eklienCatalog";

/** Short status of the production link. */
export function productionStatus(spec: ProfileSpec | undefined): { tone: "ok" | "warn" | "none"; text: string } {
  if (!spec) return { tone: "warn", text: "לא נותח" };
  if (!isWindowProduct(spec.category)) return { tone: "none", text: "ללא חיתוך" };
  // EKLIEN price-list series arrive ready-made from the supplier: nothing to cut here.
  if (eklienSeriesInText(spec.series)) return { tone: "none", text: "מוצר מוכן מהספק — ללא חיתוך" };
  if (!spec.production.series) return { tone: "warn", text: spec.series ? `אין תבניות ל-${spec.series}` : "לא מקושר" };
  const n = spec.production.templateIds.length;
  return n ? { tone: "ok", text: `חיתוך ${spec.production.series} · ${n} תבניות` } : { tone: "warn", text: `${spec.production.series} · אין תבנית מתאימה` };
}

const TONE: Record<"ok" | "warn" | "none", string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warn: "bg-amber-50 text-amber-800 border-amber-200",
  none: "bg-slate-50 text-slate-500 border-slate-200",
};

export function ProfileSpecSummary({ profile, expanded, onToggle }: { profile: Profile; expanded: boolean; onToggle: () => void }) {
  const spec = profile.spec;
  const status = productionStatus(spec);
  const facts = spec
    ? [
        CATEGORY_LABELS[spec.category],
        spec.series ? [spec.series, spec.altSeries].filter(Boolean).join("/") : "",
        spec.opening && spec.category !== "fixed" ? OPENING_LABELS[spec.opening] : "",
      ].filter(Boolean)
    : [];
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="w-full text-right rounded px-1.5 py-1 hover:bg-slate-100 grid gap-1"
      title="עריכת מפרט וקישור לחיתוך"
    >
      <span className="text-xs text-slate-600 leading-tight">{facts.join(" · ") || "—"}</span>
      <span className={`inline-block w-fit rounded border px-1.5 py-0.5 text-[11px] leading-none ${TONE[status.tone]}`}>{status.text}</span>
    </button>
  );
}

type PanelProps = {
  profiles: Profile[];
  manufacturers: Manufacturer[];
  settings: CostingSettings;
  onReplaceProfiles: (profiles: Profile[]) => void;
  onOpenProfile: (id: string) => void;
};

/** Counts per company and type, production coverage, and the list of things to fix. */
export function ProfileAnalysisPanel({ profiles, manufacturers, settings, onReplaceProfiles, onOpenProfile }: PanelProps) {
  const [open, setOpen] = useState(true);
  const issues = useMemo(() => profileIssues(profiles, new Set(Object.keys(settings.kgPriceBySeries))), [profiles, settings.kgPriceBySeries]);
  const products = profiles.filter((p) => p.spec && isWindowProduct(p.spec.category));
  const linked = products.filter((p) => productionStatus(p.spec).tone === "ok").length;
  const renamed = profiles.filter((p) => p.originalName && p.originalName !== p.name).length;
  const byCompany = [
    ...manufacturers.map((m) => ({ name: m.name, list: profiles.filter((p) => p.manufacturerId === m.id) })),
    { name: "ללא חברה", list: profiles.filter((p) => !manufacturers.some((m) => m.id === p.manufacturerId)) },
  ].filter((g) => g.list.length);
  const name = (id: string) => profiles.find((p) => p.id === id)?.name ?? id;
  const errors = issues.filter((i) => i.level === "error");
  const warns = issues.filter((i) => i.level === "warn");
  const infos = issues.filter((i) => i.level === "info");

  const reorganize = () => {
    const reset = profiles.map((p) => (p.spec?.confirmed ? p : { ...p, spec: undefined }));
    onReplaceProfiles(organizeProfiles(reset, linkCatalog(settings), { rename: true }));
  };
  const restoreNames = () => onReplaceProfiles(profiles.map((p) => (p.originalName ? { ...p, name: p.originalName } : p)));

  return (
    <div className="border rounded-lg bg-white border-slate-200">
      <button type="button" className="w-full flex items-center justify-between gap-2 px-3 py-2 text-right" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="font-semibold text-slate-800">ניתוח הפרופילים וקישור לחיתוך</span>
        <span className="text-xs text-slate-500">
          {profiles.length} פרופילים · {products.length} חלונות/דלתות · {linked} מקושרים לתבניות חיתוך
          {errors.length > 0 && <span className="text-rose-700"> · {errors.length} שגיאות</span>}
        </span>
      </button>
      {open && (
        <div className="border-t px-3 py-3 grid gap-3 text-sm">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500 mb-1">לפי חברה וסוג</div>
              <table className="w-full text-xs">
                <tbody>
                  {byCompany.map((g) => {
                    const cats = PRODUCT_CATEGORIES.map((c) => [c, g.list.filter((p) => p.spec?.category === c).length] as const).filter(([, n]) => n);
                    return (
                      <tr key={g.name} className="border-t first:border-t-0 align-top">
                        <td className="py-1 pl-2 font-medium text-slate-700 whitespace-nowrap">
                          {g.name} ({g.list.length})
                        </td>
                        <td className="py-1 text-slate-600">{cats.map(([c, n]) => `${CATEGORY_LABELS[c]} ${n}`).join(" · ")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 mb-1">סדרות</div>
              <div className="flex flex-wrap gap-1">
                {[...new Set(products.map((p) => p.spec?.series).filter(Boolean) as string[])].sort().map((code) => {
                  const list = products.filter((p) => p.spec?.series === code);
                  const status = productionStatus(list[0]?.spec);
                  return (
                    <span key={code} className={`rounded border px-1.5 py-0.5 text-xs ${TONE[status.tone === "ok" ? "ok" : "warn"]}`} title={list.map((p) => p.name).join("\n")}>
                      {code} ({list.length})
                    </span>
                  );
                })}
              </div>
              <div className="text-xs text-slate-500 mt-2">
                ירוק = יש תבניות חיתוך (Alumin-Packer). כתום = אין עדיין תבניות לסדרה — אפשר להוסיף תבנית במחירון הייצור.
              </div>
            </div>
          </div>

          {(errors.length > 0 || warns.length > 0 || infos.length > 0) && (
            <div className="grid gap-2">
              <IssueList title="לתיקון" tone="text-rose-700" issues={errors} name={name} onOpen={onOpenProfile} />
              <IssueList title="לבדיקה" tone="text-amber-700" issues={warns} name={name} onOpen={onOpenProfile} />
              <IssueList title="נתונים חסרים במחירון הייצור" tone="text-slate-600" issues={infos} name={name} onOpen={onOpenProfile} collapsed />
            </div>
          )}

          <div className="flex flex-wrap gap-2 items-center">
            <button type="button" className="btn btn-secondary py-1 text-xs" onClick={reorganize} title="ניתוח מחדש של כל הפרופילים שלא אושרו ידנית">
              ניתוח וסידור מחדש
            </button>
            {renamed > 0 && (
              <button type="button" className="btn btn-secondary py-1 text-xs" onClick={restoreNames}>
                שחזור {renamed} שמות מקוריים
              </button>
            )}
            <span className="text-xs text-slate-500">הצעות שכבר נשמרו שומרות את שם הפרופיל שהיה בהן.</span>
          </div>
        </div>
      )}
    </div>
  );
}

function IssueList({
  title,
  tone,
  issues,
  name,
  onOpen,
  collapsed = false,
}: {
  title: string;
  tone: string;
  issues: ProfileIssue[];
  name: (id: string) => string;
  onOpen: (id: string) => void;
  collapsed?: boolean;
}) {
  if (!issues.length) return null;
  return (
    <details open={!collapsed} className="text-xs">
      <summary className={`cursor-pointer font-medium ${tone}`}>
        {title} ({issues.length})
      </summary>
      <ul className="mt-1 grid gap-0.5 pr-3">
        {issues.map((i, k) => (
          <li key={k}>
            <button type="button" className="text-right hover:underline" onClick={() => onOpen(i.profileId)}>
              <span className="text-slate-800">{name(i.profileId)}</span> <span className={tone}>— {i.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

const SERIES_CODES = SERIES_INFO.map((s) => s.code);

/** Full spec editor shown under a profile row. Any change marks the spec as confirmed. */
export function ProfileSpecEditor({
  profile,
  settings,
  onChange,
}: {
  profile: Profile;
  settings: CostingSettings;
  onChange: (patch: Partial<Profile>) => void;
}) {
  const catalog = useMemo(() => effectiveCatalog(settings), [settings]);
  const link = useMemo(() => linkCatalog(settings), [settings]);
  const spec = profile.spec;
  if (!spec) {
    return (
      <div className="p-3 text-sm">
        <button type="button" className="btn btn-secondary py-1 text-xs" onClick={() => onChange(organizeProfiles([profile], link, { rename: false })[0])}>
          ניתוח הפרופיל לפי השם
        </button>
      </div>
    );
  }
  const set = (patch: Partial<ProfileSpec>) => onChange({ spec: { ...spec, ...patch, confirmed: true } });
  const productionSeries = [...link.templateSeries].sort((a, b) => a.localeCompare(b, "he", { numeric: true }));
  const seriesTemplates = spec.production.series ? catalog.templates.filter((t) => t.series === spec.production.series) : [];
  const setProduction = (series: string | undefined) => {
    const next: ProfileSpec = { ...spec, production: { series, templateIds: [] } };
    set({ production: { series, templateIds: defaultTemplatesFor(next, link, series) } });
  };
  const toggleTemplate = (id: string) => {
    const ids = spec.production.templateIds.includes(id) ? spec.production.templateIds.filter((x) => x !== id) : [...spec.production.templateIds, id];
    set({ production: { ...spec.production, templateIds: ids } });
  };
  const product = isWindowProduct(spec.category);
  const suggestedName = buildProfileName(spec, profile.originalName ?? profile.name);

  return (
    <div className="bg-slate-50 border-t border-slate-200 p-3 grid gap-3 text-sm">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Field label="סוג מוצר">
          <select className="spec-input" value={spec.category} onChange={(e) => set({ category: e.target.value as ProfileSpec["category"] })}>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="סדרה">
          <input
            className="spec-input"
            list="profile-series-codes"
            value={spec.series ?? ""}
            onChange={(e) => {
              const series = e.target.value.trim() || undefined;
              const production = productionSeriesFor({ series, altSeries: spec.altSeries }, link);
              const next = { ...spec, series, production: { series: production, templateIds: [] } };
              set({ series, production: { series: production, templateIds: defaultTemplatesFor(next, link, production) } });
            }}
          />
        </Field>
        <Field label="סדרה נוספת">
          <input className="spec-input" list="profile-series-codes" value={spec.altSeries ?? ""} onChange={(e) => set({ altSeries: e.target.value.trim() || undefined })} />
        </Field>
        <Field label="שיטת פתיחה">
          <select className="spec-input" value={spec.opening ?? ""} disabled={!product} onChange={(e) => set({ opening: (e.target.value || undefined) as ProfileSpec["opening"] })}>
            <option value="">—</option>
            {OPENING_SYSTEMS.map((o) => (
              <option key={o} value={o}>
                {OPENING_LABELS[o]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="תריס">
          <select className="spec-input" value={spec.shutter} onChange={(e) => set({ shutter: e.target.value as ProfileSpec["shutter"] })}>
            {SHUTTER_KINDS.map((k) => (
              <option key={k} value={k}>
                {SHUTTER_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="זיגוג (אם קבוע במחיר)">
          <input className="spec-input" value={spec.glazing ?? ""} placeholder="למשל בטחון 4+4" onChange={(e) => set({ glazing: e.target.value || undefined })} />
        </Field>
        <Field label="תוספות בתצורה (מופרד בפסיק)">
          <input
            className="spec-input"
            value={spec.extras.join(", ")}
            placeholder="קבוע תחתון, מונובלוק 30"
            onChange={(e) => set({ extras: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })}
          />
        </Field>
        <div className="flex flex-wrap items-end gap-3 pb-1">
          <Check label="זכוכית" checked={spec.glass} onChange={(v) => set({ glass: v })} />
          <Check label="רשת" checked={spec.screen} onChange={(v) => set({ screen: v })} />
          <Check label="ארגז" checked={spec.shutterBox} onChange={(v) => set({ shutterBox: v })} />
        </div>
      </div>
      <datalist id="profile-series-codes">
        {SERIES_CODES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {product && (
        <div className="rounded-lg border border-slate-200 bg-white p-2.5 grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800">קישור לחיתוך פרופילים</span>
            <select className="spec-input w-auto" value={spec.production.series ?? ""} onChange={(e) => setProduction(e.target.value || undefined)}>
              <option value="">— ללא תבניות —</option>
              {productionSeries.map((s) => (
                <option key={s} value={s}>
                  סדרה {s} ({catalog.templates.filter((t) => t.series === s).length} תבניות)
                </option>
              ))}
            </select>
            {spec.production.series && (
              <button type="button" className="btn btn-ghost py-0.5 px-2 text-xs" onClick={() => setProduction(spec.production.series)}>
                בחירה אוטומטית
              </button>
            )}
            {spec.series && spec.production.series && spec.production.series.toLowerCase() !== spec.series.toLowerCase() && spec.production.series !== "9000" && (
              <span className="text-xs text-amber-700">חיתוך לפי סדרה {spec.production.series} (לא {spec.series}) — לוודא שהפרופילים זהים</span>
            )}
          </div>
          {!spec.production.series && (
            <div className="text-xs text-amber-700">
              {spec.series ? `אין תבניות חיתוך לסדרה ${spec.series} בקטלוג (Alumin-Packer). ` : ""}
              אפשר להוסיף תבנית במחירון הייצור ← תבניות, ואז לבחור אותה כאן.
            </div>
          )}
          {seriesTemplates.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-0.5 max-h-56 overflow-y-auto">
              {seriesTemplates.map((t) => (
                <label key={t.id} className="flex items-start gap-1.5 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={spec.production.templateIds.includes(t.id)} onChange={() => toggleTemplate(t.id)} />
                  <span>
                    {t.name}
                    <span className="text-slate-400">
                      {" "}
                      · {t.parts.length} פרופילים{t.glass.length ? ` · ${t.glass.length} זכוכיות` : " · ללא נוסחת זכוכית"}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {spec.production.series && (
            <div className="text-xs text-slate-500">
              בדף ״ייצור ועלויות״ תיבחר תבנית מתוך המסומנות לפי מספר הכנפיים בשרטוט.
              {settings.kgPriceBySeries[spec.production.series] == null && (
                <span className="text-amber-700"> חסר מחיר לק״ג לסדרה {spec.production.series} במחירון הייצור.</span>
              )}
            </div>
          )}
        </div>
      )}

      {spec.notes.length > 0 && (
        <ul className="text-xs text-slate-600 grid gap-0.5">
          {spec.notes.map((n, i) => (
            <li key={i}>• {n}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {profile.originalName && profile.originalName !== profile.name && (
          <span className="text-slate-500">
            שם מקורי: <span className="text-slate-700">{profile.originalName}</span>
          </span>
        )}
        {suggestedName !== profile.name && (
          <button type="button" className="btn btn-secondary py-0.5 px-2 text-xs" onClick={() => onChange({ name: suggestedName })} title={suggestedName}>
            החלת שם אחיד: {suggestedName}
          </button>
        )}
        {profile.originalName && profile.originalName !== profile.name && (
          <button type="button" className="btn btn-ghost py-0.5 px-2 text-xs" onClick={() => onChange({ name: profile.originalName })}>
            שחזור השם המקורי
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost py-0.5 px-2 text-xs"
          onClick={() => {
            // Read the current name (not the original one); the original name stays saved.
            const fresh = organizeProfiles([{ ...profile, spec: undefined, originalName: undefined }], link, { rename: false })[0];
            onChange({ spec: fresh.spec, manufacturerId: profile.manufacturerId ?? fresh.manufacturerId });
          }}
        >
          ניתוח מחדש מהשם
        </button>
        {spec.confirmed && <span className="text-emerald-700">✓ אושר ידנית</span>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-0.5 min-w-0">
      <span className="text-xs text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
