// One value the calculation needs and does not have. Collected by compute.ts while it costs a job, asked for by the
// pop-up (MissingDataDialog.tsx) and stored by missingData.ts.
import type { FormulaVars } from "./formula";
import type { GlassBuild, OpeningKind, SupplierKind } from "./types";

export type NeedData =
  /** The window has no width / height: typed on the quotation (they set its price). */
  | { kind: "size"; lineId: string; reference: string }
  | { kind: "template"; lineId: string; reference: string; description: string; series?: string }
  | { kind: "lineVar"; lineId: string; reference: string; name: string; templateName: string }
  | { kind: "partFormula"; templateId: string; templateName: string; series: string; partIndex: number; makat: string; name: string }
  | {
      kind: "glassSize";
      lineId: string;
      reference: string;
      location: string;
      description: string;
      rowKey: string;
      /** Template that could hold the formula; unset = only a size for this job. */
      templateId?: string;
      templateName: string;
      /** Broken formula to replace; unset = the template has no glass at all. */
      glassIndex?: number;
      series: string;
      vars: FormulaVars;
      /** Panes of the row for the whole line. */
      qty: number;
      units: number;
      glassTypeId: string;
      build?: GlassBuild;
    }
  /** Row of a glass order that no job calculates. */
  | { kind: "orderLine"; orderId: string; lineId: string; reference: string; widthMm: number | null; heightMm: number | null }
  | { kind: "glassBuild"; series: string }
  | { kind: "panePrice"; thickness: string }
  | { kind: "glassTypePrice"; typeId: string; name: string }
  | { kind: "kgPrice"; series: string }
  | { kind: "profileWeight"; profileId: string; makat: string; name: string; series: string }
  | { kind: "hardwareRules"; series: string; opening: OpeningKind }
  | { kind: "hardwarePrice"; key: string; accessoryId?: string; makat: string; name: string; series: string }
  /** Shutter heavier than the largest motor. */
  | { kind: "motorCapacity"; rowKey: string; reference: string; weightKg: number }
  | { kind: "shutterPrice" }
  | { kind: "screenPrice" }
  | { kind: "labor" }
  | { kind: "supplier"; supplierKind: SupplierKind | "glass"; name: string; orderId?: string };

export type MissingNeed = NeedData & {
  id: string;
  /** Items (references) that wait for it. */
  refs: string[];
  /** Useful but not needed for the calculation: listed in the pop-up, does not open it. */
  optional?: boolean;
};

export function needId(n: NeedData): string {
  switch (n.kind) {
    case "size":
    case "template":
      return `${n.kind}:${n.lineId}`;
    case "lineVar":
      return `lineVar:${n.lineId}:${n.name}`;
    case "partFormula":
      return `partFormula:${n.templateId}:${n.partIndex}`;
    case "glassSize":
      return `glassSize:${n.rowKey}`;
    case "orderLine":
      return `orderLine:${n.orderId}:${n.lineId}`;
    case "glassBuild":
    case "kgPrice":
      return `${n.kind}:${n.series}`;
    case "panePrice":
      return `panePrice:${n.thickness}`;
    case "glassTypePrice":
      return `glassTypePrice:${n.typeId}`;
    case "profileWeight":
      return `profileWeight:${n.profileId}`;
    case "hardwareRules":
      return `hardwareRules:${n.series}:${n.opening}`;
    case "hardwarePrice":
      return `hardwarePrice:${n.key}`;
    case "motorCapacity":
      return `motorCapacity:${n.rowKey}`;
    case "supplier":
      return `supplier:${n.supplierKind}:${n.name}`;
    default:
      return n.kind;
  }
}

export const makeNeed = (n: NeedData, refs: string[] = []): MissingNeed => ({ ...n, id: needId(n), refs });
