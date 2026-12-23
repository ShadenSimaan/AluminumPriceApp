// The first screen of an approved job: one big tile per section (glass, accessories, motors, boxes and shutters…)
// with what the job needs from it, so the next step is one tap away.
import { useMemo } from "react";
import type { AppState, Quote } from "../types";
import type { AppTab } from "../shell/AppSidebar";
import { effectiveCatalog, newProject } from "../production/catalog";
import { computeProject, quoteLike } from "../production/compute";
import { profileOrderRows } from "../production/profileOrder";
import { jobMotorRows } from "../production/motorOrder";
import { preframeOrderSummary } from "../production/preframeOrder";
import { jobBoxRows, jobShutterRows } from "../production/boxShutterOrder";
import { GLASS_ORDER_STATUS_LABELS, orderNumberText } from "../production/glassOrders";
import { motorsForSupplier } from "../quote/shutterMotors";
import { measureProgress } from "../production/siteMeasure";
import { projectRequests } from "./projects";
import { projectSections } from "./ProjectHeader";

const num = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });

export default function JobHubPage({ state, quote, onSection }: { state: AppState; quote: Quote; onSection: (tab: AppTab) => void }) {
  const settings = state.production.settings;
  const project = state.production.projects[quote.id] ?? newProject(quote.id, settings);
  const costing = useMemo(
    () => computeProject(quoteLike(quote), project, settings, effectiveCatalog(settings), state.profiles, state.shutterMotors),
    [quote, project, settings, state.profiles, state.shutterMotors]
  );
  const details = useMemo(() => {
    const glassUnits = costing.glassRows.reduce((s, r) => s + r.qty, 0);
    const glassArea = costing.glassRows.reduce((s, r) => s + r.areaM2, 0);
    const glassOrders = state.production.glassOrders.filter((o) => o.quoteId === quote.id);
    const profiles = profileOrderRows(costing, project);
    const motors = jobMotorRows(quote.items, motorsForSupplier(state.shutterMotors, project.motorSupplierId), project).reduce((s, r) => s + r.qty, 0);
    const boxes = jobBoxRows(project, state.shutterMotors.boxes).reduce((s, r) => s + r.qty, 0);
    const shutters = jobShutterRows(project, state.shutterMotors.rollerShutters).reduce((s, r) => s + r.qty, 0);
    const bars = costing.groups.reduce((s, g) => s + g.plan.bars.length, 0);
    const measure = measureProgress(quote, project);
    const requests = projectRequests(state, quote).length;
    const d: Partial<Record<AppTab, { text: string; extra?: string; empty?: boolean }>> = {
      siteMeasure: {
        text: measure.done ? `נמדדו ${measure.done} מתוך ${measure.total}` : `${measure.total} חלונות למדידה`,
        extra: measure.changed ? `${measure.changed} שונים מההצעה` : undefined,
        empty: !measure.total,
      },
      production: { text: "עלויות, רווח ותבניות הייצור" },
      profileOrders: { text: `${profiles.length} מק״טים · ${profiles.reduce((s, r) => s + r.bars, 0)} מוטות`, empty: !profiles.length },
      glassOrders: {
        text: `${glassUnits} יחידות · ${num.format(glassArea)} מ״ר`,
        extra: glassOrders.length ? glassOrders.map((o) => `${orderNumberText(o)} ${GLASS_ORDER_STATUS_LABELS[o.status]}`).join(" · ") : "עדיין אין הזמנה",
        empty: !glassUnits,
      },
      hardwareOrders: { text: `${costing.hardware.length} פריטים`, empty: !costing.hardware.length },
      motorOrders: { text: motors === 1 ? "מנוע אחד" : motors ? `${motors} מנועים` : "אין מנועים בעבודה", empty: !motors },
      boxOrders: { text: boxes === 1 ? "ארגז אחד" : boxes ? `${boxes} ארגזים` : "לפי משקופי העיוור", extra: state.shutterMotors.boxes.supplier, empty: !boxes },
      shutterOrders: { text: shutters === 1 ? "תריס אחד" : shutters ? `${shutters} תריסים` : "לפי משקופי העיוור", extra: state.shutterMotors.rollerShutters.supplier, empty: !shutters },
      preframeOrders: { text: preframeOrderSummary(project.preframes).text || "עדיין לא הוזנו", empty: !preframeOrderSummary(project.preframes).pieces },
      cuttingJobs: { text: `${bars} מוטות לחיתוך`, empty: !bars },
      rfq: { text: requests === 1 ? "בקשה אחת" : requests ? `${requests} בקשות` : "הזמנה מ-EKLIEN לפי המפרט שאושר" },
    };
    return d;
  }, [costing, project, quote, state]);

  const tiles = projectSections(state, quote).filter((s) => s.tab !== "jobHome");
  return (
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="חלקי העבודה" data-testid="job-hub">
      {tiles.map((s) => {
        const d = details[s.tab];
        return (
          <button
            key={s.tab}
            type="button"
            onClick={() => onSection(s.tab)}
            className={`grid content-start justify-items-center gap-1.5 rounded-2xl border-2 bg-white px-3 py-5 text-center shadow-sm transition hover:border-sky-400 hover:shadow-md active:scale-[.99] ${
              d?.empty ? "border-slate-200 opacity-80" : "border-sky-100"
            }`}
          >
            <span className="text-4xl leading-none" aria-hidden>
              {s.emoji}
            </span>
            <span className="text-base sm:text-lg font-bold text-slate-900 leading-tight">{s.label}</span>
            {d && <span className="text-xs text-slate-500 tabular-nums">{d.text}</span>}
            {d?.extra && <span className="text-[11px] text-slate-400 line-clamp-2">{d.extra}</span>}
          </button>
        );
      })}
    </section>
  );
}
