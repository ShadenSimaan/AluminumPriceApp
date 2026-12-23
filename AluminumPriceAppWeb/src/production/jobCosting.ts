// The cost of one saved quotation as every screen shows it (ייצור ועלויות, the job's tiles, ניתוח נתונים, the agreed
// price): the calculation together with what the job's order pages say, glass orders included.
import type { AppState, Quote } from "../types";
import { effectiveCatalog, newProject, type EffectiveCatalog } from "./catalog";
import { computeProject, quoteLike, type ProjectCosting, type QuoteLike } from "./compute";

export type CostingState = Pick<AppState, "production" | "profiles" | "shutterMotors">;

export function jobCosting(state: CostingState, quoteId: string | undefined, quote: QuoteLike, catalog?: EffectiveCatalog): ProjectCosting {
  const { settings, projects, glassOrders } = state.production;
  const project = (quoteId && projects[quoteId]) || newProject(quoteId ?? "", settings);
  const orders = quoteId ? glassOrders.filter((o) => o.quoteId === quoteId) : [];
  return computeProject(quote, project, settings, catalog ?? effectiveCatalog(settings), state.profiles, state.shutterMotors, orders);
}

export const quoteCosting = (state: CostingState, quote: Quote, catalog?: EffectiveCatalog) => jobCosting(state, quote.id, quoteLike(quote), catalog);
