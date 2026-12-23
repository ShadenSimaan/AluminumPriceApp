// הגדרות → השלמת נתונים חסרים: one place for the data every job uses (part formulas, profile weights, price per kg,
// glass builds and prices, hardware rules and prices, shutters, screens, labour). Answers are stored in the
// production catalog and the price list (applyMissing without a job), so they apply to every job at once and stay
// editable in the catalog. What belongs to one job (sizes, template choice) is listed with a link to that job.
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, ClipboardCheck } from "lucide-react";
import type { AppState } from "../types";
import { customerName, quoteDisplayNumber } from "../quote/status";
import { isProjectQuote } from "../projects/projects";
import { effectiveCatalog, newProject } from "./catalog";
import { computeProject, quoteLike } from "./compute";
import { applyMissing, needsFor } from "./missingData";
import { MissingDataDialog } from "./MissingDataDialog";
import type { MissingNeed } from "./missingNeeds";

type JobGap = { quoteId: string; label: string; count: number };

function collect(state: AppState): { shared: MissingNeed[]; jobs: JobGap[] } {
  const settings = state.production.settings;
  const catalog = effectiveCatalog(settings);
  const shared = new Map<string, MissingNeed>();
  const jobs: JobGap[] = [];
  for (const q of state.quotes.filter(isProjectQuote)) {
    let needs: MissingNeed[];
    try {
      const project = state.production.projects[q.id] ?? newProject(q.id, settings);
      needs = computeProject(quoteLike(q), project, settings, catalog, state.profiles, state.shutterMotors).needs;
    } catch {
      continue;
    }
    const label = `${customerName(state.customers, q.customerId) || "ללא לקוח"} · הצעה ${quoteDisplayNumber(q)}`;
    for (const n of needsFor("unitCost", needs)) {
      const hit = shared.get(n.id) ?? { ...n, refs: [] };
      // The items waiting for it, named with their job.
      hit.refs = [...new Set([...hit.refs, ...n.refs.map((r) => `${r} (${label})`)])];
      shared.set(n.id, hit);
    }
    const own = needsFor("production", needs).filter((n) => !n.optional && !shared.has(n.id));
    if (own.length) jobs.push({ quoteId: q.id, label, count: own.length });
  }
  return { shared: [...shared.values()], jobs };
}

export default function MissingDataSetup({
  state,
  onUpdateProduction,
  onOpenProject,
  showToast,
}: {
  state: AppState;
  onUpdateProduction: (fn: (p: AppState["production"]) => AppState["production"]) => void;
  onOpenProject: (quoteId: string) => void;
  showToast: (msg: string, variant?: "success" | "error" | "info") => void;
}) {
  // Computing every job is work for a phone: only while the section is open.
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<MissingNeed[] | null>(null);
  const found = useMemo(() => (open ? collect(state) : null), [open, state]);
  const required = found?.shared.filter((n) => !n.optional) ?? [];

  return (
    <div className="border rounded-lg p-4 bg-white border-slate-200 grid gap-3">
      <div className="flex items-start gap-3">
        <ClipboardCheck className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" aria-hidden />
        <div className="flex-1 min-w-0">
          <div className="text-base font-semibold text-slate-800">השלמת נתונים חסרים</div>
          <div className="text-sm text-slate-600">
            נוסחאות, משקלי פרופילים, מחירים, זכוכית, פרזול ועבודה — מגדירים פעם אחת והנתונים חלים על כל העבודות. אפשר לערוך אותם בכל עת בקטלוג.
          </div>
        </div>
        <button type="button" className="btn btn-secondary shrink-0" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "סגירה" : "בדיקה"}
        </button>
      </div>

      {open && found && (
        <div className="grid gap-3">
          {required.length ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 flex flex-wrap items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
              <span className="flex-1 min-w-[12rem]">
                <b>{required.length === 1 ? "חסר נתון כללי אחד" : `חסרים ${required.length} נתונים כלליים`}</b> בעבודות שאושרו
              </span>
              <button type="button" className="btn btn-primary py-1" onClick={() => setDialog(found.shared)}>
                השלמה
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
              כל הנתונים הכלליים הוגדרו.
            </div>
          )}

          {found.jobs.length > 0 && (
            <div className="grid gap-1.5">
              <div className="text-sm font-medium text-slate-700">נתונים של עבודה מסוימת (מידות, תבנית)</div>
              {found.jobs.map((j) => (
                <button
                  key={j.quoteId}
                  type="button"
                  className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-sm text-right flex items-center gap-2"
                  onClick={() => onOpenProject(j.quoteId)}
                >
                  <span className="flex-1 min-w-0 truncate">{j.label}</span>
                  <span className="text-amber-700 tabular-nums shrink-0">{j.count} חסרים</span>
                  <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {dialog && (
        <MissingDataDialog
          needs={dialog}
          settings={state.production.settings}
          motors={state.shutterMotors}
          onClose={() => setDialog(null)}
          onSave={(answers) => {
            const list = dialog;
            setDialog(null);
            onUpdateProduction((p) => applyMissing(p, list, answers, { profiles: state.profiles, shutterMotors: state.shutterMotors }));
            showToast("הנתונים נשמרו וחלים על כל העבודות", "success");
          }}
        />
      )}
    </div>
  );
}
