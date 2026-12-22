// The switch bar shared by the order pages of one job.
import { Hammer, Layers, Package, Scissors, SquareDashed, Zap } from "lucide-react";
import type { OrderKind } from "./ProductionPage";

/** The order pages of one job, in the switch bar at the top of each (glass, profiles, hardware, motors, cutting). */
export const JOB_SWITCHES: { key: OrderKind; label: string; icon: typeof Layers }[] = [
  { key: "glass", label: "זכוכית", icon: Layers },
  { key: "profiles", label: "הזמנת חומר", icon: Package },
  { key: "hardware", label: "פרזול", icon: Hammer },
  { key: "motors", label: "מנועים", icon: Zap },
  { key: "boxes", label: "ארגזים", icon: SquareDashed },
  { key: "shutters", label: "תריסים", icon: SquareDashed },
  { key: "preframes", label: "פריקסטים ומשקופים", icon: SquareDashed },
  { key: "cutting", label: "מידות חיתוך", icon: Scissors },
];
